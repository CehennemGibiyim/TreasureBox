@echo off
title Tailscale Funnel
cd /d "%~dp0"

echo Funnel arka planda baslatiliyor (--bg)...
echo Bu komutu bir kez calistirmak yeterlidir: bilgisayar yeniden
echo baslasa bile funnel kendiliginden devam eder. Kapatmak icin:
echo     tailscale funnel --bg 3000 off
echo.
tailscale funnel --bg 3000
echo.
echo Yaptiklarini dogrulamak icin: tailscale funnel status
pause
