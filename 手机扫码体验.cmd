@echo off
cd /d "%~dp0"
python share.py
if errorlevel 1 pause
