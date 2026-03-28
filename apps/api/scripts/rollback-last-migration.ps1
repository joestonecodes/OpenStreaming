param(
  [string]$Migration = "20260326233000_init"
)

$downPath = Join-Path $PSScriptRoot "..\\prisma\\migrations\\$Migration\\down.sql"

if (-not (Test-Path $downPath)) {
  throw "Rollback file not found: $downPath"
}

if (-not $env:DATABASE_URL) {
  throw "DATABASE_URL must be set before running rollback."
}

psql $env:DATABASE_URL -f $downPath
