# Shared orchestration for setup/start. Uses the existing preparation/import scripts.
function Get-N8nComposeArguments {
    return @('compose','--project-name','supportatos-n8n','--env-file',(Join-Path $script:RepoRoot 'integrations/n8n/.env.local'),'-f',(Join-Path $script:RepoRoot 'integrations/n8n/compose.local.yaml'))
}

function Get-N8nContainer {
    param([string]$Service='n8n')
    $ids=@(& docker ps -aq --filter 'label=com.docker.compose.project=supportatos-n8n' --filter "label=com.docker.compose.service=$Service")
    if($LASTEXITCODE -ne 0) {throw 'Falha ao consultar containers n8n.'}
    if($ids.Count -gt 1) {throw "Mais de um container para $Service; revise recursos sem excluir dados."}
    if($ids.Count -eq 0) {return $null}
    $raw=& docker inspect $ids[0]
    if($LASTEXITCODE -ne 0) {throw 'Falha ao inspecionar container n8n.'}
    $container=@(($raw -join "`n")|ConvertFrom-Json)[0]
    $expectedImage=if($Service -eq 'mailpit') {'axllent/mailpit:v1.27.4'} else {'docker.n8n.io/n8nio/n8n:2.48.8'}
    if($container.Config.Image -ne $expectedImage) {throw "Imagem de $Service diverge do Compose local; nenhum container sera substituido."}
    if($Service -in @('n8n','mailpit')) {
        $volume=if($Service -eq 'n8n') {'supportatos-n8n_n8n_data'} else {'supportatos-n8n_mailpit_data'}
        if(@($container.Mounts|Where-Object {$_.Type -eq 'volume' -and $_.Name -eq $volume}).Count -ne 1) {throw "Volume inesperado em $Service; recursos preservados."}
    }
    $port=if($Service -eq 'n8n') {'5678/tcp'} elseif($Service -eq 'mailpit-web') {'8025/tcp'} else {$null}
    if($port) {
        $binding=@($container.HostConfig.PortBindings.PSObject.Properties[$port].Value)
        if($binding.Count -ne 1 -or $binding[0].HostIp -ne '127.0.0.1' -or $binding[0].HostPort -ne $port.Split('/')[0]) {throw "Publicacao de $Service diverge do loopback local."}
    }
    return $container
}

function Get-N8nDesiredServices {
    # Configuracao Docker desejada (Compose local) com variaveis ja resolvidas por
    # `docker compose config`. Somente leitura; nao cria nem altera containers.
    $compose=Get-N8nComposeArguments
    $json=& docker @compose config --format json 2>$null
    if($LASTEXITCODE -ne 0) {throw 'Falha ao resolver a configuracao desejada do Compose n8n; nenhum container alterado.'}
    return (($json -join "`n")|ConvertFrom-Json).services
}

function Get-N8nServiceEnvDivergence {
    # Compara as variaveis de ambiente DESEJADAS (Compose) com as do container existente.
    # Retorna a lista de chaves ausentes/divergentes (vazia = sem divergencia). Ignora
    # chaves extras do container; so verifica as que o Compose define.
    param($Container, $Desired)
    $actual=@{}
    foreach($entry in @($Container.Config.Env|Where-Object {$_})) {$p=$entry.Split('=',2); if($p.Count -eq 2){$actual[$p[0]]=$p[1]}}
    $div=[System.Collections.Generic.List[string]]::new()
    if($null -eq $Desired) {return $div}
    $envProp=$Desired.PSObject.Properties['environment']
    if($null -eq $envProp -or $null -eq $envProp.Value) {return $div}
    foreach($prop in $envProp.Value.PSObject.Properties) {
        $name=$prop.Name
        $val=if($null -eq $prop.Value){''}else{[string]$prop.Value}
        if(-not $actual.ContainsKey($name)) {$div.Add("$name (ausente)")}
        elseif($actual[$name] -ne $val) {$div.Add($name)}
    }
    return $div
}

