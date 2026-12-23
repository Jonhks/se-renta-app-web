#!/usr/bin/env bash
# Linux amd64, rootless Docker VFS. Download only a pinned, verified filesystem.
set -euo pipefail
image=ghcr.io/supabase/postgres:17.12.0.009
if docker image inspect "$image" >/dev/null 2>&1; then exit 0; fi
if [ "$(docker info --format '{{.Driver}}')" != vfs ]; then docker pull "$image"; exit 0; fi
here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
cd "$work"
curl -fsSL https://github.com/google/go-containerregistry/releases/download/v0.20.3/go-containerregistry_Linux_x86_64.tar.gz -o crane.tar.gz
echo '36c67a932f489b3f2724b64af90b599a8ef2aa7b004872597373c0ad694dc059  crane.tar.gz' | sha256sum -c
tar xzf crane.tar.gz crane
source_image=ghcr.io/supabase/postgres@sha256:ba2838cc899e995476b6632c7e700cb47de3d2834ab3b4710e2b7d3decf984e5
./crane config "$source_image" > config
./crane export "$source_image" postgres.tar
python3 "$here/import.py"
