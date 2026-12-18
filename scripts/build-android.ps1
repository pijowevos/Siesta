param(
    [switch]$Release,
    [switch]$Install,
    [switch]$NoCopy
)

$ErrorActionPreference = 'Stop'

$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$AndroidDir = Join-Path $Root 'android'
$AssetsDir = Join-Path $AndroidDir 'app\src\main\assets'
$DistDir = Join-Path $Root 'dist'

# 1. Detect Android SDK & write android/local.properties (escaped backslashes for Java .properties)
$SdkDir = $env:ANDROID_HOME
if ([string]::IsNullOrWhiteSpace($SdkDir) -or !(Test-Path $SdkDir)) {
    $SdkDir = $env:ANDROID_SDK_ROOT
}
if ([string]::IsNullOrWhiteSpace($SdkDir) -or !(Test-Path $SdkDir)) {
    $DefaultSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
    if (Test-Path $DefaultSdk) { $SdkDir = $DefaultSdk }
}
if ([string]::IsNullOrWhiteSpace($SdkDir) -or !(Test-Path $SdkDir)) {
    throw "No se encontro Android SDK. Instala el SDK con 'android sdk install' o define ANDROID_HOME."
}
$env:ANDROID_HOME = $SdkDir
$SdkProp = 'sdk.dir=' + ($SdkDir -replace '\\', '\\')
Set-Content -Path (Join-Path $AndroidDir 'local.properties') -Value $SdkProp -Encoding Ascii

# 2. Detect JDK 17+
$JavaHome = $env:JAVA_HOME
if ([string]::IsNullOrWhiteSpace($JavaHome) -or !(Test-Path (Join-Path $JavaHome 'bin\java.exe'))) {
    $JavaCandidates = @()
    $JavaCandidates += Get-ChildItem (Join-Path $env:USERPROFILE '.gradle\jdks') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
    $JavaCandidates += Get-Item (Join-Path $env:ProgramFiles 'Android\Android Studio\jbr') -ErrorAction SilentlyContinue
    $JavaCandidates += Get-ChildItem (Join-Path $env:ProgramFiles 'Java') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
    foreach ($cand in $JavaCandidates) {
        if ($cand -and (Test-Path (Join-Path $cand.FullName 'bin\java.exe'))) {
            $JavaHome = $cand.FullName
            break
        }
    }
}
if ([string]::IsNullOrWhiteSpace($JavaHome) -or !(Test-Path (Join-Path $JavaHome 'bin\java.exe'))) {
    throw "No se encontro Java/JDK 17. Instala Temurin JDK 17 o define JAVA_HOME."
}
$env:JAVA_HOME = $JavaHome

# 3. Copy web assets and launcher PNG fallbacks
if (-not $NoCopy) {
    Write-Host "[1/4] Copiando assets web y recursos en android/app/src/main/assets..."
    New-Item -ItemType Directory -Force $AssetsDir | Out-Null
    foreach ($f in @('index.html', 'privacy.html', 'manifest.webmanifest', 'sw.js')) {
        $src = Join-Path $Root $f
        if (Test-Path $src) { Copy-Item $src $AssetsDir -Force }
    }
    foreach ($dir in @('css', 'js', 'icons')) {
        $srcDir = Join-Path $Root $dir
        $dstDir = Join-Path $AssetsDir $dir
        if (Test-Path $dstDir) { Remove-Item $dstDir -Recurse -Force }
        if (Test-Path $srcDir) { Copy-Item $srcDir $dstDir -Recurse -Force }
    }

    $MipXxhdpi = Join-Path $AndroidDir 'app\src\main\res\mipmap-xxhdpi'
    $MipXxxhdpi = Join-Path $AndroidDir 'app\src\main\res\mipmap-xxxhdpi'
    New-Item -ItemType Directory -Force $MipXxhdpi | Out-Null
    New-Item -ItemType Directory -Force $MipXxxhdpi | Out-Null
    Copy-Item (Join-Path $Root 'icons\icon-192.png') (Join-Path $MipXxhdpi 'ic_launcher.png') -Force
    Copy-Item (Join-Path $Root 'icons\icon-192.png') (Join-Path $MipXxhdpi 'ic_launcher_round.png') -Force
    Copy-Item (Join-Path $Root 'icons\icon-512.png') (Join-Path $MipXxxhdpi 'ic_launcher.png') -Force
    Copy-Item (Join-Path $Root 'icons\icon-512.png') (Join-Path $MipXxxhdpi 'ic_launcher_round.png') -Force
}

