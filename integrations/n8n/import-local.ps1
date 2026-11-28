#Requires -Version 5.1
[CmdletBinding()]
param([switch]$Mailpit, [switch]$TestSmtp)
$ErrorActionPreference = 'Stop'
$previousOutputEncoding=$OutputEncoding
$OutputEncoding=[Text.UTF8Encoding]::new($false)
if ($TestSmtp -and -not $Mailpit) { throw 'Use -TestSmtp somente junto de -Mailpit.' }
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $repo
try {
    # Impede importar uma fonte divergente do gerador oficial.
    & node integrations/n8n/scripts/setup/build-sla-workflow.mjs --check
    if ($LASTEXITCODE -ne 0) { throw 'Workflow fonte divergente do gerador.' }
    $compose = @('compose','--env-file','integrations/n8n/.env.local','-f','integrations/n8n/compose.local.yaml')
    $container = & docker @compose ps --status running -q n8n
    if ($LASTEXITCODE -ne 0 -or -not $container -or @($container).Count -ne 1) { throw 'Esperada uma instancia n8n local em execucao.' }
    $scriptPath = '/tmp/supportatos-import-' + [guid]::NewGuid().ToString('N') + '.mjs'
    try {
        & docker cp integrations/n8n/scripts/importacao/import-sla.mjs "${container}:$scriptPath"
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao copiar importador para o container.' }
        $modeArguments = @()
        if ($Mailpit) { $modeArguments += '--mailpit' }
        if ($TestSmtp) { $modeArguments += '--test-smtp' }
        Get-Content integrations/n8n/workflows/sla/supportatos-sla-email.workflow.json -Raw -Encoding UTF8 |
            & docker exec -i --user node $container node $scriptPath @modeArguments
        if ($LASTEXITCODE -ne 0) { throw 'Importacao/validacao recusada. Confira a mensagem acima; nenhum workflow foi executado.' }
    } finally {
        # docker cp cria o arquivo como root; remove apenas este arquivo de codigo publico.
        & docker exec --user root $container rm -f $scriptPath
    }
} finally { Pop-Location; $OutputEncoding=$previousOutputEncoding }
