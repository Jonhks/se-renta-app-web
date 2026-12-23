#!/usr/bin/env bash
set -euo pipefail
{ echo 'begin;'; cat cloud/private.sql cloud/advisors.sql cloud/check-pilot.sql tests/private.sql; echo 'rollback;'; } | docker exec -i supabase_db_se-renta-app-web psql -U postgres -d postgres -v ON_ERROR_STOP=1
