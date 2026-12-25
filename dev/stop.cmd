@echo off
rem Stops the local Mawjood Postgres. The site itself stops with Ctrl+C in its window.
"%USERPROFILE%\pg17\pgsql\bin\pg_ctl.exe" -D "%USERPROFILE%\mawjood-pgdata" -m fast stop
