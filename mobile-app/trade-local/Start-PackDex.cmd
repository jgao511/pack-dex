@echo off
setlocal EnableExtensions DisableDelayedExpansion
title PackDex - Local trading
pushd "%~dp0" || (
    echo Cannot open the PackDex folder. Extract the entire ZIP to a local folder first.
    pause
    exit /b 1
)

if not exist "server.mjs" (
    echo Cannot find server.mjs. Extract the entire ZIP before running Start-PackDex.cmd.
    goto :failed
)
set "nodePath=%CD%\runtime\node.exe"
if not exist "%nodePath%" for %%N in (node.exe) do set "nodePath=%%~$PATH:N"
if not defined nodePath (
    echo Cannot find runtime\node.exe or Node.js on PATH. Extract the entire ZIP and try again.
    goto :failed
)

echo Starting PackDex. Keep this window open while trading.
echo Press Ctrl+C here to stop the local server.
"%nodePath%" server.mjs --windows
if "%errorlevel%"=="0" (
    popd
    exit /b 0
)
echo PackDex stopped with an error. See the message above.

:failed
popd
pause
exit /b 1
