[CmdletBinding()]
param(
  [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin',
  [ValidateRange(1024, 65535)]
  [int]$Port = 55434
)

# Proves supabase/rollbacks/showcase_down.sql on a throwaway local cluster:
#  1. schema built without the showcase migrations  -> dump A
#  2. showcase migrations applied; the undo refuses without -v confirm; with it, it runs -> dump B
#  3. A and B must be identical (public and internal schemas)
#  4. the showcase migrations apply again afterwards and their tests pass

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$initdb = Join-Path $PostgresBin 'initdb.exe'
$pgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
$psql = Join-Path $PostgresBin 'psql.exe'
$pgDump = Join-Path $PostgresBin 'pg_dump.exe'
foreach ($executable in @($initdb, $pgCtl, $psql, $pgDump)) {
  if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) { throw "Required PostgreSQL executable was not found: $executable" }
}

$firstShowcase = '20261207033845'
$undo = Join-Path $repoRoot 'supabase\rollbacks\showcase_down.sql'
$migrations = Get-ChildItem (Join-Path $repoRoot 'supabase\migrations') -Filter '*.sql' | Sort-Object Name
$before = @($migrations | Where-Object { $_.Name.Substring(0, 14) -lt $firstShowcase })
$showcase = @($migrations | Where-Object { $_.Name.Substring(0, 14) -ge $firstShowcase })
$other = @($showcase | Where-Object { $_.Name -notlike '*showcase*' })
if ($other.Count -gt 0) {
  throw "Migrations after the showcase that are not showcase migrations: $($other.Name -join ', '). Update this test and the undo script."
}

$tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())

# Stop and remove clusters left behind by an interrupted earlier run (they would hold the port).
Get-ChildItem -LiteralPath $tempRoot -Directory -Filter 'ccis-showcase-rollback-*' -ErrorAction SilentlyContinue | ForEach-Object {
  if (Test-Path -LiteralPath (Join-Path $_.FullName 'postmaster.pid')) {
    & $pgCtl --pgdata=$($_.FullName) --mode=fast --wait stop | Out-Null
  }
  Remove-Item -LiteralPath $_.FullName -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue
}
$dataDir = [System.IO.Path]::GetFullPath((Join-Path $tempRoot "ccis-showcase-rollback-$PID"))
if (-not $dataDir.StartsWith($tempRoot, [System.StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe temporary path: $dataDir" }
$databaseUrl = "postgresql://postgres@127.0.0.1:$Port/postgres"
$serverStarted = $false

function Invoke-SqlFile([string]$Path, [string[]]$Extra = @()) {
  & $psql $databaseUrl -X -q --set ON_ERROR_STOP=1 @Extra --file $Path
  if ($LASTEXITCODE -ne 0) { throw "SQL failed: $Path" }
}

function Get-Schema {
  $dump = & $pgDump $databaseUrl --schema-only --no-owner --schema=public --schema=internal
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }
  # pg_dump 18 adds a random \restrict key to every dump; it is not part of the schema.
  return ($dump | Where-Object { $_ -notmatch '^\\(un)?restrict ' }) -join "`n"
}

function Invoke-Migrations($List) {
  foreach ($migration in $List) {
    if ($migration.Name -eq '20260824124000_scheduled_email_worker.sql') {
      Invoke-SqlFile (Join-Path $repoRoot 'supabase\tests\local_scheduled_email_worker_bootstrap.sql')
    } else {
      Invoke-SqlFile $migration.FullName
    }
  }
}

try {
  New-Item -ItemType Directory -Path $dataDir | Out-Null
  & $initdb --pgdata=$dataDir --auth=trust --username=postgres --encoding=UTF8 --no-locale | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
  $serverLog = Join-Path $dataDir 'postgres.log'
  # Never pipe this: the server inherits the output handle and the pipe would never close.
  & $pgCtl --pgdata=$dataDir --log=$serverLog --options="-p $Port" --wait start
  if ($LASTEXITCODE -ne 0) { throw 'pg_ctl start failed' }
  $serverStarted = $true

  Invoke-SqlFile (Join-Path $repoRoot 'supabase\tests\local_supabase_bootstrap.sql')
  Invoke-Migrations $before
  $schemaWithout = Get-Schema
  Write-Host "Built the schema without the showcase ($($before.Count) migrations)."

  Invoke-Migrations $showcase
  Write-Host "Applied $($showcase.Count) showcase migrations: $($showcase.Name -join ', ')"

  # Without the confirmation the script must change nothing.
  & $psql $databaseUrl -X -q --set ON_ERROR_STOP=1 --file $undo | Out-Null
  & $psql $databaseUrl -X -q --set ON_ERROR_STOP=1 -v confirm=yes --file $undo | Out-Null
  $stillThere = & $psql $databaseUrl -X -At -c "SELECT to_regclass('public.showcase_posts') IS NOT NULL"
  if ($stillThere -ne 't') { throw 'The undo script ran without -v confirm=drop-showcase.' }
  Write-Host 'Without the exact confirmation the undo script changed nothing.'

  Invoke-SqlFile $undo @('-v', 'confirm=drop-showcase')
  $schemaAfterUndo = Get-Schema
  if ($schemaAfterUndo -ne $schemaWithout) {
    $a = Join-Path $dataDir 'without.sql'; $b = Join-Path $dataDir 'after-undo.sql'
    $schemaWithout | Set-Content -Encoding utf8 $a; $schemaAfterUndo | Set-Content -Encoding utf8 $b
    $diff = Compare-Object (Get-Content $a) (Get-Content $b) | Select-Object -First 40 | Out-String
    throw "After the undo the schema differs from the one built without the showcase:`n$diff"
  }
  Write-Host 'After the undo the schema is identical to the one built without the showcase.'

  Invoke-Migrations $showcase
  Invoke-SqlFile (Join-Path $repoRoot 'supabase\tests\students_showcase_rls.sql')
  Invoke-SqlFile (Join-Path $repoRoot 'supabase\tests\security_contract.sql')
  Write-Host 'Showcase rollback test passed: the migrations apply again and their tests pass.'
} finally {
  if ($serverStarted) { & $pgCtl --pgdata=$dataDir --mode=fast --wait stop | Out-Null }
  if ((Test-Path -LiteralPath $dataDir) -and ([System.IO.Path]::GetFileName($dataDir) -like 'ccis-showcase-rollback-*')) {
    Remove-Item -LiteralPath $dataDir -Recurse -Force -Confirm:$false
  }
}
