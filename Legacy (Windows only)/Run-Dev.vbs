' Developer launcher helper (not shipped): starts NEXORA from source with no console window at all.
' Window style 0 = hidden from the very first moment, so no terminal appears (and none is left to close).
Option Explicit
Dim sh, fso, dir, exe, cmd
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
exe = "powershell"
If sh.Run("cmd /c where pwsh >nul 2>nul", 0, True) = 0 Then exe = "pwsh"
cmd = exe & " -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & dir & "\Start-Nexora.ps1"""
sh.Run cmd, 0, False
