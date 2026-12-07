# Gera o instalador da versão atual e o código de verificação (SHA-256) dele.
# Uso:  npm run release
#
# Saída em dist\:
#   - PokeIdle.Deck.Setup.<versão>.exe   → anexe na página da versão (GitHub → Releases)
#   - SHA256SUMS.txt                      → anexe também e cole o código no texto da versão
#
# Quem baixar confere com:
#   Get-FileHash ".\PokeIdle.Deck.Setup.<versão>.exe" -Algorithm SHA256

$ErrorActionPreference = 'Stop'
$projeto = Split-Path -Parent $PSScriptRoot
Set-Location $projeto

$pkg = Get-Content (Join-Path $projeto 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$versao = $pkg.version
# Sem espaços no nome: o GitHub troca espaço por ponto nos arquivos da release.
$exe = Join-Path $projeto "dist\PokeIdle.Deck.Setup.$versao.exe"

# Não deixa sair um instalador com mudanças que não estão no git (o código publicado
# precisa ser o mesmo que gerou o .exe).
$sujo = git status --porcelain 2>$null
if ($sujo) {
    Write-Error "Há mudanças sem commit. Faça o commit antes de gerar a versão $versao.`n$sujo"
}

Write-Output "Gerando o instalador da versão $versao..."
if (Test-Path $exe) { Remove-Item $exe -Force }
npm run dist
if ($LASTEXITCODE -ne 0) { Write-Error "npm run dist falhou (código $LASTEXITCODE)." }
if (-not (Test-Path $exe)) { Write-Error "Instalador não encontrado: $exe" }

$hash = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLower()
$nome = Split-Path $exe -Leaf
$sums = Join-Path $projeto 'dist\SHA256SUMS.txt'
[IO.File]::WriteAllText($sums, "$hash  $nome`n", (New-Object System.Text.UTF8Encoding $false))

Write-Output ''
Write-Output '================================================================'
Write-Output " Versão $versao pronta"
Write-Output "   $exe"
Write-Output "   $sums"
Write-Output ''
Write-Output ' Cole isto no texto da versão no GitHub (Releases):'
Write-Output ''
Write-Output "   SHA-256 ($nome):"
Write-Output "   $hash"
Write-Output '================================================================'
