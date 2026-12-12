; Inno Setup script for NmapForge (Windows x64).
;
; Build the onedir bundle first, then compile this script:
;   pyinstaller nmapforge.spec --noconfirm --clean
;   iscc installer_windows.iss
;
; Nmap itself is an external prerequisite. The app shows install guidance and
; a Recheck button if nmap.exe is not available.

#define MyAppName "NmapForge"
#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif
#define MyAppPublisher "NmapForge"
#define MyAppExeName "NmapForge.exe"

#if !FileExists("dist\NmapForge\NmapForge.exe")
  #error "dist\NmapForge\NmapForge.exe not found. Run `pyinstaller nmapforge.spec --noconfirm --clean` first."
#endif

[Setup]
AppId={{6C5F8F2B-7E5A-4B7B-9A1E-3F4C2D8E9A10}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=NmapForge-Setup
SetupIconFile=assets\nmapforge.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesInstallIn64BitMode=x64compatible
ArchitecturesAllowed=x64compatible
PrivilegesRequired=admin
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "dist\NmapForge\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
