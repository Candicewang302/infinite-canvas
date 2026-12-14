$ErrorActionPreference="Stop"
Set-Location "$PSScriptRoot/mxpage"
$env:NEXT_TELEMETRY_DISABLED="1"
node scripts/run-next-safe.cjs dev --hostname 127.0.0.1 --port 3213
