#!/bin/bash
# Generate @dydxprotocol/v4-proto sources from the NAXA v4-chain proto tree.
# Telescope flags match indexer/packages/v4-protos build:proto.
set -euo pipefail

NODE_BIN="${NODE_BIN:-/home/peter/naxa-d8-validation-tools/node-v22.23.5-linux-x64/bin}"
export PATH="${NODE_BIN}:${PATH}"

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
PKG_DIR=$(cd "${SCRIPT_DIR}/.." && pwd)
CHAIN="${NAXA_V4_CHAIN:-/home/peter/naxastack/v4-chain}"
EXPORT_DIR="${CHAIN}/proto/.proto-export"

if [[ ! -d "${CHAIN}/proto" ]]; then
  echo "v4-chain proto directory not found: ${CHAIN}/proto" >&2
  exit 1
fi

echo "v4-chain HEAD: $(git -C "${CHAIN}" rev-parse HEAD)"
git -C "${CHAIN}" status --short -- proto || true

cd "${CHAIN}/proto"
rm -rf "${EXPORT_DIR}"
buf export --config ./buf.yaml --output "${EXPORT_DIR}" --exclude-imports
buf export buf.build/cosmos/cosmos-sdk:v0.50.0 --output "${EXPORT_DIR}"

cd "${PKG_DIR}"
if [[ ! -x .tooling/node_modules/.bin/telescope ]]; then
  mkdir -p .tooling
  npm install --ignore-scripts --prefix .tooling @osmonauts/telescope@0.80.0
fi

rm -rf src/codegen
.tooling/node_modules/.bin/telescope transpile \
  --protoDirs "${EXPORT_DIR}" \
  --outPath ./src/codegen \
  --no-includeAminos \
  --includeLCDClients \
  --includeRPCClients

rm -rf "${EXPORT_DIR}"
echo "generated ${PKG_DIR}/src/codegen"
