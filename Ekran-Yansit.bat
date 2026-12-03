@echo off
echo ========================================================
echo  BlueHub Terminal - Telefon Canli Ekran Yansitici (scrcpy)
echo ========================================================
echo Telefon baglantisi kontrol ediliyor...
adb devices
echo Ekran yansitma baslatiliyor...
scrcpy -s R68T801Q1JY --window-title "BlueHub Terminal - Canli Ekran" --no-audio
pause

