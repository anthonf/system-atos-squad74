#Requires -Version 5.1
# Synthetic orchestration tests: no Docker, database, certificates or real secrets.
. (Join-Path $PSScriptRoot 'Development.Common.ps1')
. (Join-Path $script:RepoRoot 'integrations/n8n/Development.N8n.ps1')
$originalRoot=$script:RepoRoot
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('supportatos-n8n-tests-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path (Join-Path $fixture 'src/backend/src/SupportAtos.Api') -Force
$null=New-Item -ItemType Directory -Path (Join-Path $fixture 'integrations/n8n/auth') -Force
$null=New-Item -ItemType Directory -Path (Join-Path $fixture 'integrations/n8n/inatividade') -Force
$null=New-Item -ItemType Directory -Path (Join-Path $fixture 'integrations/n8n/local/auth') -Force
$script:RepoRoot=$fixture
$passed=0
function Require($condition,[string]$message) {if(-not $condition) {throw $message}}
function Get-ApiSecretsPath {Join-Path $fixture 'secrets.json'}
$policy=Join-Path $fixture 'src/backend/src/SupportAtos.Api/appsettings.json'
try {
    foreach($case in @(
        @{Json='{"InatividadeCliente":{"Habilitada":false}}';Reject=$false},
        @{Json='{"InatividadeCliente":{"Habilitada":true}}';Reject=$true},
        @{Json='{"InatividadeCliente:Habilitada":true}';Reject=$true},
        @{Json='{"InatividadeCliente":{"Habilitada":"invalid"}}';Reject=$true}
    )) {
        [IO.File]::WriteAllText($policy,$case.Json)
        $rejected=$false
        try {Assert-InatividadeDevelopmentDisabled} catch {$rejected=$true}
        Require ($rejected -eq $case.Reject) 'Politica ativa/invalida foi aceita.'
        Require ([IO.File]::ReadAllText($policy) -eq $case.Json) 'Diagnostico alterou politica.'
        $passed++
    }
    function Assert-InatividadeDevelopmentDisabled {}
    function Assert-N8nPreparedFiles {}
    function Get-N8nLocalState {
        param([switch]$Offline)
        [pscustomobject]@{ownerReady=$script:Owner;activeWorkflows=$script:Active;apiCredential=$true;smtpCredential=$true;slaExists=$script:SlaExists;slaReady=$true;inatividadeReady=$true}
    }
    function Get-N8nContainer {
        param([string]$Service='n8n')
        [pscustomobject]@{Id='synthetic';State=[pscustomobject]@{Running=$true;Health=[pscustomobject]@{Status='healthy'}}}
    }
    function Invoke-Checked {
        param($Command,$Arguments,$Failure)
        $global:N8nTestTrace.Add($Command+' '+($Arguments -join ' '))
        $global:LASTEXITCODE=0
    }
    function Invoke-WebRequest {param($Uri,[switch]$UseBasicParsing,$TimeoutSec);[pscustomobject]@{StatusCode=200}}
    $global:N8nTestTrace=[Collections.Generic.List[string]]::new()
    $script:Owner=$true;$script:Active=0;$script:SlaExists=$true
    Start-N8nDevelopmentInfrastructure 6>$null
    Require ($global:N8nTestTrace.Count -eq 1) 'Start deveria chamar somente Compose.'
    Require ($global:N8nTestTrace[0] -match '--no-recreate.+--wait') 'Start deve preservar containers e aguardar saude.'
    Require ($global:N8nTestTrace[0] -notmatch 'import|execute|down') 'Start nao deve importar/executar/limpar.'
    $passed++
    foreach($case in @(@{Owner=$true;Active=1},@{Owner=$false;Active=0})) {
        $script:Owner=$case.Owner;$script:Active=$case.Active;$global:N8nTestTrace.Clear();$rejected=$false
        try {Start-N8nDevelopmentInfrastructure 6>$null} catch {$rejected=$true}
        Require ($rejected -and $global:N8nTestTrace.Count -eq 0) 'Start permitiu estado ativo/incompleto.'
        $passed++
    }
    $script:Owner=$true;$script:Active=0
    $global:N8nTestTrace.Clear();$diagnostic=Show-N8nDevelopmentDiagnostics 6>$null
    Require ($diagnostic -eq $true -and $global:N8nTestTrace.Count -eq 0) 'CheckOnly alterou recursos ou retornou dados extras.'
    $passed++
    $script:Owner=$false
    Require (-not (Show-N8nDevelopmentDiagnostics 6>$null)) 'Conta proprietaria ausente deveria ser pendencia.'
    $passed++
    # Real orchestration with synthetic child scripts and native-command doubles.
    [IO.File]::WriteAllText((Join-Path $fixture 'integrations/n8n/prepare-local.ps1'),'$global:N8nTestTrace.Add("prepare-files")')
    [IO.File]::WriteAllText((Join-Path $fixture 'integrations/n8n/auth/prepare.ps1'),'param($Configuration) $global:N8nTestTrace.Add("auth-"+$Configuration)')
    [IO.File]::WriteAllText((Join-Path $fixture 'integrations/n8n/import-local.ps1'),'param([switch]$Mailpit) $global:N8nTestTrace.Add("sla-"+$Mailpit.IsPresent)')
    [IO.File]::WriteAllText((Join-Path $fixture 'integrations/n8n/inatividade/import-local.ps1'),'$global:N8nTestTrace.Add("inatividade")')
    [IO.File]::WriteAllText((Join-Path $fixture 'integrations/n8n/local/auth/settings.json'),'{}')
    function dotnet {$global:LASTEXITCODE=0}
    function docker {$null=@($input);$global:LASTEXITCODE=0}
    $global:N8nTestTrace.Clear();$result=Initialize-N8nDevelopment 6>$null
    Require ($result -is [bool] -and -not $result) 'Setup deveria orientar criacao de owner e retornar pendencia.'
    Require (-not ($global:N8nTestTrace -match '^auth-|^sla-|^inatividade$')) 'Setup configurou credenciais antes do owner.'
    $passed++
    foreach($exists in @($false,$true)) {
        $script:Owner=$true;$script:SlaExists=$exists;$global:N8nTestTrace.Clear()
        $result=Initialize-N8nDevelopment 6>$null
        Require ($result -is [bool] -and $result) 'Setup deveria concluir sem valores extras no retorno.'
        Require ($global:N8nTestTrace.Contains('auth-Release') -and $global:N8nTestTrace.Contains('sla-True') -and $global:N8nTestTrace.Contains('inatividade')) 'Setup nao reutilizou preparadores/importadores.'
        Require ($global:N8nTestTrace.Contains('sla-False') -eq (-not $exists)) 'Primeira importacao SLA repetida indevidamente.'
        Require (-not ($global:N8nTestTrace -match 'execute|TestSmtp|--test-smtp|migrate|bootstrap')) 'Setup n8n executou negocio/teste SMTP/banco.'
        $passed++
    }
} finally {
    $script:RepoRoot=$originalRoot
    # Remove only explicitly created fixture files/directories; no recursive deletion.
    foreach($relative in @('src/backend/src/SupportAtos.Api/appsettings.json','integrations/n8n/prepare-local.ps1','integrations/n8n/auth/prepare.ps1','integrations/n8n/import-local.ps1','integrations/n8n/inatividade/import-local.ps1','integrations/n8n/local/auth/settings.json')) {
        $file=Join-Path $fixture $relative;if(Test-Path -LiteralPath $file) {Remove-Item -LiteralPath $file}
    }
    foreach($relative in @('src/backend/src/SupportAtos.Api','src/backend/src','src/backend','src','integrations/n8n/local/auth','integrations/n8n/local','integrations/n8n/auth','integrations/n8n/inatividade','integrations/n8n','integrations')) {Remove-Item -LiteralPath (Join-Path $fixture $relative)}
    Remove-Item -LiteralPath $fixture
    Remove-Variable N8nTestTrace -Scope Global
}
Write-Host "$passed cenarios de orquestracao n8n aprovados."
