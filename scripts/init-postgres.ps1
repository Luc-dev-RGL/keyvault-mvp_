#Requires -Version 5.1
<#
.SYNOPSIS
  Cree la base PostgreSQL locale et l'utilisateur applicatif KeyVault
  (privilèges limités : propriétaire de la base uniquement), puis applique
  le schéma SQL brut backend/sql/001_init.sql via psql.

.EXAMPLE
  .\scripts\init-postgres.ps1 -DbName keyvault -AppUser keyvault_app -AppPassword "MotDePasseFort123!"

.NOTES
  Nécessite psql dans le PATH (installation native de PostgreSQL).
  Aucun ORM : le schéma est un script SQL appliqué tel quel, exécuté avec
  l'utilisateur applicatif afin que les tables lui appartiennent.
#>
param(
  [string]$DbName = "keyvault",
  [string]$AppUser = "keyvault_app",
  [Parameter(Mandatory = $true)][string]$AppPassword,
  [string]$AdminUser = "postgres",
  [string]$SqlFile = "backend/sql/001_init.sql",
  [switch]$SkipSchema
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

# 3. Privilèges (base réservée au compte applicatif)
& psql -U $AdminUser -d postgres -c "REVOKE ALL PRIVILEGES ON DATABASE $DbName FROM PUBLIC"
& psql -U $AdminUser -d postgres -c "GRANT ALL PRIVILEGES ON DATABASE $DbName TO $AppUser"

# 4. Schéma SQL brut (aucun ORM) — appliqué une seule fois, avec le compte
#    applicatif pour que les tables et types lui appartiennent.
if (-not $SkipSchema) {
  if (-not (Test-Path $SqlFile)) {
    throw "Fichier SQL introuvable : $SqlFile (lancer le script depuis la racine du dépôt)"
  }

  $coreTables = @('users', 'organizations', 'projects', 'secrets', 'access_requests')
  $missingTables = @($coreTables | Where-Object {
    $present = & psql -U $AdminUser -d $DbName -tAc "SELECT to_regclass('public.$_') IS NOT NULL"
    $present -ne "t"
  })
  if ($missingTables.Count -eq 0) {
    Write-Host "Schéma déjà appliqué (tables principales présentes)." -ForegroundColor Yellow
  } elseif ((& psql -U $AdminUser -d $DbName -tAc "SELECT to_regclass('public.users') IS NOT NULL") -eq "t") {
    throw "Installation PostgreSQL partielle détectée. Tables manquantes : $($missingTables -join ', '). Restaurez une sauvegarde ou réparez le schéma avant de continuer."
  } else {
    Write-Host "Application du schéma : $SqlFile" -ForegroundColor Cyan
    $env:PGPASSWORD = $AppPassword
    & psql -h localhost -U $AppUser -d $DbName -v ON_ERROR_STOP=1 -f $SqlFile
    Remove-Item Env:PGPASSWORD
    if ($LASTEXITCODE -ne 0) {
      throw "Échec de l'application du schéma SQL (psql code $LASTEXITCODE)."
    }
    Write-Host "Schéma créé (17 tables, types énumérés, triggers updated_at)." -ForegroundColor Green
  }
}

Write-Host ""
Write-Host "DATABASE_URL a renseigner dans backend\.env :" -ForegroundColor Cyan
Write-Host "  postgresql://${AppUser}:${AppPassword}@localhost:5432/${DbName}"
Write-Host ""
Write-Host "Puis : cd backend ; npm install ; npm run dev"
