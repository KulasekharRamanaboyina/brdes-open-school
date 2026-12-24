@echo off
cd /d "%~dp0"
echo Connect one Android phone with USB debugging enabled and authorize this computer.
sdk\platform-tools\adb.exe reverse tcp:3000 tcp:3000
if errorlevel 1 goto done
sdk\platform-tools\adb.exe install -r dist\BRDES.apk
if errorlevel 1 goto done
sdk\platform-tools\adb.exe shell am start -n org.brdes.school/.School
echo Choose Local USB preview on the phone.
:done
pause
