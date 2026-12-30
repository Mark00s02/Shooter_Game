@echo off
cd /d "%~dp0"
if not exist node_modules call npm ci
node server.js
if errorlevel 1 pause
