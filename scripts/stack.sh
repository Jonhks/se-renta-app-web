#!/usr/bin/env bash
set -euo pipefail
export SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io
bash scripts/docker/prepare.sh
# Avoid printing local credentials on startup.
npx -y supabase@3.7.0 start -x studio,edge-runtime,logflare,vector,realtime,imgproxy,mailpit,postgres-meta >/dev/null
