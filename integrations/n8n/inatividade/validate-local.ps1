#Requires -Version 5.1
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
Push-Location (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
try {
    & node integrations/n8n/scripts/setup/build-inatividade-workflow.mjs --check
    if($LASTEXITCODE -ne 0) {throw 'JSON de inatividade divergente.'}
    & node --test integrations/n8n/tests/inatividade-workflow.test.mjs
    if($LASTEXITCODE -ne 0) {throw 'Testes de estrutura/Code falharam.'}
    & dotnet build integrations/n8n/inatividade/runner/InatividadeRunner.csproj --verbosity quiet
    if($LASTEXITCODE -ne 0) {throw 'Build do runner falhou.'}
    $privateRoot=(Resolve-Path integrations/n8n/local/auth).Path
    & dotnet integrations/n8n/inatividade/runner/bin/Debug/net10.0/InatividadeRunner.dll $privateRoot (Get-Location).Path
    if($LASTEXITCODE -ne 0) {throw 'Validacao isolada falhou.'}
} finally {Pop-Location}
