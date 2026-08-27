#!/usr/bin/env bash
set -Eeuo pipefail

: "${DB_SECRET_ID:?DB_SECRET_ID is required}"
: "${BACKUP_BUCKET:?BACKUP_BUCKET is required}"

AWS_REGION="${AWS_REGION:-ap-northeast-2}"
DB_CONTAINER="${DB_CONTAINER:-eatsafe-postgres}"
APP_ROOT="${APP_ROOT:-/opt/eatsafe}"
APP_NETWORK="${APP_NETWORK:-eatsafe-net}"

secret_json="$(aws secretsmanager get-secret-value \
  --region "${AWS_REGION}" \
  --secret-id "${DB_SECRET_ID}" \
  --query SecretString \
  --output text)"
db_user="$(jq -er '.username' <<<"${secret_json}")"
db_password="$(jq -er '.password' <<<"${secret_json}")"
db_name="$(jq -r '.dbname // "eatsafe"' <<<"${secret_json}")"

if [[ ! "${db_user}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ || -z "${db_password}" ]]; then
  echo "Database secret is missing a valid username or password" >&2
  exit 1
fi

state_file="${APP_ROOT}/active-app"
env_file="${APP_ROOT}/secrets/application.env"
env_backup="${APP_ROOT}/secrets/application.env.before-password-rotation"
new_env="${APP_ROOT}/secrets/application.env.next"
app_container=""
host_port=""
new_container="eatsafe-app-rotate-$(date -u +%Y%m%d%H%M%S)"
database_rotated=false
rotation_complete=false

if [[ -f "${state_file}" ]]; then
  read -r app_container host_port < "${state_file}" || true
fi
if [[ -z "${app_container}" || -z "${host_port}" ]]; then
  app_container="$(sudo docker ps --filter 'name=eatsafe-app-' --format '{{.Names}}' | head -n 1)"
  host_port="$(sudo docker inspect --format '{{(index (index .NetworkSettings.Ports "3000/tcp") 0).HostPort}}' "${app_container}")"
fi
if [[ -z "${app_container}" || -z "${host_port}" || ! -f "${env_file}" ]]; then
  echo "The active application container state could not be resolved" >&2
  exit 1
fi

old_db_password="$(sed -n 's/^PGPASSWORD=//p' "${env_file}" | head -n 1)"
if [[ -z "${old_db_password}" ]]; then
  echo "The existing application DB credential could not be resolved" >&2
  exit 1
fi

rollback_rotation() {
  if [[ "${rotation_complete}" == "true" ]]; then
    return
  fi
  sudo docker rm -f "${new_container}" >/dev/null 2>&1 || true
  if [[ -f "${env_backup}" ]]; then
    sudo install -o root -g root -m 600 "${env_backup}" "${env_file}"
    rm -f "${env_backup}"
  fi
  rm -f "${new_env}"
  if [[ "${database_rotated}" == "true" ]]; then
    sudo docker exec -i "${DB_CONTAINER}" \
      psql -U "${db_user}" -d "${db_name}" -v ON_ERROR_STOP=1 \
      -v "target_role=${db_user}" -v "new_password=${old_db_password}" <<'SQL' >/dev/null 2>&1 || true
ALTER ROLE :"target_role" PASSWORD :'new_password';
SQL
  fi
  sudo docker start "${app_container}" >/dev/null 2>&1 || true
}
trap rollback_rotation EXIT

export NEW_DB_PASSWORD="${db_password}"
python3 - "${env_file}" "${new_env}" <<'PY'
import os
import sys
from pathlib import Path

source = Path(sys.argv[1])
target = Path(sys.argv[2])
password = os.environ["NEW_DB_PASSWORD"]
lines = source.read_text(encoding="utf-8").splitlines()
updated = []
found = False
for line in lines:
    if line.startswith("PGPASSWORD="):
        updated.append(f"PGPASSWORD={password}")
        found = True
    else:
        updated.append(line)
if not found:
    raise SystemExit("PGPASSWORD is missing from application.env")
target.write_text("\n".join(updated) + "\n", encoding="utf-8")
PY
unset NEW_DB_PASSWORD
chmod 600 "${new_env}"

sudo docker exec \
  -i "${DB_CONTAINER}" \
  psql -U "${db_user}" -d "${db_name}" -v ON_ERROR_STOP=1 \
  -v "target_role=${db_user}" -v "new_password=${db_password}" <<'SQL'
ALTER ROLE :"target_role" PASSWORD :'new_password';
SQL
database_rotated=true

image_uri="$(sudo docker inspect --format '{{.Config.Image}}' "${app_container}")"
log_region="$(sudo docker inspect --format '{{index .HostConfig.LogConfig.Config "awslogs-region"}}' "${app_container}")"
log_group="$(sudo docker inspect --format '{{index .HostConfig.LogConfig.Config "awslogs-group"}}' "${app_container}")"

sudo docker stop "${app_container}" >/dev/null
sudo cp "${env_file}" "${env_backup}"
sudo install -o root -g root -m 600 "${new_env}" "${env_file}"
rm -f "${new_env}"

sudo docker run -d \
  --name "${new_container}" \
  --restart unless-stopped \
  --network "${APP_NETWORK}" \
  --env-file "${env_file}" \
  --memory 1100m \
  --health-cmd "node -e \"fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"" \
  --health-interval 10s \
  --health-timeout 5s \
  --health-retries 30 \
  --log-driver awslogs \
  --log-opt "awslogs-region=${log_region}" \
  --log-opt "awslogs-group=${log_group}" \
  --log-opt "awslogs-stream=${new_container}" \
  -p "127.0.0.1:${host_port}:3000" \
  "${image_uri}" >/dev/null

for _ in $(seq 1 60); do
  if curl --fail --silent --max-time 5 "http://127.0.0.1:${host_port}/api/health" >/dev/null; then
    break
  fi
  if [[ "$(sudo docker inspect --format '{{.State.Status}}' "${new_container}")" == "exited" ]]; then
    sudo docker logs --tail 80 "${new_container}" >&2 || true
    exit 1
  fi
  sleep 2
done
curl --fail --silent --max-time 5 "http://127.0.0.1:${host_port}/api/health" >/dev/null

printf '%s %s\n' "${new_container}" "${host_port}" | sudo tee "${state_file}" >/dev/null
sudo chmod 600 "${state_file}"
sudo docker rm "${app_container}" >/dev/null
rm -f "${env_backup}"
app_container="${new_container}"
rotation_complete=true
trap - EXIT

aws s3 cp --region "${AWS_REGION}" \
  "s3://${BACKUP_BUCKET}/admin-tools/ec2-postgres-backup.sh" \
  /tmp/eatsafe-backup.sh --only-show-errors
aws s3 cp --region "${AWS_REGION}" \
  "s3://${BACKUP_BUCKET}/admin-tools/ec2-postgres-restore.sh" \
  /tmp/eatsafe-restore.sh --only-show-errors
sudo install -o root -g root -m 700 /tmp/eatsafe-backup.sh "${APP_ROOT}/backup.sh"
sudo install -o root -g root -m 700 /tmp/eatsafe-restore.sh "${APP_ROOT}/restore.sh"
rm -f /tmp/eatsafe-backup.sh /tmp/eatsafe-restore.sh

echo "PASSWORD_ROTATION_COMPLETE|${db_user}|${db_name}|${app_container}"
