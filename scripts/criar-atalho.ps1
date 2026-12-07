# Cria atalhos "PokeIdle Deck" na Área de Trabalho e no menu Iniciar,
# abrindo o app a partir desta pasta do projeto (modo npm start).
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\criar-atalho.ps1
# (ou: npm run atalho)

$ErrorActionPreference = 'Stop'
$projeto = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $projeto 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) {
    Write-Error "Electron não encontrado em $electron. Rode 'npm install' antes."
}

# Ícone da bola com Z (gerado por npm run icone); sem ele, usa o do Electron.
$icone = Join-Path $projeto 'build\icon.ico'
if (Test-Path $icone) { $icone = "$icone,0" } else { $icone = "$electron,0" }

$destinos = @(
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) '')
)

$shell = New-Object -ComObject WScript.Shell
foreach ($pasta in $destinos) {
    $lnk = Join-Path $pasta 'PokeIdle Deck.lnk'
    $s = $shell.CreateShortcut($lnk)
    $s.TargetPath = $electron
    $s.Arguments = "`"$projeto`""
    $s.WorkingDirectory = $projeto
    $s.Description = 'PokeIdle Deck - até 4 contas do pokeidle.io'
    $s.IconLocation = $icone
    $s.Save()
    Write-Output "Atalho criado: $lnk"
}
