#Requires -Version 5.1
<#
.SYNOPSIS
  Cree la base PostgreSQL locale et l'utilisateur applicatif KeyVault
  (privilèges limités : propriétaire de la base uniquement).

.EXAMPLE
  .\scripts\init-postgres.ps1 -DbName keyvault -AppUser keyvault_app -AppPassword "MotDePasseFort123!"

.NOTES
  Nécessite psql dans le PATH (installation native de PostgreSQL).
#>
param(
  [string]$DbName = "keyvault",
  [string]$AppUser = "keyvault_app",
  [Parameter(Mandatory = $true)][string]$AppPassword,
  [string]$AdminUser = "postgres"
)

$ErrorActionPreference = "Stop"

Write-Host "== KeyVault : initialisation PostgreSQL ==" -ForegroundColor Cyan

# 1. Utilisateur applicatif (créé seulement s'il n'existe pas)
$roleExists = & psql -U $AdminUser -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname = '$AppUser'"
if ($roleExists -ne "1") {
  & psql -U $AdminUser -d postgres -c "CREATE ROLE $AppUser LOGIN PASSWORD '$AppPassword'"
  Write-Host "Utilisateur '$AppUser' créé." -ForegroundColor Green
} else {
  Write-Host "Utilisateur '$AppUser' déjà présent." -ForegroundColor Yellow
}

# 2. Base de données (créée seulement si absente)
$dbExists = & psql -U $AdminUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DbName'"
if ($dbExists -ne "1") {
  & psql -U $AdminUser -d postgres -c "CREATE DATABASE $DbName OWNER $AppUser"
  Write-Host "Base '$DbName' créée (propriétaire : $AppUser)." -ForegroundColor Green
} else {
  Write-Host "Base '$DbName' déjà présente." -ForegroundColor Yellow
}

# 3. Privilèges (migrations réservées au contexte prévu : l'applicatif est propriétaire)
& psql -U $AdminUser -d postgres -c "REVOKE ALL PRIVILEGES ON DATABASE $DbName FROM PUBLIC"
& psql -U $AdminUser -d postgres -c "GRANT ALL PRIVILEGES ON DATABASE $DbName TO $AppUser"

Write-Host ""
Write-Host "DATABASE_URL a renseigner dans backend\.env :" -ForegroundColor Cyan
Write-Host "  postgresql://${AppUser}:${AppPassword}@localhost:5432/${DbName}"
Write-Host ""
Write-Host "Puis : cd backend ; npm run prisma:generate ; npm run prisma:migrate -- --name init"