function Get-N8nConfigDivergences {
    # Detecta divergencias relevantes entre a configuracao desejada e os containers existentes.
    # Somente leitura (inspect + compose config). Containers ausentes nao sao divergencia
    # (serao criados). Nao inclui a chave de criptografia: divergencia dela e tratada por
    # Get-N8nLocalState (aborta antes de qualquer recriacao, para nao perder credenciais).
    $desired=Get-N8nDesiredServices
    $result=@()
    foreach($service in @('n8n','mailpit','mailpit-web')) {
        $container=Get-N8nContainer $service
        if(-not $container) {continue}
        $keys=@(Get-N8nServiceEnvDivergence -Container $container -Desired $desired.$service)
        if($keys.Count -gt 0) {$result+=[pscustomobject]@{Service=$service;Keys=@($keys)}}
    }
    return $result
}

function Get-AutomationMarkerPath {
    return (Join-Path $script:RepoRoot '.supportatos-automation-active.local')
}

function Get-ActiveAutomationAuthorization {
    # Autorizacao explicita e persistente para iniciar/reiniciar a aplicacao com workflows
    # publicados e politica de inatividade habilitada. Padrao seguro: sem autorizacao, as
    # protecoes de pre-homologacao continuam ativas. Fontes aceitas (qualquer uma):
    #   - arquivo marcador gitignored contendo a palavra "AUTORIZADO";
    #   - variavel de ambiente SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION em 1/true/sim/yes.
    $marker = Get-AutomationMarkerPath
    if (Test-Path -LiteralPath $marker -PathType Leaf) {
        $token = [string](Get-Content -LiteralPath $marker -Raw -ErrorAction SilentlyContinue)
        if ($token -match '(?i)AUTORIZAD') { return $true }
    }
    $flag = [string]$env:SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION
    if ($flag -and (@('1','true','sim','yes') -contains $flag.Trim().ToLowerInvariant())) { return $true }
    return $false
}

function Get-InatividadePolicyEnabled {
    # Retorna $true se InatividadeCliente:Habilitada != false em alguma fonte
    # (appsettings, appsettings.Development, User Secrets ou override de ambiente).
    $paths=@((Join-Path $script:RepoRoot 'src/backend/src/SupportAtos.Api/appsettings.json'),
        (Join-Path $script:RepoRoot 'src/backend/src/SupportAtos.Api/appsettings.Development.json'),(Get-ApiSecretsPath))
    foreach($path in $paths) {
        if(-not (Test-Path -LiteralPath $path)) {continue}
        try {$json=Get-Content -LiteralPath $path -Raw|ConvertFrom-Json} catch {throw 'JSON de configuracao invalido; conteudo omitido.'}
        $flat=$json.PSObject.Properties['InatividadeCliente:Habilitada']
        $section=$json.PSObject.Properties['InatividadeCliente']
        $nested=$null
        if($section) {$nested=$section.Value.PSObject.Properties['Habilitada']}
        foreach($property in @($flat,$nested)) {
            if($null -ne $property -and [string]$property.Value -ine 'false') {return $true}
        }
    }
    foreach($scope in @('Process','User','Machine')) {
        foreach($entry in [Environment]::GetEnvironmentVariables($scope).GetEnumerator()) {
            if([string]$entry.Key -imatch '^(ASPNETCORE_|DOTNET_)?InatividadeCliente(__|:)Habilitada$' -and [string]$entry.Value -ine 'false') {return $true}
        }
    }
    return $false
}

function Assert-InatividadeDevelopmentDisabled {
    param([switch]$Strict)
    # -Strict impoe Habilitada=false (uso interno). Sem -Strict, respeita a autorizacao
    # persistente: com autorizacao, a politica pode estar habilitada.
    $authorized = (-not $Strict) -and (Get-ActiveAutomationAuthorization)
    if($authorized) {
        Write-Host 'AVISO: automacao ativa autorizada (marcador local ou SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION). Workflows publicados e politica de inatividade habilitada sao permitidos na inicializacao cotidiana.' -ForegroundColor Yellow
        return
    }
    if(Get-InatividadePolicyEnabled) {throw 'InatividadeCliente.Habilitada deve permanecer false ate a homologacao; nenhum valor foi substituido.'}
}

function Test-InteractiveHost {
    # Host interativo real (terminal do usuario), nao redirecionado. Sobrescrevivo em testes.
    return ([Environment]::UserInteractive -and -not [Console]::IsInputRedirected)
}

