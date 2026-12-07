; BK TabPad - Installationsprogramm (Inno Setup 6). Made by BlackKrocko.
#include "build\version.iss"

[Setup]
AppId={{6E3B2F4A-9C1D-4B7E-8A52-1D0F7C9E3B64}
AppName=BK TabPad
AppVersion={#Version}
AppPublisher=BlackKrocko
AppPublisherURL=https://www.twitch.tv/blackkrocko
AppCopyright=© BlackKrocko. Freie Software (AGPL-3.0 mit Zusatzbedingungen).
VersionInfoVersion={#Version}
VersionInfoProductName=BK TabPad
VersionInfoProductVersion={#Version}
VersionInfoCompany=BlackKrocko
VersionInfoDescription=BK TabPad Installation
VersionInfoCopyright=© BlackKrocko
AppSupportURL=https://discord.gg/a5kaGDQ7nc
DefaultDirName={localappdata}\Programs\BK TabPad
DisableWelcomePage=no
WizardImageFile=installer\gross.bmp,installer\gross-2x.bmp
WizardSmallImageFile=installer\klein.bmp,installer\klein-2x.bmp
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
LicenseFile=LIZENZ.txt
SetupIconFile=BKTabPad.ico
UninstallDisplayIcon={app}\BKTabPad.exe
OutputDir=Fertig
OutputBaseFilename=BK-TabPad-Setup-{#Version}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ShowLanguageDialog=no

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Messages]
; Ansprache per Du
WelcomeLabel1=Willkommen bei BK TabPad
WelcomeLabel2=Dieser Assistent installiert BK TabPad auf deinem Computer.%n%nBK TabPad macht dein Tablet zum Stream-Deck für OBS. Kostenlos, von Creator für Creator.%n%nKlicke auf "Weiter", um zu starten.
ClickNext=Klicke auf "Weiter", um fortzufahren, oder auf "Abbrechen", um die Installation zu beenden.
LicenseLabel=Bitte lies die folgenden Lizenzbedingungen.
LicenseLabel3=Bitte lies die Lizenzbedingungen und setze den Haken, wenn du sie akzeptierst. Ohne Zustimmung kannst du BK TabPad nicht installieren.
FinishedHeadingLabel=BK TabPad ist installiert
FinishedLabelNoIcons=BK TabPad wurde auf deinem Computer installiert.
FinishedLabel=BK TabPad wurde auf deinem Computer installiert. Du kannst es über die Verknüpfungen starten.
ClickFinish=Klicke auf "Fertigstellen", um die Installation zu beenden.
ExitSetupMessage=Die Installation ist noch nicht abgeschlossen. Wenn du jetzt beendest, wird BK TabPad nicht installiert.
ConfirmUninstall=Möchtest du %1 und alle zugehörigen Komponenten wirklich entfernen?
UninstalledAll=%1 wurde von deinem Computer entfernt.

[Files]
Source: "node\node.exe"; DestDir: "{app}\node"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "BKTabPad.exe"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "cloudflared.exe"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly skipifsourcedoesntexist; Attribs: readonly
Source: "server.js"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "package.json"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "LIZENZ.txt"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "ADDITIONAL-TERMS.txt"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly; Attribs: readonly
Source: "public\*"; DestDir: "{app}\public"; Flags: ignoreversion overwritereadonly uninsremovereadonly recursesubdirs createallsubdirs; Attribs: readonly
Source: "qr\*"; DestDir: "{app}\qr"; Flags: ignoreversion overwritereadonly uninsremovereadonly recursesubdirs createallsubdirs; Attribs: readonly
Source: "Anleitung.txt"; DestDir: "{app}"; Flags: ignoreversion overwritereadonly uninsremovereadonly

[Icons]
Name: "{userdesktop}\BK TabPad"; Filename: "{app}\BKTabPad.exe"
Name: "{autoprograms}\BK TabPad\BK TabPad"; Filename: "{app}\BKTabPad.exe"
Name: "{autoprograms}\BK TabPad\Anleitung"; Filename: "{app}\Anleitung.txt"
Name: "{autoprograms}\BK TabPad\BK TabPad deinstallieren"; Filename: "{uninstallexe}"

[InstallDelete]
; Reste aelterer Versionen (Tablet Deck 0.x) aufraeumen
Type: filesandordirs; Name: "{localappdata}\TabletDeck-Programm"
Type: files; Name: "{userdesktop}\Tablet Deck.lnk"
Type: filesandordirs; Name: "{userprograms}\Tablet Deck"
Type: files; Name: "{userstartup}\Tablet Deck.lnk"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "TabletDeck"; Flags: deletevalue
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\TabletDeck"; Flags: deletekey

[Run]
Filename: "{app}\BKTabPad.exe"; Description: "BK TabPad jetzt starten"; Flags: nowait postinstall skipifsilent
Filename: "{app}\Anleitung.txt"; Description: "Anleitung öffnen"; Flags: postinstall shellexec skipifsilent unchecked

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/f /t /im BKTabPad.exe"; Flags: runhidden; RunOnceId: "KillApp"
Filename: "{sys}\reg.exe"; Parameters: "delete HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v BKTabPad /f"; Flags: runhidden; RunOnceId: "RemoveAutostart"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
type
  TScrollInfo = record
    cbSize: UINT;
    fMask: UINT;
    nMin: Integer;
    nMax: Integer;
    nPage: UINT;
    nPos: Integer;
    nTrackPos: Integer;
  end;

function GetScrollInfo(hWnd: HWND; BarFlag: Integer; var ScrollInfo: TScrollInfo): BOOL; external 'GetScrollInfo@user32.dll stdcall';
function SetTimer(hWnd: HWND; nIDEvent, uElapse: UINT; lpTimerFunc: LongWord): UINT; external 'SetTimer@user32.dll stdcall';
function KillTimer(hWnd: HWND; uIDEvent: UINT): BOOL; external 'KillTimer@user32.dll stdcall';

const
  AcceptText = 'Ich habe die Lizenzvereinbarung gelesen und akzeptiere sie.';
  ScrollText = 'Bitte zuerst die Lizenz bis zum Ende lesen (nach unten scrollen).';

var
  AcceptBox: TNewCheckBox;
  ReadToEnd: Boolean;
  ScrollTimer: UINT;

procedure AcceptBoxClick(Sender: TObject);
begin
  WizardForm.LicenseAcceptedRadio.Checked := AcceptBox.Checked;
  WizardForm.LicenseNotAcceptedRadio.Checked := not AcceptBox.Checked;
  WizardForm.NextButton.Enabled := AcceptBox.Checked;
end;

procedure StopScrollTimer;
begin
  if ScrollTimer <> 0 then
  begin
    KillTimer(0, ScrollTimer);
    ScrollTimer := 0;
  end;
end;

{ Prüft regelmäßig, ob die Lizenz bis unten gescrollt wurde. Erst dann lässt sich der Haken setzen. }
procedure ScrollTimerProc(H: LongWord; Msg: LongWord; IdEvent: LongWord; Time: LongWord);
var
  Si: TScrollInfo;
begin
  if ReadToEnd then Exit;
  Si.cbSize := 28;
  Si.fMask := $17; { SIF_ALL }
  if not GetScrollInfo(WizardForm.LicenseMemo.Handle, 1 { SB_VERT }, Si) then
    ReadToEnd := True { kein Scrollbalken: Text passt ganz ins Feld }
  else if Si.nMax <= Integer(Si.nPage) then
    ReadToEnd := True
  else if Si.nPos + Integer(Si.nPage) >= Si.nMax - 2 then
    ReadToEnd := True;
  if ReadToEnd then
  begin
    AcceptBox.Enabled := True;
    AcceptBox.Caption := AcceptText;
    StopScrollTimer;
  end;
end;

procedure InitializeWizard;
begin
  { Statt der zwei Auswahlknöpfe gibt es einen Haken, ohne ihn geht es nicht weiter }
  WizardForm.LicenseAcceptedRadio.Visible := False;
  WizardForm.LicenseNotAcceptedRadio.Visible := False;
  AcceptBox := TNewCheckBox.Create(WizardForm);
  AcceptBox.Parent := WizardForm.LicensePage;
  AcceptBox.Left := WizardForm.LicenseAcceptedRadio.Left;
  AcceptBox.Top := WizardForm.LicenseAcceptedRadio.Top;
  AcceptBox.Width := WizardForm.LicenseAcceptedRadio.Width;
  AcceptBox.Caption := ScrollText;
  AcceptBox.Enabled := False;
  AcceptBox.OnClick := @AcceptBoxClick;
  ReadToEnd := False;
  ScrollTimer := 0;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpLicense then
  begin
    { Position erst jetzt setzen, wenn das Fenster seine endgültige Größe hat }
    AcceptBox.Left := WizardForm.LicenseAcceptedRadio.Left;
    AcceptBox.Top := WizardForm.LicenseAcceptedRadio.Top;
    AcceptBox.Width := WizardForm.LicenseAcceptedRadio.Width;
    WizardForm.NextButton.Enabled := AcceptBox.Checked;
    if not ReadToEnd and (ScrollTimer = 0) then
      ScrollTimer := SetTimer(0, 0, 250, CreateCallback(@ScrollTimerProc));
  end
  else
    StopScrollTimer;
end;

procedure DeinitializeSetup;
begin
  StopScrollTimer;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  R: Integer;
begin
  { Laufende Programme beenden, damit sie sich ersetzen lassen }
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/f /t /im BKTabPad.exe', '', SW_HIDE, ewWaitUntilTerminated, R);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/f /t /im TabletDeck.exe', '', SW_HIDE, ewWaitUntilTerminated, R);
  Result := '';
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    if not UninstallSilent then
      if MsgBox('Sollen auch deine Tasten, Seiten und eigenen Bilder gelöscht werden?' + #13#10 + 'Wähle "Nein", wenn du sie für eine spätere Neuinstallation behalten möchtest.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      begin
        DelTree(ExpandConstant('{userappdata}\BKTabPad'), True, True, True);
        DelTree(ExpandConstant('{userappdata}\TabletDeck'), True, True, True);
      end;
end;
