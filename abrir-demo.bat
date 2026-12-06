@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Falta Node.js 22 o posterior. & pause & exit /b 1)
start "Gimnasio Demo - sitio del gym (8102)" cmd /k node herramientas\servidor.mjs gym --port 8102 --abrir-como 127.0.0.1 --aliado http://localhost:8101
start "Gimnasio Demo - app del socio (8101)" cmd /k node herramientas\servidor.mjs socio --port 8101 --aliado http://127.0.0.1:8102 --calentar
ping -n 4 127.0.0.1 >nul
start "" http://127.0.0.1:8102/
start "" http://localhost:8101/
