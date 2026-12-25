#!/bin/sh
# This is a local developer fixture. No real credentials are used.
set -eu
cd "$(dirname "$0")/../.."
if [ -n "${NETLIFY:-}" ]; then echo "Nur für ein lokales Arbeitsverzeichnis."; exit 1; fi
export NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_ATLAS_ACTIVITY=1
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:47961 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture
export NEXT_PUBLIC_ATLAS_PLUS_PREVIEW=true ATLAS_EDITORIAL_FIXTURE=local-only
export ATLAS_ADMIN_PASSWORD=local-only-fixture ADMIN_SESSION_SECRET=atlas-local-integration-test
export ATLAS_BILLING_MODE=off MAINTENANCE_MODE=false
export OUT="${OUT:-$PWD/../outputs/ATLAS-Admin}"
export ACTIVITY_OUTPUT="$OUT/Activity"
case "${1:-preview}" in
 preview|check) exec node scripts/editorial/preview.cjs "${1:-preview}" ;;
 db) exec node scripts/editorial/local.cjs ;;
 build) exec npm run build ;;
 app) exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 47960 ;;
 browser) shift; mkdir -p "$OUT/Messwerte" "$OUT/Ansichten"; exec node scripts/editorial/browser.cjs "$@" ;;
 verify) mkdir -p "$OUT/Messwerte" "$OUT/Ansichten" "$OUT/Activity"; npm run editorial:test && npm run editorial:api && npm run editorial:browser && npm run activity:browser && node scripts/editorial/benchmark.cjs ;;
 *) echo "preview | check | db | build | app | browser | verify"; exit 2 ;;
esac
