#!/usr/bin/env bash
set -Eeuo pipefail

: "${BACKUP_BUCKET:?BACKUP_BUCKET is required}"

AWS_REGION="${AWS_REGION:-ap-northeast-2}"
DB_CONTAINER="${DB_CONTAINER:-eatsafe-postgres}"
BACKUP_PREFIX="${BACKUP_PREFIX:-postgres}"
BACKUP_DIR="${BACKUP_DIR:-/opt/eatsafe/backups}"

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

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump_name="eatsafe-${stamp}.dump"
container_dump="/tmp/${dump_name}"
host_dump="${BACKUP_DIR}/${dump_name}"
checksum_file="${host_dump}.sha256"
s3_key="${BACKUP_PREFIX%/}/${dump_name}"

cleanup() {
  rm -f "${host_dump}" "${checksum_file}"
  sudo docker exec "${DB_CONTAINER}" rm -f "${container_dump}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

install -d -m 700 "${BACKUP_DIR}"
sudo docker exec "${DB_CONTAINER}" pg_dump \
  -U "${db_user}" \
  -d "${db_name}" \
  -Fc \
  --compress=6 \
  --no-owner \
  --no-acl \
  -f "${container_dump}"
sudo docker exec "${DB_CONTAINER}" pg_restore --list "${container_dump}" >/dev/null
sudo docker cp "${DB_CONTAINER}:${container_dump}" "${host_dump}" >/dev/null

dump_sha256="$(sha256sum "${host_dump}" | awk '{print $1}')"
printf '%s  %s\n' "${dump_sha256}" "${dump_name}" > "${checksum_file}"

aws s3 cp --region "${AWS_REGION}" "${host_dump}" \
  "s3://${BACKUP_BUCKET}/${s3_key}" --sse AES256 --only-show-errors
aws s3 cp --region "${AWS_REGION}" "${checksum_file}" \
  "s3://${BACKUP_BUCKET}/${s3_key}.sha256" --sse AES256 --only-show-errors

remote_size="$(aws s3api head-object \
  --region "${AWS_REGION}" \
  --bucket "${BACKUP_BUCKET}" \
  --key "${s3_key}" \
  --query ContentLength \
  --output text)"
local_size="$(stat -c '%s' "${host_dump}")"
if [[ "${remote_size}" != "${local_size}" ]]; then
  echo "Uploaded backup size does not match the local archive" >&2
  exit 1
fi

echo "BACKUP_COMPLETE|${s3_key}|${local_size}|${dump_sha256}"
