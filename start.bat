@echo off
chcp 65001 >nul
title إدارة أفراد 335 - الخادم المحلي
cd /d "%~dp0"

set "PY="
py -3 -c "" >nul 2>nul && set "PY=py -3"
if not defined PY python -c "" >nul 2>nul && set "PY=python"
if not defined PY (
  echo.
  echo Python غير مثبت على هذا الجهاز.
  echo ثبّت Python من python.org ثم أعد تشغيل هذا الملف،
  echo أو افتح index.html مباشرة في المتصفح بدون تثبيت PWA.
  echo.
  pause
  exit /b 1
)

set "PORT=8080"
:findport
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  set /a PORT+=1
  if %PORT% gtr 8090 (
    echo لم يتم العثور على منفذ متاح بين 8080 و8090.
    pause
    exit /b 1
  )
  goto findport
)

echo.
echo تشغيل التطبيق على: http://localhost:%PORT%/index.html
echo افتح القائمة من المتصفح واضغط "تثبيت التطبيق" لتثبيته كبرنامج مستقل.
echo لا تغلق هذه النافذة أثناء استخدام التطبيق. لإيقاف الخادم أغلق النافذة أو اضغط Ctrl+C.
echo.
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:%PORT%/index.html'"
%PY% -m http.server %PORT% --bind 127.0.0.1
pause
