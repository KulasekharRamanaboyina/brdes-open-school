$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$env:JAVA_HOME=(Resolve-Path sdk/jdk17*).Path
$env:Path="$env:JAVA_HOME\bin;$PWD\sdk\android-15;$env:Path"
$jar="$PWD\sdk\android-35\android.jar"
function Invoke-BuildStep { & $args[0] @($args[1..($args.Length-1)]); if($LASTEXITCODE){throw "Failed $args"} }
New-Item -ItemType Directory -Force sdk/res/drawable-nodpi,sdk/res/xml,sdk/classes,sdk/dex,private,dist | Out-Null
Copy-Item android/network.xml sdk/res/xml/network.xml
Copy-Item public/logo.png sdk/res/drawable-nodpi/logo.png
if(!(Test-Path private/release.jks)){
 $env:KS_PASS=[guid]::NewGuid().ToString('N')
 Set-Content private/signing.txt $env:KS_PASS
 Invoke-BuildStep keytool -genkeypair -keystore private/release.jks '-storepass:env' KS_PASS -alias school -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=BRDES'
}
$env:KS_PASS=Get-Content private/signing.txt
Invoke-BuildStep javac -source 8 -target 8 -classpath $jar -d sdk/classes android/School.java android/Alerts.java
Invoke-BuildStep jar cf sdk/app.jar -C sdk/classes .
Invoke-BuildStep d8.bat --min-api 26 --lib $jar --output sdk/dex sdk/app.jar
Invoke-BuildStep aapt.exe package -f -M android/AndroidManifest.xml -S sdk/res -I $jar -F sdk/raw.apk
Invoke-BuildStep jar uf sdk/raw.apk -C sdk/dex classes.dex
Invoke-BuildStep zipalign.exe -f 4 sdk/raw.apk sdk/aligned.apk
Invoke-BuildStep apksigner.bat sign --ks private/release.jks --ks-pass env:KS_PASS --out dist/BRDES.apk sdk/aligned.apk
Invoke-BuildStep apksigner.bat verify --verbose dist/BRDES.apk
