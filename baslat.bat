@echo off
title TokTik Panel
cd /d "%~dp0"

rem En son surum her acilista otomatik insin (elle git pull gerekmesin).
rem DKKAT: Sadece BU klasorde kendi .git'i varsa guncelle. Yoksa (ZIP ile
rem indirildiyse) git komutlari ust klasordeki BASKA bir depoyu bulabilir.
if exist .git (
  echo [0/3] Guncelleme kontrol ediliyor...
  git pull --ff-only || echo Guncelleme atlandi, yerel hali korundu.
) else (
  echo [0/3] UYARI: Bu klasorde git deposu yok (ZIP ile indirilmis gorunuyor).
  echo         Otomatik guncelleme calismaz. Guncel kod icin:
  echo           git clone https://github.com/CehennemGibiyim/TreasureBox.git
)

where python >nul 2>nul || (echo Python bulunamadi. python.org adresinden kurun, "Add Python to PATH" secenegini isaretleyin. & goto hata)
where npm >nul 2>nul || (echo Node.js bulunamadi. nodejs.org adresinden LTS surumunu kurun. & goto hata)

if exist hesaplar.vault goto kur
if exist sessionid.txt goto kur
echo.
echo Sandiklari bulmak icin TikTok sessionid cerezi gerekli.
echo tiktok.com'da giris yapin, F12 - Application - Cookies - sessionid degerini kopyalayin.
set "SID="
set /p "SID=sessionid yapistirip Enter'a basin: "
if defined SID >sessionid.txt echo %SID%

:kur
echo [1/3] SignerPy kuruluyor...
python -m pip install SignerPy || goto hata

echo [2/3] Node paketleri kuruluyor...
call npm install || goto hata

echo [3/3] Panel baslatiliyor: http://localhost:3000
echo Kapatmak icin bu pencereyi kapatin.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"

:calis
call npm start
echo.
echo Panel durdu. 10 saniye icinde kendiliginden yeniden baslatacak...
timeout /t 10 /nobreak >nul
goto calis

:hata
echo.
echo Islem durdu. Yukaridaki mesaji kontrol edin.
pause
