@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if errorlevel 1 (
    python -X utf8 tools\serve_flasher.py
) else (
    py -3 -X utf8 tools\serve_flasher.py
)
if errorlevel 1 (
    echo Revisa que Python 3 este instalado y que hayas extraido el ZIP completo.
    pause
)
