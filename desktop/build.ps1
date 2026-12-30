# Builds a local x64 .NET Framework desktop host, without installing an SDK.
# -CheckOnly keeps all outputs in a new .runtime/webview2 directory.
[CmdletBinding()]
param([switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'This build requires Windows x64 with .NET Framework 4.6.2 or newer.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
if ($PSVersionTable.PSEdition -eq 'Desktop') { Add-Type -AssemblyName System.Security }
else { Add-Type -AssemblyName System.Security.Cryptography.Pkcs }

$version = '1.0.4443.33'
$sha256 = 'A570CB0767DB31C525040C4F889AA32CEDBD71FF92D5FC2E0E98B85F9530D44B'
$cache = [IO.Directory]::CreateDirectory((Join-Path $root '.runtime\webview2')).FullName
$stage = [IO.Directory]::CreateDirectory((Join-Path $cache ([Guid]::NewGuid().ToString('N')))).FullName
$packageName = "microsoft.web.webview2.$version.nupkg"
$package = Join-Path $cache $packageName
if (-not (Test-Path -LiteralPath $package)) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$packageName"
    $download = Join-Path $stage $packageName
    Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 90 -OutFile $download
    if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ne $sha256) { throw 'SDK download hash mismatch.' }
    [IO.File]::Move($download, $package)
}
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $sha256) { throw 'Cached SDK hash mismatch.' }

$files = [ordered]@{
    'Microsoft.Web.WebView2.Core.dll'     = 'lib/net462/Microsoft.Web.WebView2.Core.dll'
    'Microsoft.Web.WebView2.WinForms.dll' = 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
    'WebView2Loader.dll'                  = 'runtimes/win-x64/native/WebView2Loader.dll'
    'WebView2-LICENSE.txt'                = 'LICENSE.txt'
    'WebView2-NOTICE.txt'                 = 'NOTICE.txt'
}
$zip = [IO.Compression.ZipFile]::OpenRead($package)
try {
    # Check the pinned package's author signature and each actual DLL's trust chain.
    $stream = $zip.GetEntry('.signature.p7s').Open()
    $buffer = [IO.MemoryStream]::new()
    try {
        $stream.CopyTo($buffer)
        $cms = [Security.Cryptography.Pkcs.SignedCms]::new()
        $cms.Decode($buffer.ToArray())
        $cms.CheckSignature($true)
        if ($cms.SignerInfos[0].Certificate.Subject -notmatch '^CN=Microsoft Corporation,') { throw 'Unexpected NuGet signer.' }
    } finally {
        $buffer.Dispose()
        $stream.Dispose()
    }
    foreach ($name in $files.Keys) {
        $path = Join-Path $stage $name
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($files[$name]), $path)
        if ($name.EndsWith('.dll')) {
            $signature = Get-AuthenticodeSignature -LiteralPath $path
            if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '^CN=Microsoft Corporation,') {
                throw "Invalid Microsoft signature for $name"
            }
        }
    }
} finally { $zip.Dispose() }

$out = Join-Path $stage 'MARX.exe'
$manifest = Join-Path $PSScriptRoot 'MarxDesktop.manifest'
$options = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
             '/reference:System.dll','/reference:System.Core.dll','/reference:System.Windows.Forms.dll',
             '/reference:System.Drawing.dll',"/win32manifest:$manifest","/out:$out")
foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
    $options += '/reference:' + (Join-Path $stage $dll)
}
$icon = Join-Path $PSScriptRoot 'marx.ico'
$print = Join-Path $PSScriptRoot 'frontispiece.png'
$options += @("/win32icon:$icon", "/resource:$icon,MARX.marx.ico", "/resource:$print,MARX.frontispiece.png")
& $compiler @options (Join-Path $PSScriptRoot 'MarxDesktop.cs') (Join-Path $PSScriptRoot 'OpeningPage.cs')
if ($LASTEXITCODE -ne 0) { throw 'Desktop build failed.' }
if ($CheckOnly) { Write-Output "Test build ready in $stage"; return }

# Never replace an existing executable or a different copy of a third-party file.
$publish = @()
[void][IO.Directory]::CreateDirectory((Join-Path $root 'docs/licenses'))
foreach ($name in (@($files.Keys) + 'MARX.exe')) {
    $target = if ($name -like 'WebView2-*.txt') { Join-Path $root 'docs/licenses' $name } else { Join-Path $root $name }
    if (Test-Path -LiteralPath $target) {
        $srcHash = (Get-FileHash -LiteralPath (Join-Path $stage $name)).Hash
        if ((Get-FileHash -LiteralPath $target).Hash -ne $srcHash) {
            throw "Existing $name left untouched. New build is in $stage"
        }
    } else { $publish += [pscustomobject]@{Name=$name; Path=$target} }
}
foreach ($item in $publish) {
    [IO.File]::Copy((Join-Path $stage $item.Name), $item.Path, $false)
}
Write-Output "Desktop build ready in $root"
