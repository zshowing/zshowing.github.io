#!/usr/bin/env bash
set -euo pipefail

# 一键拉取并构建 Twikoo 2.x 官方 Cloudflare Workers 适配器后部署到 Cloudflare
# 用法：
#   cd workers/twikoo
#   ./deploy.sh          # 构建并部署
#   ./deploy.sh --dry-run # 仅构建并做 wrangler dry-run 检查

TWIKOO_VERSION="${TWIKOO_VERSION:-2.0.22}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BUILD_ROOT="${TMPDIR:-/tmp}/twikoo-cf-build-${TWIKOO_VERSION}"
OUT_DIR="${SCRIPT_DIR}/.build"

if grep -q "REPLACE_WITH_YOUR_D1_DATABASE_ID" "${SCRIPT_DIR}/wrangler.jsonc"; then
  echo "❌ 请先在 workers/twikoo/wrangler.jsonc 中填入你的 D1 database_id。"
  echo "   可先执行：npx wrangler d1 create jon-observer-twikoo"
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  if command -v corepack >/dev/null 2>&1; then
    echo "→ 检测到 corepack，准备使用 corepack pnpm…"
    PNPM_CMD=(corepack pnpm)
  else
    echo "❌ 未找到 pnpm 或 corepack，请先安装 pnpm（如 npm i -g pnpm）。"
    exit 1
  fi
else
  PNPM_CMD=(pnpm)
fi

echo "→ 准备 Twikoo v${TWIKOO_VERSION} 源码（${BUILD_ROOT}）…"
if [ ! -d "${BUILD_ROOT}/.git" ]; then
  rm -rf "${BUILD_ROOT}"
  git clone --depth 1 --branch "${TWIKOO_VERSION}" https://github.com/twikoojs/twikoo.git "${BUILD_ROOT}"
fi

echo "→ 安装依赖并构建 @twikoojs/cloudflare…"
(
  cd "${BUILD_ROOT}"
  npm_config_engine_strict=false "${PNPM_CMD[@]}" install --frozen-lockfile || npm_config_engine_strict=false "${PNPM_CMD[@]}" install
  "${PNPM_CMD[@]}" -r --filter '@twikoojs/cloudflare...' build
)

echo "→ 拷贝构建产物到 ${OUT_DIR}/dist …"
rm -rf "${OUT_DIR}"
mkdir -p "${OUT_DIR}"
cp -R "${BUILD_ROOT}/packages/server-cloudflare/dist" "${OUT_DIR}/dist"

echo "→ 执行 Wrangler 部署…"
cd "${SCRIPT_DIR}"
if [ "${1:-}" = "--dry-run" ]; then
  npx wrangler deploy --dry-run
else
  npx wrangler deploy
fi

echo "✅ 完成！可访问 https://comment.jon.observer 检查是否返回 Twikoo 欢迎 JSON。"
