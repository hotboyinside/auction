#!/bin/sh
set -eu

suite="${1:-all}"
case "$suite" in
  all|integration|e2e) ;;
  *) echo "Unknown test suite: $suite" >&2; exit 2 ;;
esac

# Имена проекта и томов всегда новые, даже если в терминале выбран рабочий стенд.
project="auction-test-$(node -p 'crypto.randomUUID()')"
export COMPOSE_PROJECT_NAME="$project"
export COMPOSE_FILE=compose.yaml:compose.local-tls.yaml
tls_dir=$(mktemp -d /tmp/auction-test.XXXXXX)
export AUCTION_LOCAL_TLS_DIR="$tls_dir"

cleanup() {
  result=$?
  trap - EXIT INT TERM
  if [ "$result" -ne 0 ]; then
    docker compose -p "$project" logs --no-color --tail 80 || true
  fi
  docker compose -p "$project" down --volumes --rmi local || result=1
  rm -f "$tls_dir/key.pem" "$tls_dir/cert.pem" "$tls_dir/listen.conf"
  rmdir "$tls_dir"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Публичный origin нужен сервисам до запуска. Подбираем свободные порты вместе.
ports=$(node --input-type=module <<'JS'
import { createServer } from 'node:net'
import { once } from 'node:events'
const servers = Array.from({ length: 4 }, () => createServer().listen(0, '127.0.0.1'))
await Promise.all(servers.map(server => once(server, 'listening')))
console.log(...servers.map(server => server.address().port))
for (const server of servers) server.close()
JS
)
set -- $ports
export AUCTION_WEB_PORT="$1" AUCTION_WEB_TLS_PORT="$2" AUCTION_MAIL_PORT="$3" AUCTION_STORAGE_PORT="$4"
export AUCTION_TEST_TLS_ORIGIN="https://127.0.0.1:$AUCTION_WEB_TLS_PORT"
export AUCTION_PUBLIC_ORIGIN="$AUCTION_TEST_TLS_ORIGIN"
export AUCTION_TEST_MAIL_ORIGIN="http://127.0.0.1:$AUCTION_MAIL_PORT"

openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
  -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 \
  -keyout "$tls_dir/key.pem" -out "$tls_dir/cert.pem"
cat > "$tls_dir/listen.conf" <<'NGINX'
listen 8443 ssl;
ssl_certificate /etc/nginx/auction-local-tls/cert.pem;
ssl_certificate_key /etc/nginx/auction-local-tls/key.pem;
NGINX

docker compose -p "$project" up --build -d --wait
export NODE_EXTRA_CA_CERTS="$tls_dir/cert.pem"
if [ "$suite" != e2e ]; then
  # Проверка транспорта сама читает auction.orders на чистом стенде.
  docker compose -p "$project" stop deals
  AUCTION_TEST_RABBITMQ=1 node --import tsx --test tests/integration/transport/rabbit-delivery.test.ts
  docker compose -p "$project" start --wait deals
  AUCTION_TEST_ORIGIN="$AUCTION_TEST_TLS_ORIGIN" AUCTION_TEST_RABBITMQ=1 AUCTION_TEST_MAIL=1 AUCTION_TEST_STORAGE=1 \
    node --import tsx --test 'tests/integration/*.test.ts'
fi
if [ "$suite" != integration ]; then
  AUCTION_TEST_ORIGIN="http://127.0.0.1:$AUCTION_WEB_PORT" \
    node --import tsx --test 'tests/e2e/*.test.ts'
fi
