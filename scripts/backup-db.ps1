#Requires -Version 5.1
<#
.SYNOPSIS
  Sauvegarde la base PostgreSQL KeyVault (format custom pg_dump).

.EXAMPLE
  .\scripts\backup-db.ps1 -Database keyvault -AppUser keyvault_app -BackupFile .\backups\keyvault-20251101-1200.dump
#>
param(
  [string]$Database = "keyvault",
  [string]$AppUser = "keyvault_app",
  [Parameter(Mandatory = $true)][string]$BackupFile
)

$ErrorActionPreference = "Stop"

$directory = Split-Path -Parent $BackupFile
if ($directory -and -not (Test-Path $directory)) {
  New-Item -ItemType Directory -Path $directory -Force | Out-Null
}

Write-Host "Sauvegarde de '$Database' vers '$BackupFile'..." -ForegroundColor Cyan
& pg_dump -U $AppUser -d $Database -Fc -f $BackupFile

if ($LASTEXITCODE -eq 0) {
  Write-Host "Sauvegarde terminee." -ForegroundColor Green
  Write-Host "IMPORTANT : sauvegarder la cle de chiffrement maitre SEPAREMENT de la base" -ForegroundColor Yellow
  Write-Host "(sa perte rend les donnees irrecoverables - cf. docs/SECURITY.md)." -ForegroundColor Yellow
} else {
  Write-Error "Echec de la sauvegarde (pg_dump)."
}
