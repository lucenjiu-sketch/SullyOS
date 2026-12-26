@echo off
cd /d "%~dp0"
python -B -c "import aiohttp, tkinter" || (pause & exit /b 1)
start "" pythonw -B launcher.pyw
