#!/usr/bin/env bash
set -Eeuo pipefail

: "${BACKUP_BUCKET:?BACKUP_BUCKET is required}"

AWS_REGION="${AWS_REGION:-ap-northeast-2}"
DB_CONTAINER="${DB_CONTAINER:-eatsafe-postgres}"
APP_CONTAINER_FILTER="${APP_CONTAINER_FILTER:-name=eatsafe-app-}"
BACKUP_SCRIPT="${BACKUP_SCRIPT:-/opt/eatsafe/backup.sh}"
BACKUP_DIR="${BACKUP_DIR:-/opt/eatsafe/backups}"

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Usage: $0 <postgres/or/imports dump key> [--verify-only]" >&2
  exit 2
fi
s3_key="$1"
mode="${2:-}"
if [[ "${mode}" != "" && "${mode}" != "--verify-only" ]]; then
  echo "Unknown option: ${mode}" >&2
  exit 2
fi
if [[ ! "${s3_key}" =~ ^(postgres|imports)/[A-Za-z0-9._/-]+\.dump$ ]]; then
  echo "Only postgres/*.dump or imports/*.dump keys are accepted" >&2
  exit 2
fi

read_container_setting() {
  local name="$1"
  sudo docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "${DB_CONTAINER}" \
    | sed -n "s/^${name}=//p" \
    | head -n 1
}

db_user="$(read_container_setting POSTGRES_USER)"
db_name="$(read_container_setting POSTGRES_DB)"
if [[ -z "${db_user}" || -z "${db_name}" ]]; then
  echo "PostgreSQL container identity could not be resolved" >&2
  exit 1
fi

dump_name="$(basename "${s3_key}")"
host_dump="${BACKUP_DIR}/restore-${dump_name}"
checksum_file="${host_dump}.sha256"
container_dump="/tmp/restore-${dump_name}"
app_container=""

ensure_app_running() {
  if [[ -n "${app_container}" ]]; then
    state="$(sudo docker inspect --format '{{.State.Status}}' "${app_container}" 2>/dev/null || true)"
    if [[ "${state}" != "running" ]]; then
      sudo docker start "${app_container}" >/dev/null || true
    fi
  fi
}
cleanup() {
  rm -f "${host_dump}" "${checksum_file}"
  sudo docker exec "${DB_CONTAINER}" rm -f "${container_dump}" >/dev/null 2>&1 || true
}
trap 'ensure_app_running; cleanup' EXIT

install -d -m 700 "${BACKUP_DIR}"
aws s3 cp --region "${AWS_REGION}" "s3://${BACKUP_BUCKET}/${s3_key}" \
  "${host_dump}" --only-show-errors
aws s3 cp --region "${AWS_REGION}" "s3://${BACKUP_BUCKET}/${s3_key}.sha256" \
  "${checksum_file}" --only-show-errors

expected_sha256="$(awk 'NR == 1 {print $1}' "${checksum_file}")"
actual_sha256="$(sha256sum "${host_dump}" | awk '{print $1}')"
if [[ ! "${expected_sha256}" =~ ^[0-9a-fA-F]{64}$ || "${actual_sha256,,}" != "${expected_sha256,,}" ]]; then
  echo "Backup SHA-256 validation failed" >&2
  exit 1
fi

sudo docker cp "${host_dump}" "${DB_CONTAINER}:${container_dump}" >/dev/null
sudo docker exec "${DB_CONTAINER}" pg_restore --list "${container_dump}" >/dev/null
echo "BACKUP_VERIFIED|${s3_key}|${actual_sha256}"

if [[ "${mode}" == "--verify-only" ]]; then
  exit 0
fi

BACKUP_PREFIX="postgres/pre-restore" \
BACKUP_BUCKET="${BACKUP_BUCKET}" \
AWS_REGION="${AWS_REGION}" \
DB_CONTAINER="${DB_CONTAINER}" \
BACKUP_DIR="${BACKUP_DIR}" \
  "${BACKUP_SCRIPT}"

app_container="$(sudo docker ps --filter "${APP_CONTAINER_FILTER}" --format '{{.Names}}' | head -n 1)"
if [[ -z "${app_container}" ]]; then
  echo "No running EatSafe application container was found" >&2
  exit 1
fi
sudo docker stop "${app_container}" >/dev/null

sudo docker exec "${DB_CONTAINER}" pg_restore \
  -U "${db_user}" \
  -d "${db_name}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl \
  --single-transaction \
  --exit-on-error \
  "${container_dump}"
sudo docker exec "${DB_CONTAINER}" psql \
  -U "${db_user}" -d "${db_name}" -v ON_ERROR_STOP=1 -c "ANALYZE;" >/dev/null

sudo docker start "${app_container}" >/dev/null
for _ in $(seq 1 36); do
  health="$(sudo docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${app_container}")"
  if [[ "${health}" == "healthy" ]]; then
    break
  fi
  sleep 5
done
health="$(sudo docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${app_container}")"
if [[ "${health}" != "healthy" ]]; then
  echo "Application did not become healthy after restore: ${health}" >&2
  exit 1
fi

trap - EXIT
cleanup
echo "RESTORE_COMPLETE|${s3_key}|${app_container}|${health}"
