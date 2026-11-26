#Requires -Version 5.1
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$project=Join-Path $repo 'src/backend/src/SupportAtos.Api/SupportAtos.Api.csproj'
$settings=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../local/auth/settings.json') -Raw | ConvertFrom-Json
if($settings.key -notmatch '^[A-Za-z0-9_-]{43}$') {throw 'Chave local de automacao invalida; RF03 nao configurado.'}
[xml]$xml=Get-Content -LiteralPath $project -Raw
$id=$xml.Project.PropertyGroup.UserSecretsId | Where-Object {$_} | Select-Object -First 1
$secrets=Join-Path $env:APPDATA "Microsoft/UserSecrets/$id/secrets.json"
$existing=if(Test-Path -LiteralPath $secrets) {Get-Content -LiteralPath $secrets -Raw | ConvertFrom-Json} else {$null}
function Get-Rf03Setting([string]$Name) {
    if(-not $existing) {return ''}
    $flat=$existing.PSObject.Properties["DistribuicaoWebhook:$Name"]
    if($flat) {return [string]$flat.Value}
    $section=$existing.PSObject.Properties['DistribuicaoWebhook']
    if($section) {$nested=$section.Value.PSObject.Properties[$Name];if($nested){return [string]$nested.Value}}
    return ''
}
$key=Get-Rf03Setting 'ApiKey'
if($key -and $key -cne $settings.key) {throw 'RF03 usa outra chave de webhook; configuracao existente preservada. Revise a credencial Header Auth do gatilho.'}
$values=@{}
if(-not $key) {$values['DistribuicaoWebhook:ApiKey']=$settings.key}
if(-not (Get-Rf03Setting 'Url')) {$values['DistribuicaoWebhook:Url']='http://127.0.0.1:5678/webhook/supportatos-rf03'}
if($values.Count -gt 0) {
    # Entrada JSON via stdin: nenhum segredo nos argumentos, saida ou arquivo temporario.
    $previous=$OutputEncoding
    try {
        $OutputEncoding=[Text.UTF8Encoding]::new($false)
        $values | ConvertTo-Json -Compress | & dotnet user-secrets set --project $project *> $null
        if($LASTEXITCODE -ne 0) {throw 'Falha ao persistir configuracao local RF03; segredo omitido.'}
    } finally {$OutputEncoding=$previous}
}
Write-Host 'RF03: destino n8n e chave local configurados; webhook do Portal preservado. Publicar workflow para habilitar o gatilho.'
