#Requires -Version 5.1
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$previousOutputEncoding=$OutputEncoding
$OutputEncoding=[Text.UTF8Encoding]::new($false)
Push-Location (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
try {
    & node integrations/n8n/scripts/setup/build-inatividade-workflow.mjs --check
    if($LASTEXITCODE -ne 0) {throw 'JSON de inatividade divergente do gerador.'}
    $container=& docker compose --env-file integrations/n8n/.env.local -f integrations/n8n/compose.local.yaml ps --status running -q n8n
    if($LASTEXITCODE -ne 0 -or -not $container -or @($container).Count -ne 1) {throw 'Esperado um container n8n local ativo.'}
    $scriptPath='/tmp/inatividade-import-'+[guid]::NewGuid().ToString('N')+'.mjs'
    try {
        & docker cp integrations/n8n/scripts/importacao/import-inatividade.mjs "${container}:$scriptPath"
        if($LASTEXITCODE -ne 0) {throw 'Falha ao copiar importador.'}
        Get-Content integrations/n8n/workflows/inatividade/supportatos-inatividade-cliente.workflow.json -Raw -Encoding UTF8 |
            & docker exec -i --user node $container node $scriptPath
        if($LASTEXITCODE -ne 0) {throw 'Importacao/validacao recusada; nenhum workflow executado.'}
    } finally {& docker exec --user root $container rm -f $scriptPath}
} finally {Pop-Location; $OutputEncoding=$previousOutputEncoding}
