#Requires -Version 5.1
[CmdletBinding()]
param([ValidateSet('Debug','Release')][string]$Configuration='Debug')
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$private = Join-Path $PSScriptRoot '../local/auth'
$null = New-Item -ItemType Directory -Force $private
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $private /inheritance:r /grant:r "${identity}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Falha ao proteger a pasta privada.' }
$utf8 = [Text.UTF8Encoding]::new($false)
$stateFile = Join-Path $private 'settings.json'
$project = Join-Path $repo 'src/backend/src/SupportAtos.Api/SupportAtos.Api.csproj'
if (-not (Test-Path $stateFile)) {
    $dll = Join-Path $repo "src/backend/src/SupportAtos.Api/bin/$Configuration/net10.0/SupportAtos.Api.dll"
    $generated = & dotnet $dll --generate-api-key --escopo automacao | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Gerador oficial de API Key falhou.' }
    $match = [regex]::Match($generated, 'Chave \(exibida apenas uma vez\): ([A-Za-z0-9_-]+)')
    if (-not $match.Success) { throw 'Formato inesperado do gerador de chave.' }
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] 32
    try { $rng.GetBytes($bytes); $portal = [Convert]::ToBase64String($bytes); $rng.GetBytes($bytes); $dbPassword = [Convert]::ToBase64String($bytes) }
    finally { $rng.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
    [IO.File]::WriteAllText((Join-Path $private 'db.password'), $dbPassword, $utf8)
    $settings = @{key=$match.Groups[1].Value; portal=$portal; credentialId=[guid]::NewGuid().ToString(); baseUrl='https://host.docker.internal:27177'}
    [IO.File]::WriteAllText($stateFile, ($settings | ConvertTo-Json), $utf8)
}
$settings = Get-Content $stateFile -Raw | ConvertFrom-Json
if ($settings.key -notmatch '^[A-Za-z0-9_-]{43}$' -or
    $settings.credentialId -notmatch '^[a-fA-F0-9-]{36}$') {
    throw 'Configuracao privada invalida; nenhum hash alterado.'
}
$sha = [Security.Cryptography.SHA256]::Create()
try { $hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($settings.key)) | ForEach-Object {$_.ToString('x2')}) }
finally { $sha.Dispose() }
[xml]$xml = Get-Content $project -Raw
$id = $xml.Project.PropertyGroup.UserSecretsId | Where-Object {$_} | Select-Object -First 1
$secretsFile = Join-Path $env:APPDATA "Microsoft/UserSecrets/$id/secrets.json"
$slot = 'ApiKeys:Automacao:PrimaryHash'
function Get-AutomacaoHash($configuration, [string]$name) {
    $flat = $configuration.PSObject.Properties["ApiKeys:Automacao:$name"]
    if ($flat) { return [string]$flat.Value }
    $apiKeys=$configuration.PSObject.Properties['ApiKeys']
    if ($apiKeys) {
        $automacao=$apiKeys.Value.PSObject.Properties['Automacao']
        if($automacao) {
            $property=$automacao.Value.PSObject.Properties[$name]
            if($property) {return [string]$property.Value}
        }
    }
    return ''
}
if (Test-Path $secretsFile) {
    $existing = Get-Content $secretsFile -Raw | ConvertFrom-Json
    $primary = Get-AutomacaoHash $existing 'PrimaryHash'
    $secondary = Get-AutomacaoHash $existing 'SecondaryHash'
    if($secondary -eq $hash -and $primary -ne $hash) {$slot='ApiKeys:Automacao:SecondaryHash'}
    elseif ($primary -and $primary -ne $hash) {
        $slot = 'ApiKeys:Automacao:SecondaryHash'
        if ($secondary -and $secondary -ne $hash) { throw 'Ambos os slots de automacao ocupados; nenhuma chave existente substituida.' }
    }
    $backup = Join-Path $private 'user-secrets.before.json'
    if (-not (Test-Path $backup)) { Copy-Item -LiteralPath $secretsFile -Destination $backup }
}
$currentHash=''
if(Test-Path $secretsFile) {$currentHash=Get-AutomacaoHash (Get-Content $secretsFile -Raw|ConvertFrom-Json) ($slot.Split(':')[-1])}
if($currentHash -ne $hash) {
    $result = & dotnet user-secrets set $slot $hash --project $project 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar hash nos User Secrets.' }
}
Write-Host "Chave exclusiva preservada na pasta privada; hash configurado em $slot. Nenhum segredo exibido."
