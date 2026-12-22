; Administrator huquqisiz, faqat joriy foydalanuvchi uchun o'rnatadi.
[Setup]
AppId={{6B7C1B0A-52C4-4A0B-9D0E-6E1B5A7F2C31}
AppName=Ovoz yordamchisi
AppVersion={#AppVersion}
AppPublisher=Bekkodag
AppPublisherURL=https://github.com/Bekkodag/onlyoffice-voice-assistant
DefaultDirName={localappdata}\Programs\OvozYordamchisi
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=ovozli-yordamchi-windows-setup
SetupIconFile=..\build\bin\icon.ico
UninstallDisplayIcon={app}\ovozli-yordamchi.exe
WizardStyle=modern
Compression=lzma2

[Messages]
ButtonNext=&Keyingi
ButtonInstall=&O'rnatish
ButtonBack=&Orqaga
ButtonFinish=&Tayyor
ButtonCancel=Bekor

[Files]
Source: "..\build\bin\ovozli-yordamchi.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\bin\ovoz-engine.exe"; DestDir: "{app}"; Flags: ignoreversion

[Tasks]
Name: autostart; Description: "Kompyuter yonganda o'zi ochilsin"

[Icons]
Name: "{autoprograms}\Ovoz yordamchisi"; Filename: "{app}\ovozli-yordamchi.exe"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "OvozYordamchi"; ValueData: """{app}\ovozli-yordamchi.exe"""; Tasks: autostart; Flags: uninsdeletevalue

[Run]
Filename: "{app}\ovozli-yordamchi.exe"; Description: "Ovoz yordamchisini ochish"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM ovozli-yordamchi.exe"; Flags: runhidden; RunOnceId: "StopApp"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM ovozli-yordamchi.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Sleep(500);
  Result := '';
end;
