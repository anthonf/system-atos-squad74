# Leitura do banco oficial e backup protegido. Nunca executa migrations, seeds ou alteracoes de configuracao.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
. (Join-Path $repo 'scripts/Development.Common.ps1')
$previousPort = $env:SUPPORTATOS_DB_PORT
$containerArchive = $null
try {
    Initialize-SupportAtosDbPort
    $port = Get-SupportAtosDbPort
    $raw = & docker inspect supportatos-db
    if ($LASTEXITCODE -ne 0) { throw 'Container oficial nao encontrado.' }
    $metadata = @($raw | ConvertFrom-Json)[0]
    $bindings = @($metadata.NetworkSettings.Ports.'5432/tcp')
    $officialVolume = @($metadata.Mounts | Where-Object { $_.Name -eq 'backend_supportatos-db-data' -and $_.Destination -eq '/var/lib/postgresql/data' })
    if ($metadata.Config.Image -ne 'postgres:17' -or $metadata.State.Status -ne 'running' -or
        $metadata.Config.Labels.'com.docker.compose.project' -ne 'backend' -or
        $metadata.Config.Labels.'com.docker.compose.service' -ne 'supportatos-db' -or $officialVolume.Count -ne 1 -or
        $bindings.Count -ne 1 -or $bindings[0].HostIp -ne '127.0.0.1' -or [int]$bindings[0].HostPort -ne $port) {
        throw 'Identidade/volume/porta do container diverge do Docker oficial. Nenhum backup ou migration executado.'
    }
    $sql = @'
BEGIN READ ONLY;
SELECT json_build_object('banco', current_database(), 'usuario', current_user,
 'versao', current_setting('server_version'), 'versaoNumero', current_setting('server_version_num')::int,
 'chamados', (SELECT count(*) FROM chamado),
 'migrations', (SELECT json_agg("MigrationId" ORDER BY "MigrationId") FROM "__EFMigrationsHistory"));
COMMIT;
'@
    $inspection = $sql | & docker exec -i supportatos-db psql -X -q -At -U admin -d supportatos -v ON_ERROR_STOP=1 -f -
    if ($LASTEXITCODE -ne 0) { throw 'Falha na inspecao somente leitura do destino.' }
    $database = ($inspection -join '') | ConvertFrom-Json
    if ($database.banco -ne 'supportatos' -or $database.usuario -ne 'admin' -or
        $database.versaoNumero -lt 170000 -or $database.versaoNumero -ge 180000) { throw 'Banco/usuario/versao divergente.' }

    $backupId = 'rf09-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,8)
    $directory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) ('SupportAtos/backups/' + $backupId)
    [IO.Directory]::CreateDirectory($directory) | Out-Null
    # ACL exclusiva antes de copiar dados: usuario atual e SYSTEM; sem heranca de outros principals.
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $current = [Security.Principal.WindowsIdentity]::GetCurrent().User
    foreach ($sid in @($current, [Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
        $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl',
            'ContainerInherit, ObjectInherit', 'None', 'Allow')
        $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $directory -AclObject $acl
    $containerArchive = '/tmp/' + $backupId + '.dump'
    & docker exec supportatos-db pg_dump -U admin -d supportatos --format=custom --file=$containerArchive
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump falhou; nao aplicar migrations.' }
    $entries = @(& docker exec supportatos-db pg_restore --list $containerArchive)
    if ($LASTEXITCODE -ne 0 -or $entries.Count -lt 10) { throw 'Archive pg_restore invalido; nao aplicar migrations.' }
    $archive = Join-Path $directory 'supportatos.dump'
    & docker cp "supportatos-db:$containerArchive" $archive
    if ($LASTEXITCODE -ne 0 -or (Get-Item -LiteralPath $archive).Length -eq 0) { throw 'Copia do backup falhou.' }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    $receipt = [ordered]@{
        criadoEmUtc = [DateTime]::UtcNow.ToString('O'); hostLocal = '127.0.0.1'; porta = $port
        banco = $database.banco; usuario = $database.usuario; versao = $database.versao
        containerId = $metadata.Id; volume = 'backend_supportatos-db-data'; chamadosAntes = $database.chamados
        migrationsAplicadas = @($database.migrations); archive = 'supportatos.dump'; sha256 = $digest
        entradasArchive = $entries.Count; validacao = 'pg_dump concluido e pg_restore --list; restauracao ainda nao ensaiada'
        migrationsExecutadas = $false
    }
    [IO.File]::WriteAllText((Join-Path $directory 'manifest.json'), ($receipt | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))
    [pscustomobject]@{ Destino = "127.0.0.1:$port/supportatos"; Chamados = $database.chamados;
        Backup = $archive; SHA256 = $digest; EntradasArchive = $entries.Count; MigrationAplicada = $false }
} finally {
    if ($containerArchive -and $containerArchive -match '^/tmp/rf09-[0-9]{8}-[0-9]{6}-[a-f0-9]{8}\.dump$') {
        & docker exec supportatos-db rm -- $containerArchive
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Backup temporario permaneceu no container; conferir manifesto antes de limpeza manual.' }
    }
    $env:SUPPORTATOS_DB_PORT = $previousPort
}
