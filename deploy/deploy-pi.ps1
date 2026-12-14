# Builds the game and puts it on the Raspberry Pi over SSH (key sign-in).
# Usage: .\deploy\deploy-pi.ps1 -Pi user@address
param([Parameter(Mandatory)][string]$Pi)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

function Invoke-Checked([string]$Name, [scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "$Name failed" }
}

Invoke-Checked 'TV page build' { npm run tv:build }
Invoke-Checked 'Server build' { npx vite build --config deploy/vite.server.config.ts }

Invoke-Checked 'Creating folders' { ssh $Pi 'rm -rf orb-rhythm/tv/dist && mkdir -p orb-rhythm/server orb-rhythm/tv' }
Invoke-Checked 'Copying server' { scp -q deploy/dist/server.mjs "${Pi}:orb-rhythm/server/" }
Invoke-Checked 'Copying TV page' { scp -q -r tv/dist "${Pi}:orb-rhythm/tv/" }
Invoke-Checked 'Copying setup script' { scp -q deploy/pi-setup.sh "${Pi}:orb-rhythm/" }
# Strip Windows line endings in case git added them.
Invoke-Checked 'Setup on the Pi' { ssh $Pi "sed -i 's/\r$//' orb-rhythm/pi-setup.sh && bash orb-rhythm/pi-setup.sh" }
