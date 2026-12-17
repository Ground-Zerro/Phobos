#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
E2E_DIR="${ROOT_DIR}/e2e"

IMAGE_TAG="${PHOBOS_E2E_IMAGE:-phobos-e2e:local}"
SKIP_BUILD="${PHOBOS_E2E_SKIP_BUILD:-false}"

SETUP_CONTAINER="phobos-e2e-setup-$$"
APP_CONTAINER="phobos-e2e-app-$$"

SETUP_PORT="${PHOBOS_E2E_SETUP_PORT:-15183}"
APP_PORT="${PHOBOS_E2E_APP_PORT:-15184}"

E2E_USERNAME="${E2E_USERNAME:-admin}"
E2E_PASSWORD="${E2E_PASSWORD:-PhobosE2E!2026}"
E2E_CLIENT_USERNAME="${E2E_CLIENT_USERNAME:-viewer}"

TMP_DIR="$(mktemp -d)"

cleanup() {
  local exit_code=$?
  if [ "$exit_code" -ne 0 ]; then
    echo "::group::Docker logs (${APP_CONTAINER})"
    docker logs --tail 200 "${APP_CONTAINER}" 2>&1 || true
    echo "::endgroup::"
    echo "::group::Docker logs (${SETUP_CONTAINER})"
    docker logs --tail 200 "${SETUP_CONTAINER}" 2>&1 || true
    echo "::endgroup::"
  fi
  docker rm -f "${APP_CONTAINER}" "${SETUP_CONTAINER}" >/dev/null 2>&1 || true
  rm -rf "${TMP_DIR}"
  exit "$exit_code"
}
trap cleanup EXIT

wait_for_container_ready() {
  local container="$1"
  local port="$2"
  local retries="${3:-90}"
  local i=0
  while [ "$i" -lt "$retries" ]; do
    if docker exec "${container}" curl -fsSk --max-time 3 "http://127.0.0.1:51831/healthz" >/dev/null 2>&1 \
      && curl -fsSk --max-time 3 "http://127.0.0.1:${port}/api/information" >/dev/null 2>&1; then
      echo "[e2e] ${container} is ready (127.0.0.1:${port})"
      return 0
    fi
    i=$((i + 1))
    sleep 1
  done
  echo "[e2e] Timed out waiting for ${container} on 127.0.0.1:${port}" >&2
  return 1
}

wait_for_wg() {
  local container="$1"
  local retries="${2:-60}"
  local i=0
  while [ "$i" -lt "$retries" ]; do
    if docker exec "${container}" wg show wg0 listen-port >/dev/null 2>&1; then
      echo "[e2e] WireGuard interface wg0 is up inside ${container}"
      return 0
    fi
    i=$((i + 1))
    sleep 1
  done
  echo "[e2e] Timed out waiting for wg0 inside ${container}" >&2
  return 1
}

seed_client_role_user() {
  local container="$1"
  local admin_user="$2"
  local client_user="$3"
  echo "[e2e] Seeding non-admin user (${client_user}, role=2) for live server-side RBAC verification..."
  docker exec -e ADMIN_USER="${admin_user}" -e CLIENT_USER="${client_user}" "${container}" node -e '
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync("/etc/wireguard/phobos.db");
    const admin = db.prepare("SELECT password FROM users_table WHERE username = ? LIMIT 1").get(process.env.ADMIN_USER);
    if (!admin) throw new Error("Admin user not found in sqlite");
    const now = new Date().toISOString();
    db.prepare(
      "INSERT OR IGNORE INTO users_table (username, password, name, email, role, totp_verified, enabled, created_at, updated_at) VALUES (?, ?, ?, NULL, 2, 0, 1, ?, ?)"
    ).run(process.env.CLIENT_USER, admin.password, "Client Viewer", now, now);
    db.close();
  '
}

# Ensure netfilter/wireguard kernel modules are loaded on Linux hosts (e.g. Ubuntu 26.04)
for mod in wireguard ip_tables iptable_filter iptable_nat ip6_tables ip6table_filter ip6table_nat; do
  if command -v sudo >/dev/null 2>&1; then
    sudo -n modprobe "${mod}" 2>/dev/null || true
  else
    modprobe "${mod}" 2>/dev/null || true
  fi
done

if [ "${SKIP_BUILD}" != "true" ]; then
  echo "[e2e] Building production Docker image ${IMAGE_TAG}..."
  docker build -t "${IMAGE_TAG}" "${ROOT_DIR}"
fi

mkdir -p "${TMP_DIR}/setup-data" "${TMP_DIR}/app-data"

echo "[e2e] Starting isolated setup container on 127.0.0.1:${SETUP_PORT}..."
docker run -d \
  --name "${SETUP_CONTAINER}" \
  --cap-add=NET_ADMIN \
  --cap-add=SYS_MODULE \
  --sysctl="net.ipv4.conf.all.src_valid_mark=1" \
  --sysctl="net.ipv4.ip_forward=1" \
  -p "127.0.0.1:${SETUP_PORT}:51831" \
  -e PORT=51831 \
  -e HOST=0.0.0.0 \
  -e INSECURE=true \
  -e INIT_ENABLED=false \
  -e DISABLE_IPV6=true \
  -v "${TMP_DIR}/setup-data:/etc/wireguard" \
  "${IMAGE_TAG}" >/dev/null

echo "[e2e] Starting initialized app container on 127.0.0.1:${APP_PORT}..."
docker run -d \
  --name "${APP_CONTAINER}" \
  --cap-add=NET_ADMIN \
  --cap-add=SYS_MODULE \
  --sysctl="net.ipv4.conf.all.src_valid_mark=1" \
  --sysctl="net.ipv4.ip_forward=1" \
  -p "127.0.0.1:${APP_PORT}:51831" \
  -e PORT=51831 \
  -e HOST=0.0.0.0 \
  -e INSECURE=true \
  -e INIT_ENABLED=true \
  -e INIT_USERNAME="${E2E_USERNAME}" \
  -e INIT_PASSWORD="${E2E_PASSWORD}" \
  -e INIT_HOST=127.0.0.1 \
  -e DISABLE_IPV6=true \
  -v "${TMP_DIR}/app-data:/etc/wireguard" \
  "${IMAGE_TAG}" >/dev/null

wait_for_container_ready "${SETUP_CONTAINER}" "${SETUP_PORT}" 90
wait_for_container_ready "${APP_CONTAINER}" "${APP_PORT}" 90
wait_for_wg "${APP_CONTAINER}" 60
seed_client_role_user "${APP_CONTAINER}" "${E2E_USERNAME}" "${E2E_CLIENT_USERNAME}"

echo "[e2e] Running Playwright E2E and visual regression tests..."
cd "${E2E_DIR}"
PLAYWRIGHT_BASE_URL="http://127.0.0.1:${APP_PORT}" \
E2E_SETUP_BASE_URL="http://127.0.0.1:${SETUP_PORT}" \
E2E_USERNAME="${E2E_USERNAME}" \
E2E_PASSWORD="${E2E_PASSWORD}" \
E2E_CLIENT_USERNAME="${E2E_CLIENT_USERNAME}" \
E2E_CLIENT_PASSWORD="${E2E_PASSWORD}" \
npx playwright test "$@"
