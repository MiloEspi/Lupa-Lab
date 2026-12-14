<#
Deja la app lista para mostrar en esta computadora: instala lo que falte, carga el laboratorio de
muestra con las fechas de hoy y abre el navegador. Doble clic en presentacion.cmd, o:

  .\presentacion.ps1                        con "Laboratorio de muestra"
  .\presentacion.ps1 -Nombre "Lab. Pérez"   con el nombre del laboratorio que visitás
  .\presentacion.ps1 -SinCargar             abre lo que ya estaba, sin volver a empezar
  .\presentacion.ps1 -ConIngreso            pide mail y contraseña, para entrar con otros roles

Usa una base aparte (lupalab_presentacion): no toca la de desarrollo.
#>
param([string]$Nombre = 'Laboratorio de muestra', [switch]$SinCargar, [switch]$ConIngreso)

$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot
$back = Join-Path $raiz 'backend'
$front = Join-Path $raiz 'frontend'
$python = Join-Path $back '.venv\Scripts\python.exe'
$puertoApi = 8070
$puertoWeb = 5200

function Paso($texto) { Write-Host "`n> $texto" -ForegroundColor Cyan }
function Exigir($que) { if ($LASTEXITCODE -ne 0) { throw "No se pudo: $que" } }
# Se instala solo si la lista cambió desde la última vez: en lo del cliente puede no haber internet.
function Cambio($lista, $copia) {
    -not (Test-Path $copia) -or (Get-FileHash $lista).Hash -ne (Get-FileHash $copia).Hash
}

Paso 'Base de datos'
docker compose -f "$raiz\docker-compose.yml" up -d --wait
Exigir 'levantar la base. Abrí Docker Desktop, esperá a que arranque y probá de nuevo.'
$existe = docker compose -f "$raiz\docker-compose.yml" exec -T db psql -U lupalab -d postgres -tAc "select 1 from pg_database where datname='lupalab_presentacion'"
if (-not $existe) {
    docker compose -f "$raiz\docker-compose.yml" exec -T db createdb -U lupalab lupalab_presentacion
    Exigir 'crear la base'
}

Paso 'Programas'
if (-not (Test-Path $python)) { py -3.12 -m venv "$back\.venv"; Exigir 'crear el entorno de Python 3.12' }
if (Cambio "$back\requirements.txt" "$back\.venv\instalado.txt") {
    & $python -m pip install -q -r "$back\requirements.txt"; Exigir 'instalar lo del backend (necesita internet)'
    Copy-Item "$back\requirements.txt" "$back\.venv\instalado.txt"
}
if (Cambio "$front\package-lock.json" "$front\node_modules\instalado.json") {
    npm --prefix $front ci; Exigir 'instalar lo del frontend (necesita internet)'
    Copy-Item "$front\package-lock.json" "$front\node_modules\instalado.json"
}
if (-not (Test-Path "$back\.env")) {
    Copy-Item "$back\.env.example" "$back\.env"
    $clave = -join ((48..57) + (97..122) | Get-Random -Count 14 | ForEach-Object { [char]$_ })
    Add-Content "$back\.env" "`nSEMILLA_PASSWORD=$clave" -Encoding ascii
    Write-Host 'Se creó backend\.env. La contraseña de los usuarios de prueba es SEMILLA_PASSWORD.'
}

# Lo del entorno le gana al .env: así la presentación no depende de cómo esté configurado.
$env:DATABASE_URL = 'postgres://lupalab:lupalab@localhost:5433/lupalab_presentacion'
$env:DEBUG = 'True'
$env:ARCHIVOS_BACKEND = 'local'
$env:ARCHIVOS_DIR = "$back\archivos-locales"
$env:CSRF_TRUSTED_ORIGINS = "http://localhost:$puertoWeb"
$env:FRONTEND_URL = "http://localhost:$puertoWeb"
$env:API_URL = "http://127.0.0.1:$puertoApi"
$env:SIN_LOGIN = if ($ConIngreso) { '' } else { 'admin@demo.lupalab.local' }
$env:PYTHONIOENCODING = 'utf-8'

Paso 'Datos'
& $python "$back\manage.py" migrate -v 0; Exigir 'preparar la base'
if (-not $SinCargar) {
    Write-Host 'Un minuto, más o menos.'
    & $python "$back\manage.py" semilla_presentacion --nombre $Nombre; Exigir 'cargar los datos'
}

Paso 'Abriendo la app'
# Si quedó abierta de antes, esos puertos ya contestan y alcanza con abrir el navegador.
function Ocupado($puerto) { [bool](Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue) }
if (-not (Ocupado $puertoApi)) {
    Start-Process $python -ArgumentList "`"$back\manage.py`"", 'runserver', "127.0.0.1:$puertoApi", '--noreload' -WorkingDirectory $back -WindowStyle Minimized
}
if (-not (Ocupado $puertoWeb)) {
    Start-Process 'cmd.exe' -ArgumentList '/c', "npm run dev -- --port $puertoWeb --strictPort" -WorkingDirectory $front -WindowStyle Minimized
}
foreach ($i in 1..60) {
    if ((Ocupado $puertoApi) -and (Ocupado $puertoWeb)) { break }
    Start-Sleep -Seconds 1
}
if (-not ((Ocupado $puertoApi) -and (Ocupado $puertoWeb))) { throw 'La app no arrancó: mirá las dos ventanas minimizadas.' }
Start-Process "http://localhost:$puertoWeb/tablero"
Write-Host "`nLista: http://localhost:$puertoWeb. Para cerrarla, cerrá las dos ventanas minimizadas." -ForegroundColor Green
