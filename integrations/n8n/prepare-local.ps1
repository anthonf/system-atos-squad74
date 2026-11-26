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

# Confere se o certificado exportado para o n8n corresponde ao utilizado pela API.
# 1) deve ser exatamente o certificado .NET selecionado (mesmo que a API serve via Kestrel);
# 2) se o par do frontend existir, deve ser o mesmo dev-cert (mesma cadeia confiavel).
function Get-PemThumbprint([string]$Path) {
    $body = (Get-Content -LiteralPath $Path -Raw) -replace '-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s', ''
    $cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new([Convert]::FromBase64String($body))
    try { return $cert.Thumbprint } finally { $cert.Dispose() }
}
$exportedThumb = Get-PemThumbprint (Join-Path $localDirectory 'api-ca.pem')
if ($exportedThumb -ne $certificate.Thumbprint) {
    throw 'api-ca.pem nao corresponde ao certificado .NET selecionado para a API; o n8n nao confiaria na API.'
}
$frontendPem = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.aspnet/https/supportatos-frontend.pem'
if (Test-Path -LiteralPath $frontendPem) {
    $frontendThumb = Get-PemThumbprint $frontendPem
    if ($frontendThumb -ne $certificate.Thumbprint) {
        throw 'O par do frontend (supportatos-frontend.pem) diverge do certificado exportado; API e n8n confiariam em cadeias diferentes.'
    }
}
Write-Host "Certificado exportado confere com o da API (thumbprint $exportedThumb)." -ForegroundColor Green

$environmentFile = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path -LiteralPath $environmentFile)) {
    $existingVolumes=@(& docker volume ls --filter 'name=^supportatos-n8n_n8n_data$' --format '{{.Name}}')
    if($LASTEXITCODE -ne 0) {throw 'Falha ao conferir volume n8n; nenhuma chave gerada.'}
    if($existingVolumes.Count -gt 0) {
        # Volume persistente existe: NAO gerar nova chave (perderia o acesso as credenciais).
        # Recupera a N8N_ENCRYPTION_KEY do container existente e valida contra a configuracao
        # persistida no volume (somente leitura), sem expor o segredo.
        $containerRaw=& docker inspect supportatos-n8n-n8n-1 2>$null
        if($LASTEXITCODE -ne 0) {throw 'Volume n8n existente, mas o container supportatos-n8n-n8n-1 foi removido. Restaure a N8N_ENCRYPTION_KEY do backup para criar o .env.local. Nenhum segredo foi substituido.'}
        $container=($containerRaw -join "`n"|ConvertFrom-Json)[0]
        $envKey=[string]((($container.Config.Env|Where-Object {$_ -like 'N8N_ENCRYPTION_KEY=*'}|Select-Object -First 1)) -replace '^N8N_ENCRYPTION_KEY=','')
        if([string]::IsNullOrWhiteSpace($envKey)) {throw 'N8N_ENCRYPTION_KEY ausente no container existente. Restaure a chave do backup para criar o .env.local. Nenhum segredo foi substituido.'}
        # Le a configuracao persistida do volume (sem rede, sem iniciar o agendador) para validar.
        $cfgRaw=& docker run --rm --network none --read-only --user node --mount "type=volume,source=supportatos-n8n_n8n_data,target=/home/node/.n8n,readonly" --entrypoint cat docker.n8n.io/n8nio/n8n:2.48.8 /home/node/.n8n/config 2>$null
        if($LASTEXITCODE -ne 0) {throw 'Nao foi possivel ler a configuracao persistida do volume para validar a chave recuperada. Restaure o backup. Nenhum segredo foi substituido.'}
        $persistedKey=[string]((($cfgRaw -join "`n")|ConvertFrom-Json).encryptionKey)
        if([string]::IsNullOrWhiteSpace($persistedKey) -or $persistedKey -ne $envKey) {throw 'A chave recuperada do container nao corresponde a configuracao persistida do volume. Restaure o backup. Nenhum segredo foi substituido.'}
        $content="N8N_ENCRYPTION_KEY=$envKey`nSUPPORTATOS_API_BASE_URL=https://host.docker.internal:7099`n"
        [IO.File]::WriteAllText($environmentFile,$content,[Text.UTF8Encoding]::new($false))
        Write-Host '.env.local restaurado a partir do container existente (chave validada contra o volume). Guarde backup privado deste arquivo.'
    } else {
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $key = [Convert]::ToBase64String($bytes)
        $content = "N8N_ENCRYPTION_KEY=$key`nSUPPORTATOS_API_BASE_URL=https://host.docker.internal:7099`n"
        [IO.File]::WriteAllText($environmentFile, $content, [Text.UTF8Encoding]::new($false))
        [Array]::Clear($bytes, 0, $bytes.Length)
        Write-Host '.env.local criado com chave aleatoria; guarde backup privado deste arquivo.'
    }
} else {
    Write-Host '.env.local existente preservado; a chave de criptografia nao foi substituida.'
}
Write-Host 'Certificado publico exportado para local/api-ca.pem. Nenhum servico iniciado.'
