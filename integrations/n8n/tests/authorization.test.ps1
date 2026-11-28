#Requires -Version 5.1
# Teste isolado da autorizacao de automacoes (Etapa 7F). Nao toca servicos compartilhados:
# usa pasta temporaria para o marcador e sobrescreve Read-Host/host/estado. Somente leitura do repo.
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
. (Join-Path $repoRoot 'scripts/Development.Common.ps1')
. (Join-Path $PSScriptRoot '..\Development.N8n.ps1')

$script:RepoRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('auth-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $script:RepoRoot | Out-Null
$script:TestResponse = ''
$script:MockState = $null
$script:MockPolicy = $false
$script:MockInteractive = $true
function Read-Host { param($Prompt) return $script:TestResponse }
function Get-N8nLocalState { param([switch]$Offline) return $script:MockState }
function Get-InatividadePolicyEnabled { return $script:MockPolicy }
function Test-InteractiveHost { return $script:MockInteractive }

$fail = 0
function Check($name, $cond) {
    if ($cond) { Write-Host "PASS: $name" }
    else { Write-Host "FAIL: $name"; $script:fail++ }
}
$marker = Get-AutomationMarkerPath
try {
    Remove-Item $marker -Force -ErrorAction SilentlyContinue
    $env:SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION = $null

    Check 'sem autorizacao => false' (-not (Get-ActiveAutomationAuthorization))

    $env:SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION = '1'
    Check 'variavel SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION autoriza' (Get-ActiveAutomationAuthorization)
    $env:SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION = $null

    Set-Content -Path $marker -Value 'AUTORIZADO' -Encoding ascii
    Check 'marcador AUTORIZADO autoriza' (Get-ActiveAutomationAuthorization)
    Remove-Item $marker -Force -ErrorAction SilentlyContinue

    $script:TestResponse = 'S'; $script:MockInteractive = $true
    Check 'confirmacao S retorna true' (Request-ActiveAutomationAuthorization)
    Check 'confirmacao S cria marcador' (Test-Path $marker)
    Remove-Item $marker -Force -ErrorAction SilentlyContinue

    $script:TestResponse = 'N'
    Check 'recusa N retorna false' (-not (Request-ActiveAutomationAuthorization))
    Check 'recusa N nao cria marcador' (-not (Test-Path $marker))

    $script:TestResponse = ''
    Check 'resposta vazia retorna false' (-not (Request-ActiveAutomationAuthorization))
    Check 'resposta vazia nao cria marcador' (-not (Test-Path $marker))

    $script:TestResponse = 'sim'
    Check 'confirmacao sim (minusculo) retorna true' (Request-ActiveAutomationAuthorization)
    Remove-Item $marker -Force -ErrorAction SilentlyContinue

    # Nao interativo => bloqueio seguro (mesmo com S na resposta).
    $script:TestResponse = 'S'; $script:MockInteractive = $false
    Check 'nao interativo retorna false' (-not (Request-ActiveAutomationAuthorization))
    Check 'nao interativo nao cria marcador' (-not (Test-Path $marker))
    $script:MockInteractive = $true

    # Resolve sem automacao ativa => true sem marcador.
    $script:MockState = $null; $script:MockPolicy = $false; $script:TestResponse = 'N'
    Check 'resolve sem automacao ativa => true' (Resolve-ActiveAutomationAuthorization)
    Check 'resolve sem automacao ativa nao cria marcador' (-not (Test-Path $marker))

    # Resolve com automacao ativa + S => true + marcador.
    $script:MockState = [pscustomobject]@{ activeWorkflows = 1 }; $script:TestResponse = 'S'
    Check 'resolve com automacao ativa + S => true' (Resolve-ActiveAutomationAuthorization)
    Check 'resolve com automacao ativa + S cria marcador' (Test-Path $marker)
    Remove-Item $marker -Force -ErrorAction SilentlyContinue

    # Resolve com automacao ativa + N => false.
    $script:TestResponse = 'N'
    Check 'resolve com automacao ativa + N => false' (-not (Resolve-ActiveAutomationAuthorization))
    Check 'resolve com automacao ativa + N nao cria marcador' (-not (Test-Path $marker))

    # Resolve com politica habilitada (sem workflow) + S => true.
    $script:MockState = $null; $script:MockPolicy = $true; $script:TestResponse = 'S'
    Check 'resolve com politica habilitada + S => true' (Resolve-ActiveAutomationAuthorization)
    Remove-Item $marker -Force -ErrorAction SilentlyContinue

    # Resolve nao interativo com automacao ativa => false (bloqueio).
    $script:MockState = [pscustomobject]@{ activeWorkflows = 1 }; $script:MockInteractive = $false; $script:TestResponse = 'S'
    Check 'resolve nao interativo com automacao ativa => false' (-not (Resolve-ActiveAutomationAuthorization))
    $script:MockInteractive = $true
}
finally {
    Remove-Item $script:RepoRoot -Recurse -Force -ErrorAction SilentlyContinue
    $env:SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION = $null
}
if ($fail -gt 0) { Write-Host "FALHAS: $fail"; exit 1 }
Write-Host 'TODOS OS TESTES DE AUTORIZACAO PASSARAM.'
exit 0