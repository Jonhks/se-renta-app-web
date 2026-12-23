#!/usr/bin/env bash
# Run from the application root. No production endpoint or OAuth secret required.
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
node_modules/.bin/eslint app lib/pilot.ts lib/policy.ts proxy.ts scripts/*.mjs tests/*.mjs
node_modules/.bin/tsc --noEmit
node --test tests/preview.mjs tests/pwa.mjs tests/import.mjs
node --test tests/community.mjs tests/cloud.mjs
if [[ "${1:-}" == "--integration" ]]; then
  for file in tests/roles.sql tests/reconsideration.sql tests/evidence.sql tests/performance.sql; do
    docker exec -i supabase_db_se-renta-app-web psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$file"
  done
  bash scripts/test-private.sh
  node --test tests/concurrency.mjs
  node --import tsx tests/panel.mjs
  node tests/mobile.mjs
fi
