#Requires -Version 5.1
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'

# Exporta apenas o certificado publico usado pelo HTTPS local do .NET 10.
$certificate = Get-ChildItem Cert:\CurrentUser\My |
    Where-Object {
        $_.Subject -eq 'CN=localhost' -and $_.HasPrivateKey -and
        $_.NotAfter -gt (Get-Date) -and
        @($_.DnsNameList.Unicode) -contains 'host.docker.internal'
    } | Sort-Object NotAfter -Descending | Select-Object -First 1
if (-not $certificate) {
    throw 'Certificado .NET com SAN host.docker.internal ausente. Prepare o HTTPS local conforme o README principal antes de continuar.'
}

$localDirectory = Join-Path $PSScriptRoot 'local'
$null = New-Item -ItemType Directory -Force -Path $localDirectory
$pem = "-----BEGIN CERTIFICATE-----`n" +
    [Convert]::ToBase64String($certificate.RawData, [Base64FormattingOptions]::InsertLineBreaks) +
    "`n-----END CERTIFICATE-----`n"
[IO.File]::WriteAllText((Join-Path $localDirectory 'api-ca.pem'), $pem, [Text.UTF8Encoding]::new($false))

$environmentFile = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path -LiteralPath $environmentFile)) {
    $existingVolumes=@(& docker volume ls --filter 'name=^supportatos-n8n_n8n_data$' --format '{{.Name}}')
    if($LASTEXITCODE -ne 0) {throw 'Falha ao conferir volume n8n; nenhuma chave gerada.'}
    if($existingVolumes.Count -gt 0) {throw 'Volume n8n existente sem .env.local; restaure a chave de criptografia do backup. Nenhum segredo foi substituido.'}
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $key = [Convert]::ToBase64String($bytes)
    $content = "N8N_ENCRYPTION_KEY=$key`nSUPPORTATOS_API_BASE_URL=https://host.docker.internal:7099`n"
    [IO.File]::WriteAllText($environmentFile, $content, [Text.UTF8Encoding]::new($false))
    [Array]::Clear($bytes, 0, $bytes.Length)
    Write-Host '.env.local criado com chave aleatoria; guarde backup privado deste arquivo.'
} else {
    Write-Host '.env.local existente preservado; a chave de criptografia nao foi substituida.'
}
Write-Host 'Certificado publico exportado para local/api-ca.pem. Nenhum servico iniciado.'
