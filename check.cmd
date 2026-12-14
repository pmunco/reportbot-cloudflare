@echo off
call "%~dp0deploy.cmd" --inspect
exit /b %errorlevel%