function Request-ActiveAutomationAuthorization {
    # Solicita confirmacao interativa (S/N, sem distincao de maiusculas) para autorizar
    # automacoes ativas. Em caso de "S", cria o marcador local e retorna $true. Qualquer
    # outra resposta (inclusive vazia) retorna $false. Nao interativo => bloqueio seguro.
    Write-Host ''
    Write-Host 'ATENCAO: Foram encontradas automacoes ativas (workflows publicados ou politica de inatividade habilitada).' -ForegroundColor Yellow
    Write-Host 'Autorizar permite a execucao das automacoes existentes neste ambiente local.' -ForegroundColor Yellow
    if(-not (Test-InteractiveHost)) {
        Write-Host 'Execucao nao interativa: autorizacao nao solicitada. Bloqueio seguro mantido.' -ForegroundColor Yellow
        return $false
    }
    $resp=Read-Host 'Deseja autorizar a execucao das automacoes existentes neste ambiente local? (S/N)'
    if($resp -match '^(S|SIM)$') {
        $marker=Get-AutomationMarkerPath
        [IO.File]::WriteAllText($marker, "AUTORIZADO`n", [Text.UTF8Encoding]::new($false))
        Write-Host 'Autorizacao local registrada. Continuando...' -ForegroundColor Green
        return $true
    }
    Write-Host 'Autorizacao nao concedida; nenhuma automacao sera executada.' -ForegroundColor Yellow
    return $false
}

function Resolve-ActiveAutomationAuthorization {
    # Retorna $true se ja autorizado OU se nao ha automacao ativa. Havendo automacao ativa
    # sem autorizacao, solicita confirmacao interativa (cria o marcador). Reutiliza a logica
    # de autorizacao existente, sem duplicar marcador/variavel.
    param($State)
    if(Get-ActiveAutomationAuthorization) {return $true}
    if($null -eq $State) {try {$State=Get-N8nLocalState -Offline} catch {$State=$null}}
    $policyEnabled=$false
    try {$policyEnabled=Get-InatividadePolicyEnabled} catch {$policyEnabled=$false}
    $hasActive=(($State -and $State.activeWorkflows -gt 0) -or $policyEnabled)
    if(-not $hasActive) {return $true}
    return (Request-ActiveAutomationAuthorization)
}

function Get-N8nLocalState {
    param([switch]$Offline)
    $stateScript=Join-Path $script:RepoRoot 'integrations/n8n/local-state.mjs'
    $container=Get-N8nContainer
    if($container -and $container.State.Running) {
        $raw=Get-Content -LiteralPath $stateScript -Raw | & docker exec -i --user node $container.Id node -
    } elseif($Offline) {
        $volumes=@(& docker volume ls --filter 'name=^supportatos-n8n_n8n_data$' --format '{{.Name}}')
        if($LASTEXITCODE -ne 0) {throw 'Falha ao consultar volume n8n.'}
        if($volumes.Count -eq 0) {return $null}
        # Node apenas le o SQLite. Montagem gravavel permite arquivos auxiliares WAL/SHM,
        # sem abrir o banco para escrita ou iniciar o servidor/agendador n8n.
        $raw=Get-Content -LiteralPath $stateScript -Raw | & docker run --rm -i --network none --read-only --user node `
            --mount 'type=volume,source=supportatos-n8n_n8n_data,target=/home/node/.n8n' `
            --entrypoint node docker.n8n.io/n8nio/n8n:2.48.8 -
    } else {return $null}
    if($LASTEXITCODE -ne 0) {throw 'Falha ao ler metadados n8n; nenhum agendador foi iniciado.'}
    $state=($raw -join "`n")|ConvertFrom-Json
    if($state.encryptionKeyHash) {
        $compose=Get-N8nComposeArguments
        $config=& docker @compose config --format json 2>$null
        if($LASTEXITCODE -ne 0) {throw 'Falha ao resolver configuracao n8n; segredos omitidos.'}
        try {$key=(($config -join "`n")|ConvertFrom-Json).services.n8n.environment.N8N_ENCRYPTION_KEY} catch {throw 'Configuracao n8n invalida; conteudo omitido.'}
        $sha=[Security.Cryptography.SHA256]::Create()
        try {$hash=-join($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($key))|ForEach-Object {$_.ToString('x2')})} finally {$sha.Dispose()}
        if($hash -ne $state.encryptionKeyHash) {throw 'Chave de criptografia diverge do volume existente; restaure .env.local. Nenhum segredo sera substituido.'}
    }
    return $state
}

