param(
    [string] $XamppRoot = 'C:\xampp',
    [ValidateRange(1024, 65535)] [int] $Port = 13307
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$local = Join-Path $project '.local'
$data = Join-Path $local 'mariadb-data'
$mysql = Join-Path $XamppRoot 'mysql'
$bin = Join-Path $mysql 'bin'
$server = Join-Path $bin 'mysqld.exe'
$initialize = Join-Path $bin 'mysql_install_db.exe'
if (-not (Test-Path -LiteralPath $server -PathType Leaf)) {
    throw "No se encontró MariaDB de XAMPP en $server"
}
$null = New-Item -Path $local -ItemType Directory -Force
if (-not (Test-Path -LiteralPath (Join-Path $data 'mysql') -PathType Container)) {
    & $initialize "--datadir=$data" "--port=$Port"
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo inicializar la instancia local de MariaDB.' }
}
Write-Host "MariaDB de Ayni Cusco React en 127.0.0.1:$Port. Datos en $data"
& $server --no-defaults "--basedir=$mysql" "--datadir=$data" "--port=$Port" --bind-address=127.0.0.1 "--pid-file=$local\mariadb.pid" --console
exit $LASTEXITCODE
