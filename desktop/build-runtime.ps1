#requires -Version 7.2
# Clean checkout path for Windows runners. Only the pinned Node files and
# production packages from the isolated, frozen pnpm install are distributed.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Archive)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = '24.24.0'
$nodeName = "node-v$version-win-x64"
$nodeSha256 = '97CDE0E6F2BFC44422CDB37EA507CA06F257B8BD70852EE532D44684E46561FC'
$work = Join-Path $root '.runtime' ([IO.Path]::GetRandomFileName())
if (Test-Path -LiteralPath $Archive) { throw "Refusing to replace $Archive" }
if (Test-Path -LiteralPath $work) { throw "Refusing to reuse $work" }
[void][IO.Directory]::CreateDirectory($work)
foreach ($name in 'package.json', 'pnpm-lock.yaml') {
    [IO.File]::Copy((Join-Path $root $name), (Join-Path $work $name), $false)
}
# A hoisted layout is portable across machines without pnpm's local links.
[IO.File]::WriteAllText((Join-Path $work 'pnpm-workspace.yaml'), "nodeLinker: hoisted" + [Environment]::NewLine + "packageImportMethod: copy")
Push-Location -LiteralPath $work
try {
    & pnpm.cmd install --frozen-lockfile --prod --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw 'pnpm install failed.' }
} finally { Pop-Location }
$modules = Join-Path $work 'node_modules'
$dsh = Get-Content -LiteralPath (Join-Path $modules '@deepseek-ai/dsh/package.json') -Raw | ConvertFrom-Json
if ($dsh.version -cne '0.4.0-rc.1') { throw 'Unexpected DeepSeek Harness version.' }
$download = Join-Path $work "$nodeName.zip"
Invoke-WebRequest -Uri "https://nodejs.org/dist/v$version/$nodeName.zip" -TimeoutSec 180 -OutFile $download
if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -cne $nodeSha256) { throw 'Unexpected Node.js archive.' }
$sdk = [IO.Compression.ZipFile]::OpenRead($download)
try {
    foreach ($name in 'node.exe','LICENSE') {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($sdk.GetEntry("$nodeName/$name"), (Join-Path $work $name))
    }
} finally { $sdk.Dispose() }

$zip = [IO.Compression.ZipFile]::Open($Archive, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($name in 'node.exe','LICENSE') {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $work $name), "runtime/$name")
    }
    $dirs = [Collections.Generic.Stack[string]]::new()
    $dirs.Push($modules)
    while ($dirs.Count) {
        $dir = $dirs.Pop()
        foreach ($item in [IO.DirectoryInfo]::new($dir).EnumerateFileSystemInfos()) {
            # Package-manager metadata and generated shims can contain build paths.
            if ([IO.Path]::GetFileName($dir) -eq 'node_modules' -and $item.Name.StartsWith('.')) { continue }
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked package entry: $item" }
            if ($item.Attributes -band [IO.FileAttributes]::Directory) {
                $dirs.Push($item.FullName)
            } else {
                $relative = [IO.Path]::GetRelativePath($work, $item.FullName).Replace('\','/')
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $item.FullName, $relative)
            }
        }
    }
} finally { $zip.Dispose() }
