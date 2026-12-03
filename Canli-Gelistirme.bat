@echo off
echo ========================================================
echo  BlueHub Terminal - Canli Hizli Gelistirme (Hot Reload)
echo ========================================================

echo 1. Port 8081 kontrol ediliyor ve temizleniyor...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8081" ^| findstr "LISTENING"') do (
    echo    Eski servis sonlandiriliyor (PID: %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

echo 2. USB Port Yonlendirmesi Yapiliyor (8081)...
adb reverse tcp:8081 tcp:8081

echo 3. Ekran Yansitma (scrcpy) Kontrol Ediliyor...
tasklist /fi "imagename eq scrcpy.exe" | findstr /i "scrcpy.exe" >nul
if errorlevel 1 (
    echo    Ekran Yansitma Penceresi Aciliyor...
    start "" scrcpy -s R68T801Q1JY --window-title "BlueHub Terminal - Canli Ekran" --no-audio
) else (
    echo    Ekran Yansitma zaten calisiyor.
)

echo.
echo ========================================================
echo  Metro Gelistirme Sunucusu Baslatiliyor...
echo  IPUCU: Kodda dosyalari kaydedip (Ctrl+S) aninda ekranda gorebilirsiniz!
echo ========================================================
echo.
npx expo start --localhost
pause