function Assert-N8nPreparedFiles {
    foreach($relative in @('integrations/n8n/.env.local','integrations/n8n/local/api-ca.pem')) {
        if(-not (Test-Path -LiteralPath (Join-Path $script:RepoRoot $relative) -PathType Leaf)) {throw 'Preparo n8n incompleto. Execute .\setup.ps1 -N8nOnly.'}
    }
    $compose=Get-N8nComposeArguments
    & docker @compose config --quiet 2>$null
    if($LASTEXITCODE -ne 0) {throw 'Compose n8n invalido ou chave ausente; configuracao e segredos preservados.'}
    try {
        $pem=[IO.File]::ReadAllText((Join-Path $script:RepoRoot 'integrations/n8n/local/api-ca.pem'))
        $bytes=[Convert]::FromBase64String(($pem -replace '-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s',''))
        $certificate=[Security.Cryptography.X509Certificates.X509Certificate2]::new($bytes)
        try {
            $san=($certificate.Extensions|Where-Object {$_.Oid.Value -eq '2.5.29.17'}|ForEach-Object {$_.Format($false)}) -join ' '
            if($certificate.NotAfter -le (Get-Date) -or $certificate.NotBefore -gt (Get-Date) -or $san -notmatch 'host[.]docker[.]internal') {throw 'Certificado local invalido.'}
        } finally {$certificate.Dispose()}
    } catch {throw 'CA HTTPS local ausente/invalida/expirada. Execute .\setup.ps1 -N8nOnly; nao desative TLS.'}
}

function Show-N8nAddresses {
    Write-Host 'n8n: http://localhost:5678 | Mailpit: http://localhost:8025 | SMTP interno: mailpit:1025'
}

function Show-N8nDevelopmentDiagnostics {
    # Diagnostico estritamente somente leitura: nao inicia servicos nem altera dados.
    # Reporta individualmente cada pendencia, sem exibir credenciais/chaves/tokens.
    $ready=$true
    try {
        Assert-InatividadeDevelopmentDisabled
        Assert-N8nPreparedFiles
    } catch {
        Write-Host ("PENDENTE n8n: "+$_.Exception.Message) -ForegroundColor Yellow
        return $false
    }
    foreach($service in @('n8n','mailpit','mailpit-web')) {
        try {$container=Get-N8nContainer $service}
        catch {Write-Host ("PENDENTE: container $service indisponivel: "+$_.Exception.Message) -ForegroundColor Yellow; $ready=$false; continue}
        if(-not $container -or -not $container.State.Running -or $container.State.Health.Status -ne 'healthy') {
            Write-Host "PENDENTE: container $service indisponivel ou nao saudavel." -ForegroundColor Yellow
            $ready=$false
        } else {Write-Host "$service saudavel: OK."}
    }
    try {
        foreach($d in (Get-N8nConfigDivergences)) {
            Write-Host "PENDENTE: configuracao Docker desatualizada em $($d.Service) ($($d.Keys -join ', ')); execute .\setup.ps1 para recriar apenas o servico afetado (volumes, mensagens, credenciais e chaves preservados)." -ForegroundColor Yellow
            $ready=$false
        }
    } catch {Write-Host ("PENDENTE: divergencia de configuracao Docker: "+$_.Exception.Message) -ForegroundColor Yellow; $ready=$false}
    $state=$null
    try {$state=Get-N8nLocalState}
    catch {Write-Host ("PENDENTE: chave de criptografia ausente ou incompativel: "+$_.Exception.Message) -ForegroundColor Yellow; $ready=$false}
    if(-not $state) {
        if($ready) {Write-Host 'PENDENTE: estado do n8n indisponivel (volume/container ausente).' -ForegroundColor Yellow}
        return $false
    }
    if($state.activeWorkflows -gt 0 -and -not (Get-ActiveAutomationAuthorization)) {
        Write-Host 'PENDENTE: automacao ativa/publicada sem autorizacao (crie o marcador .supportatos-automation-active.local ou defina SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION).' -ForegroundColor Yellow
        $ready=$false
    }
    if(-not $state.ownerReady) {Write-Host 'PENDENTE: conta proprietaria ausente (crie em http://localhost:5678 e repita .\setup.ps1 -N8nOnly).' -ForegroundColor Yellow; $ready=$false}
    if(-not $state.apiCredential) {Write-Host 'PENDENTE: credencial da API (automacao, httpHeaderAuth) ausente ou invalida.' -ForegroundColor Yellow; $ready=$false}
    if(-not $state.smtpCredential) {Write-Host 'PENDENTE: credencial SMTP (Mailpit) ausente ou invalida.' -ForegroundColor Yellow; $ready=$false}
    if(-not $state.slaExists) {Write-Host 'PENDENTE: workflow de SLA ausente.' -ForegroundColor Yellow; $ready=$false}
    elseif(-not $state.slaReady) {Write-Host 'PENDENTE: workflow de SLA invalido (estrutura ou referencias de credenciais).' -ForegroundColor Yellow; $ready=$false}
    if(-not $state.inatividadeExists) {Write-Host 'PENDENTE: workflow de inatividade ausente.' -ForegroundColor Yellow; $ready=$false}
    elseif(-not $state.inatividadeReady) {Write-Host 'PENDENTE: workflow de inatividade invalido (estrutura ou referencia de credencial).' -ForegroundColor Yellow; $ready=$false}
    if(-not $state.distribuicaoReady) {Write-Host 'PENDENTE: workflow RF03 ausente ou credencial invalida.' -ForegroundColor Yellow; $ready=$false}
    Show-N8nAddresses
    return $ready
}

