@echo off
rem Starts the LOCAL Mawjood: its own Postgres (port 5434) and the site on http://localhost:8787/web/
rem First run: makes the database. "start.cmd reset" rebuilds the database from the migrations.
setlocal
cd /d "%~dp0"
set "PGBIN=%USERPROFILE%\pg17\pgsql\bin"
set "DATA=%USERPROFILE%\mawjood-pgdata"
set PGPORT=5434
set PGUSER=postgres
set NEW=0
if not exist "%PGBIN%\pg_ctl.exe" echo Postgres was not found in %PGBIN% & exit /b 1
if not exist node_modules call npm install --no-fund --no-audit
if not exist "%DATA%\PG_VERSION" (
  "%PGBIN%\initdb.exe" -D "%DATA%" -U postgres -A trust -E UTF8 --locale=C || exit /b 1
  set NEW=1
)
"%PGBIN%\pg_isready.exe" -h 127.0.0.1 -p %PGPORT% >nul || "%PGBIN%\pg_ctl.exe" -D "%DATA%" -o "-p %PGPORT% -c listen_addresses=127.0.0.1" -l "%DATA%\server.log" -w start || exit /b 1
if "%NEW%"=="1" node setup-db.mjs || exit /b 1
if /i "%~1"=="reset" node setup-db.mjs || exit /b 1
if /i "%~1"=="dbonly" exit /b 0
if /i "%~2"=="dbonly" exit /b 0
node --watch server.mjs
