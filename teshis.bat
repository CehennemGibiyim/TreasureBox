@echo off
title TreasureBox Teshis
cd /d "%~dp0"
echo === TreasureBox Teshis ===> teshis.txt
echo Tarih: %date% %time%>> teshis.txt
echo --- Son commit --->> teshis.txt
git log -1 --oneline>> teshis.txt 2>&1
echo --- Yerel degisiklikler --->> teshis.txt
git status --short>> teshis.txt 2>&1
echo --- Node surumu --->> teshis.txt
node -v>> teshis.txt 2>&1
echo --- /api/state --->> teshis.txt
curl -s -m 5 http://localhost:3000/api/state>> teshis.txt 2>&1
echo.>> teshis.txt
echo --- /api/ham (son feed govdesi) --->> teshis.txt
curl -s -m 5 http://localhost:3000/api/ham>> teshis.txt 2>&1
echo.>> teshis.txt
echo --- panel-hata.log (son 30 satir) --->> teshis.txt
if exist panel-hata.log (powershell -NoProfile -Command "Get-Content -Tail 30 panel-hata.log">> teshis.txt 2>&1) else (echo dosya yok>> teshis.txt)
echo.
echo Hazir: teshis.txt dosyasini bana gonderin.
pause
