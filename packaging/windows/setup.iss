; Windows setup program (Inno Setup 6). It runs the executable's own "install" (copy to the user's
; folder, shortcuts, notification area icon, uninstall entry), so one place decides what an
; installation is. Per user, no administrator rights. Built by the binaries workflow:
;   set APP_VERSION=3.0.0 && iscc packaging\windows\setup.iss

#define AppVersion GetEnv("APP_VERSION")

[Setup]
AppId={{7C1E6B0A-3D5F-4E7A-9A61-2B8F0C4D9E15}
AppName=ABAP ADT MCP
AppVersion={#AppVersion}
AppPublisher=Willian Saez
AppPublisherURL=https://github.com/williansaez/abap-adt-mcp
VersionInfoVersion={#AppVersion}.0
CreateAppDir=no
PrivilegesRequired=lowest
; The application registers its own uninstall entry ("abap-adt-mcp.exe uninstall").
Uninstallable=no
OutputDir=..\..\release
OutputBaseFilename=abap-adt-mcp-setup-win-x64
SetupIconFile=..\..\assets\icon.ico
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64 arm64
DisableReadyPage=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[CustomMessages]
en.Installing=Installing ABAP ADT MCP...
pt.Installing=Instalando o ABAP ADT MCP...
de.Installing=ABAP ADT MCP wird installiert...

[Files]
Source: "..\..\build\sea\abap-adt-mcp.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Run]
Filename: "{tmp}\abap-adt-mcp.exe"; Parameters: "install"; StatusMsg: "{cm:Installing}"; Flags: runhidden waituntilterminated
Filename: "{sys}\wscript.exe"; Parameters: """{%USERPROFILE}\.abap-adt-mcp\bin\launch.vbs"""; Description: "{cm:LaunchProgram,ABAP ADT MCP}"; Flags: nowait postinstall skipifsilent
