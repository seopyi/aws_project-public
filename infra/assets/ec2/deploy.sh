#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -ne 10 ]]; then
  echo "usage: deploy.sh REGION IMAGE_URI DB_SECRET EXTERNAL_SECRET BACKUP_BUCKET LOG_GROUP MODEL_ID GUARDRAIL_ID GUARDRAIL_VERSION ORIGIN_SECRET" >&2
  exit 64
fi

REGION="$1"
IMAGE_URI="$2"
DB_SECRET="$3"
EXTERNAL_SECRET="$4"
BACKUP_BUCKET="$5"
LOG_GROUP="$6"
MODEL_ID="$7"
GUARDRAIL_ID="$8"
GUARDRAIL_VERSION="$9"
ORIGIN_SECRET="${10}"

APP_ROOT="/opt/eatsafe"
STATE_FILE="$APP_ROOT/active-app"
DB_CONTAINER="eatsafe-postgres"
PROXY_CONTAINER="eatsafe-proxy"
NETWORK="eatsafe-net"

# Amazon Linux 2023 ships curl-minimal. Installing the full curl package conflicts
# with it, while the existing curl binary already provides everything used here.
dnf install -y docker jq cronie
systemctl enable --now docker
systemctl enable --now crond

if ! swapon --show=NAME --noheadings | grep -qx '/swapfile'; then
  if [[ ! -f /swapfile ]]; then
    dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  fi
  swapon /swapfile
fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

install -d -m 700 "$APP_ROOT" "$APP_ROOT/secrets" "$APP_ROOT/backups"
docker network inspect "$NETWORK" >/dev/null 2>&1 || docker network create "$NETWORK" >/dev/null
docker volume inspect eatsafe-postgres-data >/dev/null 2>&1 || docker volume create eatsafe-postgres-data >/dev/null

DB_JSON="$(aws secretsmanager get-secret-value --region "$REGION" --secret-id "$DB_SECRET" --query SecretString --output text)"
EXTERNAL_JSON="$(aws secretsmanager get-secret-value --region "$REGION" --secret-id "$EXTERNAL_SECRET" --query SecretString --output text)"
DB_USER="$(jq -er '.username' <<<"$DB_JSON")"
DB_PASSWORD="$(jq -er '.password' <<<"$DB_JSON")"

cat > "$APP_ROOT/secrets/postgres.env" <<EOF
POSTGRES_DB=eatsafe
POSTGRES_USER=$DB_USER
POSTGRES_PASSWORD=$DB_PASSWORD
EOF

cat > "$APP_ROOT/secrets/application.env" <<EOF
NODE_ENV=production
AWS_REGION=$REGION
BEDROCK_MODEL_ID=$MODEL_ID
BEDROCK_GUARDRAIL_ID=$GUARDRAIL_ID
BEDROCK_GUARDRAIL_VERSION=$GUARDRAIL_VERSION
SPEECH_MODE=polly
PGHOST=$DB_CONTAINER
PGPORT=5432
PGDATABASE=eatsafe
PGUSER=$DB_USER
PGPASSWORD=$DB_PASSWORD
PGSSLMODE=disable
DATABASE_SSL=disable
DATABASE_POOL_MAX=5
RUN_DB_SETUP=true
RDA_MENUGEN_ENDPOINT=https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1
RDA_MENUGEN_PAGE_SIZE=20
RDA_MENUGEN_TIMEOUT_MS=20000
RDA_MENUGEN_HEALTH_QUERY=김치찌개
ALLERGEN_DATA_MODE=hybrid
WHO_IUIS_MODE=hybrid
WHO_IUIS_CSV_URL=https://allergen.org/csv.php?table=allergen
KAKAO_SEARCH_RADIUS=5000
RDA_MENUGEN_API_KEY=$(jq -r '.RDA_MENUGEN_API_KEY // ""' <<<"$EXTERNAL_JSON")
MFDS_API_KEY=$(jq -r '.MFDS_API_KEY // ""' <<<"$EXTERNAL_JSON")
KAKAO_REST_API_KEY=$(jq -r '.KAKAO_REST_API_KEY // ""' <<<"$EXTERNAL_JSON")
KAKAO_JAVASCRIPT_KEY=$(jq -r '.KAKAO_JAVASCRIPT_KEY // ""' <<<"$EXTERNAL_JSON")
CLOVA_OCR_INVOKE_URL=$(jq -r '.CLOVA_OCR_INVOKE_URL // ""' <<<"$EXTERNAL_JSON")
CLOVA_OCR_SECRET=$(jq -r '.CLOVA_OCR_SECRET // ""' <<<"$EXTERNAL_JSON")
EOF
chmod 600 "$APP_ROOT/secrets/"*.env

