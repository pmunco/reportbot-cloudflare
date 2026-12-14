@echo off
setlocal EnableExtensions
set "WRANGLER_HIDE_BANNER=true"
set "WRANGLER_SEND_METRICS=false"
title ReportBot - v3.1 upgrade

echo.
echo ==========================================
echo       ReportBot - v3.1 upgrade
echo       No upload without final confirmation
echo ==========================================
echo.

REM Always run from the folder containing this script.
pushd "%~dp0"
if errorlevel 1 goto :project_folder_error

REM Make sure this script is beside the ReportBot project files.
if not exist "package.json" goto :wrong_folder
if not exist "wrangler.toml" goto :wrong_folder

REM Check that Node.js and npm are installed and available in PATH.
where node >nul 2>nul
if errorlevel 1 goto :node_missing

REM Wrangler 4 requires Node.js 22.19+.
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 19) ? 0 : 1)"
if errorlevel 1 goto :node_version_old

where npm >nul 2>nul
if errorlevel 1 goto :npm_missing

node scripts\check-target.mjs
if errorlevel 1 goto :target_missing
echo [1/4] Installing bundled Windows dependencies offline...
call npm ci --offline --include=dev --include=optional --ignore-scripts --bin-links=true --no-audit --no-fund
if errorlevel 1 goto :install_failed
node scripts\windows-tools.mjs
if errorlevel 1 goto :tools_failed
echo.

echo [2/4] Running the automated tests...
echo Tests simulate AI errors and failed logins. Check the final pass and fail counts.
call npm run check
if errorlevel 1 goto :tests_failed
echo.

echo [3/4] Checking the existing Worker settings and D1 binding...
if /I "%~1"=="--inspect" (
    node scripts\upgrade.mjs --inspect
    if errorlevel 1 goto :check_failed
    pause
    popd
    exit /b 0
)
echo [4/4] Live upgrade requires typing DEPLOY after verification.
node scripts\upgrade.mjs
if errorlevel 2 goto :cancelled
if errorlevel 1 goto :deploy_failed
echo.
echo ==========================================
echo       DEPLOYMENT COMPLETED SUCCESSFULLY
echo ==========================================
echo.
echo Your ReportBot Worker has been deployed.
echo You can now close this window.
echo.
pause
popd
exit /b 0

:project_folder_error
echo ERROR: Windows could not open the folder containing this script.
goto :failed_no_pushd

:wrong_folder
echo ERROR: deploy.cmd must be in the ReportBot project root,
echo beside package.json and wrangler.toml.
goto :failed

:node_missing
echo ERROR: Node.js was not found.
echo Install the Node.js LTS version, then run deploy.cmd again.
goto :failed

:node_version_old
echo ERROR: Node.js 22.19 or newer is required for the deployment tools.
echo Install a current Node.js LTS release, then run deploy.cmd again.
goto :failed

:npm_missing
echo ERROR: npm was not found.
echo Reinstall Node.js LTS with npm, then run deploy.cmd again.
goto :failed

:install_failed
echo ERROR: Dependency installation failed.
echo Extract the complete ZIP including vendor to a new short local path.
echo Check the npm error above. No online installation is required.
goto :failed

:tools_failed
echo Local Windows tools could not start. No Cloudflare change was attempted.
goto :failed

:target_missing
echo No deployment was attempted. Check the target in README.md.
popd
pause
exit /b 1

:tests_failed
echo ERROR: One or more automated tests failed.
echo Deployment was cancelled. Review the test output above.
goto :failed

:check_failed
echo Read-only checks stopped. Nothing was deployed.
goto :failed
:cancelled
pause
popd
exit /b 2

:deploy_failed
echo Upgrade stopped. Read the message above.
echo If the upload began, check Worker deployment history in Cloudflare.
goto :failed

:failed
echo.
echo DEPLOYMENT STOPPED - no successful deployment was confirmed.
echo.
pause
popd
exit /b 1

:failed_no_pushd
echo.
pause
exit /b 1
