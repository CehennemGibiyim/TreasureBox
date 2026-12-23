@echo off
title TokTik Panel
cd /d "%~dp0"

where python >nul 2>nul || (echo Python bulunamadi. python.org adresinden kurun, "Add Python to PATH" secenegini isaretleyin. & goto hata)
where npm >nul 2>nul || (echo Node.js bulunamadi. nodejs.org adresinden LTS surumunu kurun. & goto hata)

echo [1/3] SignerPy kuruluyor...
python -m pip install SignerPy || goto hata

echo [2/3] Node paketleri kuruluyor...
call npm install || goto hata

echo [3/3] Panel baslatiliyor: http://localhost:3000
echo Kapatmak icin bu pencereyi kapatin.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
call npm start

:hata
echo.
echo Islem durdu. Yukaridaki mesaji kontrol edin.
pause
