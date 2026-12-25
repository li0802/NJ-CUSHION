@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath (Get-Command python.exe).Source -ArgumentList '-X','utf8','dev/serve.py' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"
