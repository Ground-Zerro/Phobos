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

wait_for_http() {
  local name="$1"
  local url="$2"
  local retries="${3:-90}"
  local i=0
  while [ "$i" -lt "$retries" ]; do
    if curl -fsSk --max-time 3 "${url}" >/dev/null 2>&1; then
      echo "[e2e] ${name} is ready (${url})"
      return 0
    fi
    i=$((i + 1))
    sleep 1
  done
  echo "[e2e] Timed out waiting for ${name} at ${url}" >&2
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

wait_for_http "setup container" "http://127.0.0.1:${SETUP_PORT}/healthz" 90
wait_for_http "app container" "http://127.0.0.1:${APP_PORT}/healthz" 90
wait_for_wg "${APP_CONTAINER}" 60

echo "[e2e] Running Playwright E2E and visual regression tests..."
cd "${E2E_DIR}"
PLAYWRIGHT_BASE_URL="http://127.0.0.1:${APP_PORT}" \
E2E_SETUP_BASE_URL="http://127.0.0.1:${SETUP_PORT}" \
E2E_USERNAME="${E2E_USERNAME}" \
E2E_PASSWORD="${E2E_PASSWORD}" \
npx playwright test "$@"
