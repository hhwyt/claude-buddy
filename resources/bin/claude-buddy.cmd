@echo off
rem claude-buddy: ClaudeBuddy command line for the user AI (see %USERPROFILE%\.claudebuddy\skill\SKILL.md).
rem ClaudeBuddy.exe is a window program, so its output goes through a file and is printed here.
setlocal
chcp 65001 >nul
set "CLI_OUT=%TEMP%\claudebuddy-cli-%RANDOM%%RANDOM%.txt"
"%~dp0..\..\ClaudeBuddy.exe" --run-script "%~dp0..\app.asar\dist\cli\claude-buddy.js" %* > "%CLI_OUT%" 2>&1
set "CLI_CODE=%ERRORLEVEL%"
type "%CLI_OUT%"
del "%CLI_OUT%" >nul 2>&1
exit /b %CLI_CODE%
