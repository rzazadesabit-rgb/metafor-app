# Starts the OFFLINE test copy of the Metafor app on this PC.
# Needs Docker Desktop (running) and Node.js. Nothing is published online.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "`n=== Metafor app - offline test copy ===`n" -ForegroundColor Cyan

docker info *> $null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker Desktop is not running. Open Docker Desktop, wait until it says 'Engine running', then run this again." -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

if (-not (Test-Path node_modules)) { Write-Host "First start: installing app parts (a few minutes)..."; npm install; if ($LASTEXITCODE -ne 0) { throw "npm install failed" } }

Write-Host "Starting the database (first time downloads about 2-3 GB, later it takes ~20 seconds)..."
npx --yes supabase start
if ($LASTEXITCODE -ne 0) { throw "Database did not start" }

if (-not (Test-Path .local-db-ready)) {
  Write-Host "Creating tables and sample data..."
  npx --yes supabase db reset
  if ($LASTEXITCODE -ne 0) { throw "Database setup failed" }
  New-Item .local-db-ready -ItemType File | Out-Null
}

# this PC's address on the Wi-Fi / network, so the phone can reach it
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
  $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback|VirtualBox|VMware'
} | Sort-Object InterfaceMetric | Select-Object -First 1).IPAddress
if (-not $ip) { $ip = 'localhost' }

$status = npx --yes supabase status -o json | ConvertFrom-Json
$key = if ($status.PUBLISHABLE_KEY) { $status.PUBLISHABLE_KEY } else { $status.ANON_KEY }
"VITE_SUPABASE_URL=http://${ip}:54321`nVITE_SUPABASE_ANON_KEY=$key" | Set-Content -Encoding ascii .env.local

Write-Host ""
Write-Host "Ready. Keep this window open while testing." -ForegroundColor Green
Write-Host "  On this PC:   http://localhost:5173"
Write-Host "  On the phone: http://${ip}:5173   (phone must be on the same Wi-Fi)" -ForegroundColor Yellow
Write-Host "  Sign in as admin:    sabit@metafor.test / metafor-test"
Write-Host "  Sign in as employee: nadir@metafor.test / metafor-test"
Write-Host "  If Windows asks to allow Node.js or Docker on the network, choose Allow (Private networks)."
Write-Host ""
Start-Process "http://localhost:5173"
npm run dev -- --host
