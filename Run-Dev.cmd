@echo off
rem Run NEXORA from source (developer launcher, not shipped) with no console window.
rem The VBScript helper starts PowerShell (7 if present, else Windows PowerShell) fully hidden;
rem launching it directly from here left a visible terminal whose closing killed the app.
start "" wscript //nologo "%~dp0Run-Dev.vbs"