if ! docker inspect "$DB_CONTAINER" >/dev/null 2>&1; then
  docker run -d \
    --name "$DB_CONTAINER" \
    --restart unless-stopped \
    --network "$NETWORK" \
    --env-file "$APP_ROOT/secrets/postgres.env" \
    --memory 448m \
    --health-cmd "pg_isready -U $DB_USER -d eatsafe" \
    --health-interval 5s \
    --health-timeout 3s \
    --health-retries 30 \
    --log-driver awslogs \
    --log-opt "awslogs-region=$REGION" \
    --log-opt "awslogs-group=$LOG_GROUP" \
    --log-opt "awslogs-stream=postgres" \
    -v eatsafe-postgres-data:/var/lib/postgresql/data \
    postgres:16-alpine \
    -c shared_buffers=96MB \
    -c max_connections=30 >/dev/null
elif [[ "$(docker inspect -f '{{.State.Running}}' "$DB_CONTAINER")" != "true" ]]; then
  docker start "$DB_CONTAINER" >/dev/null
fi

for _ in $(seq 1 60); do
  if docker exec "$DB_CONTAINER" pg_isready -U "$DB_USER" -d eatsafe >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
docker exec "$DB_CONTAINER" pg_isready -U "$DB_USER" -d eatsafe >/dev/null

TABLE_COUNT="$(docker exec -e PGPASSWORD="$DB_PASSWORD" "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U "$DB_USER" -d eatsafe -Atqc \
  "select count(*) from information_schema.tables where table_schema='public'")"
if [[ "$TABLE_COUNT" == "0" ]]; then
  LATEST_KEY="$(aws s3api list-objects-v2 \
    --region "$REGION" \
    --bucket "$BACKUP_BUCKET" \
    --prefix postgres/ \
    --query 'reverse(sort_by(Contents,&LastModified))[0].Key' \
    --output text 2>/dev/null || true)"
  if [[ -n "$LATEST_KEY" && "$LATEST_KEY" != "None" ]]; then
    aws s3 cp --region "$REGION" "s3://$BACKUP_BUCKET/$LATEST_KEY" "$APP_ROOT/backups/restore.dump"
    docker exec -i -e PGPASSWORD="$DB_PASSWORD" "$DB_CONTAINER" \
      pg_restore -h 127.0.0.1 -U "$DB_USER" -d eatsafe --no-owner --no-privileges \
      < "$APP_ROOT/backups/restore.dump"
    rm -f "$APP_ROOT/backups/restore.dump"
  fi
fi

REGISTRY="${IMAGE_URI%%/*}"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null
docker pull "$IMAGE_URI" >/dev/null

ACTIVE_CONTAINER=""
ACTIVE_PORT="3001"
if [[ -f "$STATE_FILE" ]]; then
  read -r ACTIVE_CONTAINER ACTIVE_PORT < "$STATE_FILE" || true
fi
if [[ "$ACTIVE_PORT" == "3001" ]]; then
  NEXT_PORT="3002"
else
  NEXT_PORT="3001"
fi
NEXT_CONTAINER="eatsafe-app-$(date -u +%Y%m%d%H%M%S)"

docker rm -f "$NEXT_CONTAINER" >/dev/null 2>&1 || true
docker run -d \
  --name "$NEXT_CONTAINER" \
  --restart unless-stopped \
  --network "$NETWORK" \
  --env-file "$APP_ROOT/secrets/application.env" \
  --memory 1100m \
  --health-cmd "node -e \"fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"" \
  --health-interval 10s \
  --health-timeout 5s \
  --health-retries 30 \
  --log-driver awslogs \
  --log-opt "awslogs-region=$REGION" \
  --log-opt "awslogs-group=$LOG_GROUP" \
  --log-opt "awslogs-stream=$NEXT_CONTAINER" \
  -p "127.0.0.1:$NEXT_PORT:3000" \
  "$IMAGE_URI" >/dev/null

