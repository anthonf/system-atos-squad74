#Requires -Version 5.1
<#
.SYNOPSIS
Prepara com seguranca o segredo compartilhado shared/bridge.key da homologacao RF09.

.DESCRIPTION
Gera um segredo aleatorio de 32 bytes (64 hex) quando ausente, sem nunca exibi-lo,
versiona-lo ou grava-lo em log. Reutiliza o arquivo existente (idempotente). Corrige o
caso em que um mount Docker anterior deixou bridge.key como diretorio. Restringe a ACL
ao usuario atual. Nao toca em banco, credenciais, workflows ou servicos.

.PARAMETER RunRoot
Pasta privada da execucao (a mesma usada por HomologacaoRunner e bridge-worker).

.EXAMPLE
./integrations/n8n/homologacao/prepare-bridge-key.ps1 -RunRoot "$env:LOCALAPPDATA/SupportAtos/rf09-hml/run-..."
#>
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$RunRoot)
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath($RunRoot)
$shared = Join-Path $root 'shared'
if (-not (Test-Path -LiteralPath $shared -PathType Container)) { New-Item -ItemType Directory -Path $shared -Force | Out-Null }
$keyPath = Join-Path $shared 'bridge.key'
# Remove diretorio remanescente de mount Docker invalido (bridge.key como pasta).
if (Test-Path -LiteralPath $keyPath -PathType Container) { Remove-Item -LiteralPath $keyPath -Recurse -Force }
if (Test-Path -LiteralPath $keyPath -PathType Leaf) {
    $existingHex = ([string](Get-Content -LiteralPath $keyPath -Raw)).Trim()
    if ($existingHex -match '^[0-9A-Fa-f]{64}$') { Write-Host 'bridge.key existente valido preservado (64 hex).'; return }
    Write-Host 'bridge.key existente invalido (tamanho/formato); sera substituido por segredo novo.'
    Remove-Item -LiteralPath $keyPath -Force
}
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$hex = [System.BitConverter]::ToString($bytes).Replace('-', '')
# Valida o segredo gerado antes de gravar (32 bytes => 64 hex).
if ($hex -notmatch '^[0-9A-Fa-f]{64}$') { throw 'Falha ao gerar segredo valido de 32 bytes.' }
# Grava sem newline e sem eco; conteudo nunca vai para stdout/arquivo de log.
[System.IO.File]::WriteAllText($keyPath, $hex, (New-Object System.Text.UTF8Encoding($false)))
# ACL: remove heranca e concede acesso somente ao usuario atual; confere o retorno do icacls.
& icacls $keyPath /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Falha ao restringir a ACL de bridge.key (icacls retornou $LASTEXITCODE). Segredo nao exibido; revise as permissoes." }
Write-Host "bridge.key gerado com seguranca em $shared (valor nao exibido)."