# 4. Locate or bootstrap Gradle 8.9 locally (inside .gradle-local, ignored by git)
$GradleCmd = $null
$SysGradle = Get-Command 'gradle' -ErrorAction SilentlyContinue
if ($SysGradle) {
    $GradleCmd = $SysGradle.Source
} else {
    $LocalGradleDir = Join-Path $Root '.gradle-local'
    $LocalGradleBat = Join-Path $LocalGradleDir 'gradle-8.9\bin\gradle.bat'
    if (!(Test-Path $LocalGradleBat)) {
        Write-Host "[2/4] Descargando Gradle 8.9 en .gradle-local (solo la primera vez)..."
        New-Item -ItemType Directory -Force $LocalGradleDir | Out-Null
        $ZipPath = Join-Path $LocalGradleDir 'gradle-8.9-bin.zip'
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri 'https://services.gradle.org/distributions/gradle-8.9-bin.zip' -OutFile $ZipPath -UseBasicParsing
        Expand-Archive -Path $ZipPath -DestinationPath $LocalGradleDir -Force
        Remove-Item $ZipPath -Force -ErrorAction SilentlyContinue
    }
    $GradleCmd = $LocalGradleBat
}

# 5. Build APK or Release AAB
New-Item -ItemType Directory -Force $DistDir | Out-Null
if ($Release) {
    Write-Host "[3/4] Compilando Release AAB (dist/Siesta-release.aab)..."
    & $GradleCmd -p $AndroidDir bundleRelease --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Fallo gradle bundleRelease ($LASTEXITCODE)" }
    $SignedAab = Join-Path $AndroidDir 'app\build\outputs\bundle\release\app-release.aab'
    $UnsignedAab = Join-Path $AndroidDir 'app\build\outputs\bundle\release\app-release-unsigned.aab'
    if (Test-Path $SignedAab) {
        Copy-Item $SignedAab (Join-Path $DistDir 'Siesta-release.aab') -Force
    } elseif (Test-Path $UnsignedAab) {
        Copy-Item $UnsignedAab (Join-Path $DistDir 'Siesta-release.aab') -Force
    } else {
        throw "No se encontro el archivo .aab compilado."
    }
    Write-Host "[4/4] Listo: dist\Siesta-release.aab"
} else {
    Write-Host "[3/4] Compilando APK local (dist/Siesta.apk)..."
    & $GradleCmd -p $AndroidDir assembleDebug --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Fallo gradle assembleDebug ($LASTEXITCODE)" }
    $OutApk = Join-Path $AndroidDir 'app\build\outputs\apk\debug\app-debug.apk'
    if (!(Test-Path $OutApk)) { throw "No se encontro app-debug.apk tras compilar." }
    $DestApk = Join-Path $DistDir 'Siesta.apk'
    Copy-Item $OutApk $DestApk -Force
    Write-Host "[4/4] Listo: dist\Siesta.apk"

    if ($Install) {
        $AndroidCli = Get-Command 'android' -ErrorAction SilentlyContinue
        $AdbExe = Join-Path $SdkDir 'platform-tools\adb.exe'
        if ($AndroidCli) {
            Write-Host "Instalando en dispositivo con Android CLI..."
            & $AndroidCli.Source install $DestApk
        } elseif (Test-Path $AdbExe) {
            Write-Host "Instalando en dispositivo con adb..."
            & $AdbExe install -r $DestApk
        } else {
            Write-Warning "No se encontro adb ni android CLI para instalar automaticamente."
        }
    }
}
