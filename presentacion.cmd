@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0presentacion.ps1" %*
if errorlevel 1 pause
