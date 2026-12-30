#requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference = 'Stop'
if ($Version -cnotmatch '\A\d+\.\d+\.\d+(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?\z') { throw 'Invalid setup version.' }
if (Test-Path -LiteralPath $Output) { throw "Refusing to replace $Output" }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$hash = (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash
$metadata = Join-Path (Split-Path -Parent $Output) 'Package.cs'
if (Test-Path -LiteralPath $metadata) { throw "Refusing to replace $metadata" }
[IO.File]::WriteAllText($metadata, "internal static class Package { public const string Version = ""$Version"", Hash = ""$hash""; }")
try {
    $options = @(
        '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
        '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Windows.Forms.dll',
        '/reference:System.Drawing.dll', '/reference:Microsoft.CSharp.dll',
        '/reference:System.IO.Compression.dll', '/reference:System.IO.Compression.FileSystem.dll',
        "/win32manifest:$PSScriptRoot\MarxDesktop.manifest", "/win32icon:$PSScriptRoot\marx.ico",
        "/resource:$Archive,MARX.zip", "/out:$Output"
    )
    & $compiler @options (Join-Path $PSScriptRoot 'Setup.cs') $metadata
    if ($LASTEXITCODE -ne 0) { throw 'Windows installer compilation failed.' }
} finally { [IO.File]::Delete($metadata) }
