#Requires -Version 5.1
<#
.SYNOPSIS
  Restaure une sauvegarde PostgreSQL KeyVault (format custom pg_dump).

.EXAMPLE
  .\scripts\restore-db.ps1 -Database keyvault -AppUser keyvault_app -BackupFile .\backups\keyvault-20251101-1200.dump

.NOTES
  La base doit exister (cf. init-postgres.ps1). --clean supprime les objets
  existants avant restauration : operation destructive, a confirmer.
#>
param(
  [string]$Database = "keyvault",
  [string]$AppUser = "keyvault_app",
  [Parameter(Mandatory = $true)][string]$BackupFile
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupFile)) {
  Write-Error "Fichier de sauvegarde introuvable : $BackupFile"
}

$confirmation = Read-Host "ATTENTION : les objets existants de '$Database' seront remplaces. Continuer ? (oui/non)"
if ($confirmation -ne "oui") {
  Write-Host "Restauration annulee." -ForegroundColor Yellow
  exit 0
}

Write-Host "Restauration de '$BackupFile' vers '$Database'..." -ForegroundColor Cyan
& pg_restore -U $AppUser -d $Database --clean --if-exists $BackupFile

if ($LASTEXITCODE -eq 0) {
  Write-Host "Restauration terminee." -ForegroundColor Green
} else {
  Write-Error "Echec de la restauration (pg_restore)."
}
