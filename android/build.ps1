param([string]$Sdk=$env:ANDROID_HOME, [string]$Jdk=$env:JAVA_HOME)
$ErrorActionPreference='Stop'
if (!$Sdk) { $Sdk='D:\SoftwareSet\AndroidSdk' }
if (!$Jdk) { $Jdk='D:\SoftwareSet\Java\JDK19\jdk-19.0.2' }
$root=Split-Path $PSScriptRoot
$bt=Join-Path $Sdk 'build-tools\34.0.0'
$android=Join-Path $Sdk 'platforms\android-34\android.jar'
$java=Join-Path $Jdk 'bin\java.exe'
$jar=Join-Path $Jdk 'bin\jar.exe'
$work=Join-Path $root '.work\native'
$target=Join-Path $root 'dist\PhoneTouch.apk'
function Confirm-BuildStep {
    if($LASTEXITCODE -ne 0) { throw "Build failed ($LASTEXITCODE)." }
}
python "$root\build.py"
Confirm-BuildStep
New-Item -ItemType Directory -Force -Path "$work\assets","$work\classes","$work\dex" | Out-Null
Copy-Item -LiteralPath "$root\dist\PhoneTouch.html" -Destination "$work\assets\PhoneTouch.html"
& "$bt\aapt2.exe" compile --dir "$PSScriptRoot\res" -o "$work\res.zip"
Confirm-BuildStep
& "$bt\aapt2.exe" link -I $android -o "$work\base.apk" --manifest "$PSScriptRoot\AndroidManifest.xml" -A "$work\assets" --version-code 1 --version-name 1.0 "$work\res.zip"
Confirm-BuildStep
& "$Jdk\bin\javac.exe" -source 8 -target 8 -Xlint:-options -encoding UTF-8 -bootclasspath $android -classpath "$bt\core-lambda-stubs.jar" -d "$work\classes" "$PSScriptRoot\TouchActivity.java"
Confirm-BuildStep
& $jar cf "$work\app.jar" -C "$work\classes" .
Confirm-BuildStep
& $java -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --min-api 26 --release --lib $android --output "$work\dex" "$work\app.jar"
Confirm-BuildStep
& $jar uf "$work\base.apk" -C "$work\dex" classes.dex
Confirm-BuildStep
& "$bt\zipalign.exe" -f 4 "$work\base.apk" "$work\aligned.apk"
Confirm-BuildStep
$key=Join-Path $work 'local.p12'
$pass=Join-Path $work 'local.pass'
if (!(Test-Path -LiteralPath $key)) {
    [IO.File]::WriteAllText($pass,[Guid]::NewGuid().ToString('N'))
    & "$Jdk\bin\keytool.exe" -genkeypair -keystore $key -alias phonetouch -storepass:file $pass -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=PhoneTouch Local Build'
    Confirm-BuildStep
}
& $java -jar "$bt\lib\apksigner.jar" sign --ks $key --ks-pass "file:$pass" --v4-signing-enabled false --out $target "$work\aligned.apk"
Confirm-BuildStep
& $java -jar "$bt\lib\apksigner.jar" verify --verbose $target
Confirm-BuildStep
& "$bt\aapt2.exe" dump badging $target | Select-String 'package:|uses-permission|launchable-activity|sdkVersion'
Confirm-BuildStep
Get-Item -LiteralPath $target | Select-Object Name,Length
