@echo off
cd /d "%~dp0"
echo Stopping the offline database...
npx --yes supabase stop
pause