function Start-N8nDevelopmentInfrastructure {
    param([switch]$Preparing)
    Assert-N8nPreparedFiles
    $state=Get-N8nLocalState -Offline
    # Autorizacao de automacoes ativas: reconhece marcador/variavel; se houver automacao ativa
    # sem autorizacao, solicita confirmacao interativa (cria o marcador). Sem autorizacao em
    # modo nao interativo, mantem o bloqueio seguro. A protecao e independente do preparo.
    if(-not (Resolve-ActiveAutomationAuthorization -State $state)) {
        throw 'Autorizacao de automacoes recusada. Nenhuma automacao sera executada. Para habilitar depois, responda S ao prompt, crie o marcador .supportatos-automation-active.local ou use SUPPORTATOS_ALLOW_ACTIVE_AUTOMATION.'
    }
    Assert-InatividadeDevelopmentDisabled
    if(-not $Preparing -and (-not $state -or -not $state.ownerReady -or -not $state.apiCredential -or -not $state.smtpCredential -or -not $state.slaReady -or -not $state.inatividadeReady -or -not $state.distribuicaoReady)) {
        throw 'Preparo n8n incompleto. Execute .\setup.ps1 -N8nOnly; o start nao cria chaves nem importa workflows.'
    }
    $compose=Get-N8nComposeArguments
    # Detecta divergencias entre a configuracao desejada e os containers existentes.
    # Volumes, mensagens, workflows, credenciais e chaves sao preservados (recriacao de
    # container mantem o volume nomeado). Evita recriacoes desnecessarias.
    $divergences=@(Get-N8nConfigDivergences)
    $recreate=@()
    if($divergences.Count -gt 0) {
        $names=($divergences|ForEach-Object {$_.Service}) -join ', '
        if($Preparing) {
            $detail=($divergences|ForEach-Object {"$($_.Service): $($_.Keys -join ', ')"}) -join '; '
            Write-Host "Divergencia de configuracao Docker detectada -> $detail" -ForegroundColor Yellow
            if([Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
                $resp=Read-Host "Recriar apenas os servicos afetados ($names)? Volumes, mensagens, workflows, credenciais e chaves serao preservados. (S/N)"
                if($resp -match '^(S|s|sim|SIM)') {$recreate=@($divergences|ForEach-Object {$_.Service})}
                else {Write-Host 'Recriacao nao confirmada; containers antigos mantidos (podem operar com configuracao desatualizada).' -ForegroundColor Yellow}
            } else {
                Write-Host 'AVISO: divergencia detectada, mas o setup nao esta interativo; execute .\setup.ps1 em terminal interativo para recriar os servicos afetados.' -ForegroundColor Yellow
            }
        } else {
            throw "Configuracao Docker desatualizada em: $names. Execute .\setup.ps1 para recriar apenas os servicos afetados (volumes/mensagens/credenciais/chaves preservados). O start nao recria containers."
        }
    }
    # Reutiliza containers sem divergencia; recria somente os afetados quando confirmado.
    if($recreate.Count -gt 0) {
        Invoke-Checked -Command docker -Arguments ($compose+@('up','-d','--force-recreate','--no-deps','--wait','--wait-timeout','120')+$recreate) -Failure 'Falha ao recriar servicos afetados; volumes e dados preservados.' | Out-Host
        Write-Host "Servicos recriados com a configuracao atual: $($recreate -join ', '). Volumes, mensagens, workflows, credenciais e chaves preservados." -ForegroundColor Green
    } else {
        Invoke-Checked -Command docker -Arguments ($compose+@('up','-d','--no-recreate','--wait','--wait-timeout','120')) -Failure 'Infraestrutura n8n nao ficou saudavel; dados e volumes preservados.' | Out-Host
    }
    foreach($url in @('http://127.0.0.1:5678/healthz/readiness','http://127.0.0.1:8025/livez')) {
        $response=Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
        if($response.StatusCode -ne 200) {throw 'Interface local indisponivel apos a inicializacao.'}
    }
    Show-N8nAddresses
}

function Set-N8nAutomationCredential {
    param([string]$SettingsPath)
    $container=Get-N8nContainer
    $scriptPath='/tmp/supportatos-credential-'+[guid]::NewGuid().ToString('N')+'.mjs'
    try {
        Invoke-Checked -Command docker -Arguments @('cp',(Join-Path $script:RepoRoot 'integrations/n8n/scripts/auth/n8n-credential.mjs'),"$($container.Id):$scriptPath") -Failure 'Falha ao copiar configurador de credencial.' | Out-Host
        Get-Content -LiteralPath $SettingsPath -Raw -Encoding UTF8 | & docker exec -i --user node $container.Id node $scriptPath configure | Out-Host
        if($LASTEXITCODE -ne 0) {throw 'Credencial existente diverge da chave local; nenhum segredo foi exibido.'}
    } finally {& docker exec --user root $container.Id rm -f $scriptPath}
}

function Recover-N8nSettings {
    # Recupera local/auth/settings.json a partir da credencial de automacao persistida,
    # decifrando-a com a chave de criptografia do volume (N8N_ENCRYPTION_KEY). Nao expoe
    # o segredo. Retorna $true em sucesso; $false caso nao seja possivel comprovar a chave.
    param([Parameter(Mandatory=$true)][string]$CredentialId)
    $container=Get-N8nContainer
    if(-not $container) {return $false}
    $tmp='/tmp/supportatos-recover-'+[guid]::NewGuid().ToString('N')+'.json'
    try {
        & docker exec --user node $container.Id n8n export:credentials --id=$CredentialId --decrypted --output=$tmp | Out-Null
        if($LASTEXITCODE -ne 0) {return $false}
        $raw=& docker exec --user node $container.Id cat $tmp
        if($LASTEXITCODE -ne 0) {return $false}
        $cred=($raw -join "`n"|ConvertFrom-Json)
        $key=[string]$cred[0].data.value
        if($key -notmatch '^[A-Za-z0-9_-]{43}$') {return $false}
        $settingsPath=Join-Path $script:RepoRoot 'integrations/n8n/local/auth/settings.json'
        $dir=Split-Path $settingsPath -Parent
        if(-not (Test-Path -LiteralPath $dir)) {New-Item -ItemType Directory -Force -Path $dir | Out-Null}
        $settings=@{key=$key; portal=''; credentialId=$CredentialId; baseUrl='https://host.docker.internal:7099'}
        [IO.File]::WriteAllText($settingsPath, ($settings|ConvertTo-Json), [Text.UTF8Encoding]::new($false))
        Write-Host 'settings.json recuperado a partir da credencial persistida (chave decifrada com a chave do volume). Guarde backup privado.' -ForegroundColor Green
        return $true
    } finally {& docker exec --user root $container.Id rm -f $tmp 2>$null}
}

function Initialize-N8nDevelopment {
    & dotnet dev-certs https --check --trust *> $null
    if($LASTEXITCODE -ne 0) {
        Write-Host 'O Windows pode solicitar confianca no certificado HTTPS local.'
        Invoke-Checked -Command dotnet -Arguments @('dev-certs','https','--trust') -Failure 'Certificado local nao preparado; nao desative TLS.' | Out-Host
    }
    & (Join-Path $script:RepoRoot 'integrations/n8n/prepare-local.ps1') | Out-Host
    Start-N8nDevelopmentInfrastructure -Preparing
    $state=Get-N8nLocalState
    if(-not $state.ownerReady) {
        Write-Host 'ACAO MANUAL: abra http://localhost:5678, crie a conta proprietaria e execute .\setup.ps1 -N8nOnly novamente. Nenhuma senha sera coletada pelo script.' -ForegroundColor Yellow
        return $false
    }
    $settingsPath=Join-Path $script:RepoRoot 'integrations/n8n/local/auth/settings.json'
    if(-not (Test-Path -LiteralPath $settingsPath) -and $state.apiCredential) {
        # Arquivo privado local perdido (repositivo clonado), mas a credencial persiste no volume.
        # Recupera a chave decifrando a credencial com a chave do volume; se nao for possivel
        # comprovar, interrompe sem substituir segredos.
        if(-not $state.apiCredentialId -or -not (Recover-N8nSettings -CredentialId $state.apiCredentialId)) {
            throw 'Credencial n8n existente sem arquivo privado local e nao foi possivel recuperar a chave. Restaure o backup de integrations/n8n/local/auth/settings.json. Nenhuma chave sera substituida.'
        }
    }
    # Conferir a chave ja armazenada ANTES de configurar qualquer hash nos User Secrets.
    if($state.apiCredential) {Set-N8nAutomationCredential -SettingsPath $settingsPath}
    $apiDll=Join-Path $script:RepoRoot 'src/backend/src/SupportAtos.Api/bin/Release/net10.0/SupportAtos.Api.dll'
    if(-not (Test-Path -LiteralPath $settingsPath) -and -not (Test-Path -LiteralPath $apiDll)) {
        Invoke-Checked -Command dotnet -Arguments @('build',(Join-Path $script:RepoRoot 'src/backend/src/SupportAtos.Api/SupportAtos.Api.csproj'),'-c','Release','--nologo') -Failure 'Build da API necessario para o gerador de chave falhou.' | Out-Host
    }
    & (Join-Path $script:RepoRoot 'integrations/n8n/auth/prepare.ps1') -Configuration Release | Out-Host
    if(-not $state.apiCredential) {Set-N8nAutomationCredential -SettingsPath $settingsPath}
    # A importacao SMTP exige a primeira copia SLA sem SMTP; repeticoes preservam a configurada.
    $state=Get-N8nLocalState
    if(-not $state.slaExists) {& (Join-Path $script:RepoRoot 'integrations/n8n/import-local.ps1') | Out-Host}
    & (Join-Path $script:RepoRoot 'integrations/n8n/import-local.ps1') -Mailpit | Out-Host
    & (Join-Path $script:RepoRoot 'integrations/n8n/inatividade/import-local.ps1') | Out-Host
    & (Join-Path $script:RepoRoot 'integrations/n8n/distribuicao/import-local.ps1') | Out-Host
    & (Join-Path $script:RepoRoot 'integrations/n8n/distribuicao/prepare-local.ps1') | Out-Host
    if(-not (Show-N8nDevelopmentDiagnostics)) {throw 'Preparo n8n terminou com pendencias.'}
    # Mensagem final reflete o estado REAL (nao afirma genericamente que estao desativados).
    $finalState=Get-N8nLocalState
    $activeCount=if($finalState){[int]$finalState.activeWorkflows}else{0}
    $policy=if(Get-InatividadePolicyEnabled){'habilitada'}else{'false'}
    Write-Host "n8n/Mailpit preparados; workflows ativos/publicados: $activeCount; politica de inatividade: $policy; nenhum SMTP ou chamado executado." -ForegroundColor Green
    return $true
}
