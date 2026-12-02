# Installs (or updates) the standalone ABAP ADT MCP executable on Windows:
# download from the latest release, verify SHA256SUMS, create the shortcuts, open the console.
# ABAP_ADT_MCP_BASE_URL replaces the release address (tests, mirrors).
# No administrator rights. Works in Windows PowerShell 5.1 and PowerShell 7.
# Errors use "throw", never "exit": under "irm | iex" an exit would close the user's window.

# Everything is inside a script block so that a truncated download runs nothing,
# and so that the preference variables do not leak into the user's session.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue' # the progress bar makes 5.1 downloads very slow
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $base = $env:ABAP_ADT_MCP_BASE_URL
  if (-not $base) { $base = 'https://github.com/williansaez/abap-adt-mcp/releases/latest/download' }
  # There is one Windows build; ARM64 Windows runs it under emulation.
  $asset = 'abap-adt-mcp-win-x64.exe'

  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('abap-adt-mcp-' + [Guid]::NewGuid())
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $download = Join-Path $tmp $asset
    $sums = Join-Path $tmp 'SHA256SUMS'
    Write-Host "Downloading $asset"
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset" -OutFile $download
    Invoke-WebRequest -UseBasicParsing -Uri "$base/SHA256SUMS" -OutFile $sums

    $want = Get-Content -LiteralPath $sums | ForEach-Object {
      $hash, $name = $_ -split '\s+', 2
      if ($name -and $name.TrimStart('*') -eq $asset) { $hash }
    } | Select-Object -First 1
    if (-not $want) { throw "SHA256SUMS has no entry for $asset" }
    $got = (Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash
    if ($got -ne $want) { throw "checksum mismatch for $asset; nothing was installed" }

    & $download install
    if ($LASTEXITCODE -ne 0) { throw "install failed with exit code $LASTEXITCODE" }
  } finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }

  $exe = Join-Path $HOME '.abap-adt-mcp\bin\abap-adt-mcp.exe'
  Write-Host "Installed $exe"
  # The same thing the shortcut runs: the notification area icon, which starts the console.
  $vbs = Join-Path $HOME '.abap-adt-mcp\bin\launch.vbs'
  Start-Process -FilePath 'wscript.exe' -ArgumentList ('"' + $vbs + '"')
  Write-Host 'Opening the console. Next time, open "ABAP ADT MCP" from the Start menu or the Desktop.'
}
