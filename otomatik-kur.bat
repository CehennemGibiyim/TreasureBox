@echo off
title Otomatik Baslatma Kur
cd /d "%~dp0"

echo [1/3] Baslangic klasorune kisayol ekleniyor...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup') + '\TokTik Panel.lnk'); $s.TargetPath='%~dp0baslat.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
if errorlevel 1 (
  echo Kisayol eklenemedi. Windows'un PowerShell'e izin verdiginden emin olun.
  goto hata
)
echo        Tamam. Bundan sonra bilgisayar acilinca panel kendiliginden baslar.

echo.
echo [2/3] Kasa sifresi: otomatik baslatmada sorulmasin diye kaydedilebilir.
echo        (Kayit Windows ortam degiskenidir, depoya girmez.)
set "ONAY="
set /p "ONAY=VAULT_SIFRE olarak kaydedilsin mi? (e/h): "
if /i not "%ONAY%"=="e" goto adim3
set "PSIFRE="
set /p "PSIFRE=Kasa sifresi: "
if not defined PSIFRE goto adim3
setx VAULT_SIFRE "%PSIFRE%" >nul
echo        Kaydedildi. Yeni acilan pencerelerde gecerli olur.

:adim3
echo.
echo [3/3] Hatirlatmalar
echo       - Panel: http://localhost:3000  (tarayici acilir)
echo       - Herkese acik site icin bir kez deploy/TAILSCALE.md adimlarini
echo         uygulayin; `tailscale funnel --bg 3000` yeniden baslatmada kalidir.
echo       - Bilgisayar kapaliysa tarama ve site durur.

echo.
echo Kurulum tamam. Bu pencereyi kapatabilirsiniz.
pause
exit /b 0

:hata
echo.
echo Kurulum tamamlanamadi. Yukaridaki mesaji kontrol edin.
pause
exit /b 1
