@echo off
setlocal EnableExtensions
title ReportBot - One-click deployment

echo.
echo ==========================================
echo       ReportBot - One-click deployment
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

REM The regression suite uses node:sqlite, available in Node.js 22.13+.
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 13) ? 0 : 1)"
if errorlevel 1 goto :node_version_old

where npm >nul 2>nul
if errorlevel 1 goto :npm_missing

echo [1/4] Installing the exact project dependencies...
call npm ci
if errorlevel 1 goto :install_failed
echo.

echo [2/4] Running the automated tests...
call npm test
if errorlevel 1 goto :tests_failed
echo.

echo [3/4] Checking Cloudflare authentication...
call npx wrangler whoami
if errorlevel 1 (
    echo.
    echo You are not logged in to Cloudflare on this computer.
    echo A browser window will open so you can sign in.
    echo.
    call npx wrangler login
    if errorlevel 1 goto :login_failed
)
echo.

echo [4/4] Deploying ReportBot to Cloudflare...
call npm run deploy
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
echo ERROR: Node.js 22.13 or newer is required for the regression test runner.
echo Install a current Node.js LTS release, then run deploy.cmd again.
goto :failed

:npm_missing
echo ERROR: npm was not found.
echo Reinstall Node.js LTS with npm, then run deploy.cmd again.
goto :failed

:install_failed
echo ERROR: Dependency installation failed.
echo Check your internet connection and the npm error shown above.
goto :failed

:tests_failed
echo ERROR: One or more automated tests failed.
echo Deployment was cancelled. Review the test output above.
goto :failed

:login_failed
echo ERROR: Cloudflare login did not complete.
echo Run "npx wrangler login" manually, then try deploy.cmd again.
goto :failed

:deploy_failed
echo ERROR: Cloudflare deployment failed.
echo Review the Wrangler error shown above.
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