for _ in $(seq 1 90); do
  if curl --fail --silent --max-time 5 "http://127.0.0.1:$NEXT_PORT/api/health" >/dev/null; then
    break
  fi
  if [[ "$(docker inspect -f '{{.State.Status}}' "$NEXT_CONTAINER")" == "exited" ]]; then
    docker logs "$NEXT_CONTAINER" >&2 || true
    exit 1
  fi
  sleep 2
done
curl --fail --silent --max-time 5 "http://127.0.0.1:$NEXT_PORT/api/health" >/dev/null

cat > "$APP_ROOT/nginx.conf" <<EOF
events { worker_connections 256; }
http {
  # The 64-character origin token needs a larger map hash bucket than the
  # Alpine Nginx default on x86_64.
  map_hash_bucket_size 128;
  map \$http_x_origin_verify \$origin_allowed {
    default 0;
    "$ORIGIN_SECRET" 1;
  }
  limit_req_zone \$http_x_forwarded_for zone=eatsafe_per_ip:10m rate=10r/s;
  server {
    listen 80 default_server;
    client_max_body_size 12m;
    if (\$origin_allowed = 0) { return 403; }
    location / {
      limit_req zone=eatsafe_per_ip burst=30 nodelay;
      proxy_pass http://127.0.0.1:$NEXT_PORT;
      proxy_http_version 1.1;
      proxy_set_header Host \$host;
      proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto https;
      proxy_buffering off;
      proxy_read_timeout 180s;
    }
  }
}
EOF

docker rm -f "$PROXY_CONTAINER" >/dev/null 2>&1 || true
docker run -d \
  --name "$PROXY_CONTAINER" \
  --restart unless-stopped \
  --network host \
  --memory 128m \
  --log-driver awslogs \
  --log-opt "awslogs-region=$REGION" \
  --log-opt "awslogs-group=$LOG_GROUP" \
  --log-opt "awslogs-stream=proxy" \
  -v "$APP_ROOT/nginx.conf:/etc/nginx/nginx.conf:ro" \
  nginx:1.29-alpine >/dev/null

for _ in $(seq 1 30); do
  if curl --fail --silent --max-time 5 -H "x-origin-verify: $ORIGIN_SECRET" \
    http://127.0.0.1/api/health >/dev/null; then
    break
  fi
  sleep 1
done
curl --fail --silent --max-time 5 -H "x-origin-verify: $ORIGIN_SECRET" \
  http://127.0.0.1/api/health >/dev/null

printf '%s %s\n' "$NEXT_CONTAINER" "$NEXT_PORT" > "$STATE_FILE"
if [[ -n "$ACTIVE_CONTAINER" && "$ACTIVE_CONTAINER" != "$NEXT_CONTAINER" ]]; then
  docker rm -f "$ACTIVE_CONTAINER" >/dev/null 2>&1 || true
fi

cat > "$APP_ROOT/backup.sh" <<EOF
#!/usr/bin/env bash
set -Eeuo pipefail
stamp="\$(date -u +%Y%m%dT%H%M%SZ)"
file="$APP_ROOT/backups/eatsafe-\$stamp.dump"
docker exec -e PGPASSWORD='$DB_PASSWORD' '$DB_CONTAINER' pg_dump -h 127.0.0.1 -U '$DB_USER' -d eatsafe -Fc > "\$file"
aws s3 cp --region '$REGION' "\$file" 's3://$BACKUP_BUCKET/postgres/'
rm -f "\$file"
EOF
chmod 700 "$APP_ROOT/backup.sh"
cat > /etc/cron.d/eatsafe-backup <<EOF
17 18 * * * root $APP_ROOT/backup.sh >> /var/log/eatsafe-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/eatsafe-backup

docker image prune -f >/dev/null
echo "EatSafe EC2 deployment completed on port $NEXT_PORT"
