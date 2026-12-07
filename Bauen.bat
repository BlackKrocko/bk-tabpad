@echo off
chcp 65001 >nul
title BK TabPad bauen
cd /d "%~dp0"
rem Auf GitHub (CI) ohne Warten und mit Fehlercode beenden
set "PAUSE=pause"
if /i "%CI%"=="true" set "PAUSE=cd ."
echo ===== BK TabPad: Setup-Datei bauen =====
echo.
taskkill /f /t /im BKTabPad.exe >nul 2>&1
if exist "node\node.exe" goto hatnode
echo Lade Node.js herunter. Das passiert einmalig und kann eine Minute dauern ...
powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue';$v=((Invoke-RestMethod 'https://nodejs.org/dist/index.json') | Where-Object {$_.lts -and $_.version -like 'v22.*'} | Select-Object -First 1).version;Write-Host ('Lade Node.js ' + $v);Invoke-WebRequest ('https://nodejs.org/dist/' + $v + '/node-' + $v + '-win-x64.zip') -OutFile node.zip;Expand-Archive node.zip -DestinationPath nodetmp -Force;New-Item -ItemType Directory -Force node | Out-Null;Copy-Item ('nodetmp\node-' + $v + '-win-x64\node.exe') 'node\node.exe' -Force;Remove-Item node.zip,nodetmp -Recurse -Force"
:hatnode
if exist "cloudflared.exe" goto hatcfd
echo Lade cloudflared fuer den Fernzugriff herunter (einmalig) ...
powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue';Invoke-WebRequest 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile 'cloudflared.exe'"
:hatcfd
if not exist "cloudflared.exe" echo Hinweis: cloudflared konnte nicht geladen werden. Der Fernzugriff per kostenlosem Tunnel fehlt dann in dieser Setup-Datei.
if not exist "node\node.exe" (echo Node.js konnte nicht geladen werden. Bitte die Internetverbindung pruefen. & %PAUSE% & exit /b 1)
echo Fingerabdruecke der Dateien werden erzeugt ...
"node\node.exe" tools\manifest.js
if errorlevel 1 (echo Fehler beim Erzeugen der Fingerabdruecke. & %PAUSE% & exit /b 1)
echo Programm wird gebaut ...
del BKTabPad.exe >nul 2>&1
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
"%CSC%" /nologo /target:winexe /out:BKTabPad.exe /win32icon:BKTabPad.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Security.dll BKTabPad.cs build\Manifest.g.cs
if not exist BKTabPad.exe (echo FEHLER: BKTabPad.exe konnte nicht gebaut werden. Bitte den Text darueber kopieren oder fotografieren. & %PAUSE% & exit /b 1)
set "ISCC="
if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not defined ISCC (echo Inno Setup fehlt. Bitte einmalig installieren: https://jrsoftware.org/isdl.php & echo Danach Bauen noch einmal starten. & %PAUSE% & exit /b 1)
echo Setup-Datei wird erstellt ...
"%ISCC%" /Q BKTabPad.iss
if errorlevel 1 (echo FEHLER beim Erstellen der Setup-Datei. Bitte den Text darueber kopieren oder fotografieren. & %PAUSE% & exit /b 1)
echo.
echo Pruefsumme wird berechnet ...
powershell -NoProfile -Command "$f=Get-ChildItem 'Fertig\BK-TabPad-Setup-*.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if($f){$h=(Get-FileHash $f.FullName -Algorithm SHA256).Hash; $t=@('BK TabPad - Pruefsumme','',('Datei:    '+$f.Name),('Groesse:  '+$f.Length+' Bytes'),('SHA-256:  '+$h),'','So pruefst du die Datei: Rechtsklick im Ordner, Terminal oeffnen und eingeben:',('  certutil -hashfile '+$f.Name+' SHA256'),'Die angezeigte Zeichenfolge muss mit der Zeile SHA-256 oben uebereinstimmen.','',('Virenscan: https://www.virustotal.com/gui/file/'+$h.ToLower()),'','Mitgelieferte Fremdprogramme (offizielle Downloads):',('Node.js '+(& 'node\node.exe' -v)+'  SHA-256: '+(Get-FileHash 'node\node.exe' -Algorithm SHA256).Hash),('cloudflared  SHA-256: '+$(if(Test-Path 'cloudflared.exe'){(Get-FileHash 'cloudflared.exe' -Algorithm SHA256).Hash}else{'nicht enthalten'}))); $t | Set-Content 'Fertig\Pruefsumme.txt' -Encoding UTF8; Write-Host ('SHA-256: '+$h)}"
echo.
echo Fertig. Die Setup-Datei liegt im Ordner Fertig. Die Datei Pruefsumme.txt daneben kannst du mit veroeffentlichen.
if /i not "%CI%"=="true" (explorer Fertig & pause)
