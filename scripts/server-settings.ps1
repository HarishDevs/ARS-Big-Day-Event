# Fills in the database and folders in .env.staging.server or .env.production.server. The password is not shown or sent anywhere.
#   powershell -ExecutionPolicy Bypass -File scripts\server-settings.ps1
param([string]$Target = 'staging', [string]$File = (Join-Path $PSScriptRoot "..\.env.$Target.server"))
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $File)) { Write-Host "Not found: $File"; exit 1 }
$File = (Resolve-Path -LiteralPath $File).Path

function Read-Name([string]$question, [string]$pattern, [string]$hint) {
  while ($true) {
    $answer = "$(Read-Host $question)".Trim()
    if ($answer -cmatch $pattern) { return $answer }
    Write-Host "  $hint" -ForegroundColor Yellow
  }
}
$account = Read-Name 'cPanel account name (Current User in cPanel)' '^[A-Za-z0-9]+$' 'Only letters and numbers, without an underscore.'
$database = Read-Name 'Full database name, as cPanel shows it' '^[A-Za-z0-9]+_\w+$' 'It has an underscore, like account_bigdaystaging.'
$user = Read-Name 'Full database user name, as cPanel shows it' '^[A-Za-z0-9]+_\w+$' 'It has an underscore, like account_bigday.'
do {
  $secret = (New-Object System.Net.NetworkCredential('', (Read-Host 'Password of that database user (hidden)' -AsSecureString))).Password
  if (-not $secret) { Write-Host '  Type the password.' -ForegroundColor Yellow }
} until ($secret)

$login = "mysql://$([Uri]::EscapeDataString($user)):$([Uri]::EscapeDataString($secret))@localhost:3306/$database"
$data = "/home/$account/bigday-data" + $(if ($Target -eq 'staging') { '-staging' })
$new = @{ DATABASE_URL = $login; UPLOAD_DIR = "$data/uploads"; BACKUP_DIR = "$data/backups" }
$lines = [IO.File]::ReadAllLines($File) | ForEach-Object {
  $name = $_.Split('=')[0]
  if ($new.ContainsKey($name)) { "$name=$($new[$name])" } else { $_ }
}
[IO.File]::WriteAllText($File, ($lines -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Saved $File" -ForegroundColor Green
