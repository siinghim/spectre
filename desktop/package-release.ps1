#requires -Version 7.2
# Build from a fixed list. Neither the project tree nor earlier releases are bundled.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root '.runtime/runtime-node24.24.0-dsh0.4.0-rc.1.zip'
$runtimeHash = '0FD9A1190B9649F13861F5855EE9511F72ABAC1889B52CF55C622A08256B6F08'

$shared = @(
    'README.md', 'LICENSE', 'package.json', 'launch.mjs', '开始共读.cmd', '共读练习.html',
    'MARX.exe', 'WebView2Loader.dll', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll',
    'docs/licenses/WebView2-LICENSE.txt', 'docs/licenses/WebView2-NOTICE.txt',
    'docs/INSTALL.zh-CN.md', 'docs/INSTALL.en.md', 'docs/使用指南.md', 'docs/语料管理.md', 'docs/MARX-政治经济学导航.html',
    'app/cordis.patch.yml', 'app/marx.patch.yml', 'app/tutor.md', 'app/mcp.mjs', 'app/marx-host.mjs',
    'app/memory-store.mjs', 'app/memory-context.mjs', 'app/archive-worker.mjs', 'app/public-request.mjs',
    'app/library.mjs', 'app/bilingual.mjs', 'app/search.mjs', 'app/corpus.mjs', 'app/archive.mjs',
    'app/books25.mjs', 'app/papers25.mjs', 'app/discovery.mjs', 'app/guide.mjs', 'app/research.mjs',
    'app/advanced.mjs', 'app/argument.mjs', 'app/epwt.mjs', 'app/indicators.mjs', 'app/labs.mjs',
    'app/marx-models.mjs', 'app/policy.mjs', 'app/political-economy.mjs', 'app/roundtable.mjs', 'app/roundtable-schools.json',
    'app/roundtable-store.mjs', 'app/roundtable-search.mjs',
    'app/catalog/library.json', 'app/catalog/library.en.json', 'app/catalog/international.json',
    'app/catalog/perspectives.json', 'app/catalog/policy-data.json', 'app/catalog/resource-sites.json',
    'app/marx-ui/client.js', 'app/marx-ui/index.js', 'app/marx-ui/package.json',
    'app/vendor/argdown.cjs', 'app/vendor/argdown-LICENSE.txt', 'app/vendor/logi-operations.mjs',
    'app/vendor/logi.js-0.1.8-LICENSE.txt', 'app/vendor/ml-matrix.cjs', 'app/vendor/ml-matrix-6.15.1-LICENSE.txt',
    'app/vendor/ml-matrix-dependencies.txt'
)
$releases = Join-Path $root '发布包'
[void][IO.Directory]::CreateDirectory($releases)
foreach ($dir in 'app','app/catalog','app/marx-ui','app/vendor','desktop','docs','docs/licenses','.runtime','发布包') {
    if ([IO.File]::GetAttributes((Join-Path $root $dir)) -band [IO.FileAttributes]::ReparsePoint) {
        throw "Linked directory: $dir"
    }
}
$snapshot = [Collections.Generic.Dictionary[string,byte[]]]::new([StringComparer]::Ordinal)
foreach ($name in $shared) {
    $path = Join-Path $root $name
    if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { throw "Linked file: $name" }
    $bytes = [IO.File]::ReadAllBytes($path)
    if ($name -match '\.(md|html|json|yml|[cm]?js|css|txt)$' -and
        [Text.Encoding]::UTF8.GetString($bytes) -match '(?i)[a-z]:[\\/]+(?:users[\\/]+[^/\\\s]+|[^/\\\s]+[\\/]+marx[\\/])') {
        throw "Local path in release file: $name"
    }
    $snapshot.Add($name, $bytes)
}
$manifest = [Text.Encoding]::UTF8.GetString($snapshot['package.json']) | ConvertFrom-Json
$version = $manifest.version
if ($version -isnot [string] -or $version -cnotmatch '\A\d+\.\d+\.\d+(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?\z') {
    throw 'Invalid release version in package.json.'
}
if ($manifest.dependencies.'@deepseek-ai/dsh' -cne '0.4.0-rc.1') { throw 'Refresh the pinned runtime before packaging.' }
if (([Text.Encoding]::UTF8.GetString($snapshot['app/marx-ui/package.json']) | ConvertFrom-Json).version -cne $version -or
    ![Text.Encoding]::UTF8.GetString($snapshot['app/mcp.mjs']).Contains("version: '$version'")) { throw 'Mismatched versions.' }
$destination = Join-Path $releases $version
if (Test-Path -LiteralPath $destination) { throw "Refusing to overwrite $destination" }

function Confirm-MarxArchive([string]$path, [bool]$cached, [string[]]$files) {
    $zip = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        $expected = [Collections.Generic.HashSet[string]]::new($files, [StringComparer]::Ordinal)
        $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        foreach ($entry in $zip.Entries) {
            $name = $entry.FullName
            if (!$seen.Add($name) -or $name -match '(^/|//|[\\:\x00-\x1f]|[. ](/|$))' -or
                $name -match '(^|/)(\.local-data|\.corpus|\.runtime|\.git|\.codex|\.agents|\.aws|\.ssh|\.android-signing|\.env(?:\..*)?|\.npmrc|\.credentials\.ya?ml|corpus\.local\.json|.*\.sqlite(?:-wal|-shm)?|.*\.(?:log|db|jks|keystore|pfx|p12|key|pem)|历史归档|发布包)(/|$)' -or
                (($entry.ExternalAttributes -shr 16) -band 0xf000) -eq 0xa000) { throw "Unsafe archive entry: $name" }
            if ($expected.Remove($name)) {
                if ($entry.Length -ne $snapshot[$name].Length) { throw "Incorrect size: $name" }
            } elseif ($name -cnotmatch '^(?:runtime/(?:node\.exe|LICENSE)$|node_modules/)') {
                throw "Unexpected archive entry: $name"
            }
        }
        if ($expected.Count) { throw "Missing archive entries: $expected" }
        if (($cached -and $seen.Count -ne 44823 + $files.Count) -or $seen.Count -lt 1000 -or
            !$seen.Contains('runtime/node.exe') -or !$seen.Contains('node_modules/@deepseek-ai/dsh/lib/bin.js') -or !$seen.Contains('runtime/LICENSE') -or !$seen.Contains('node_modules/@deepseek-ai/dsh/LICENSE')) {
            throw 'Incomplete portable runtime.'
        }
    } finally { $zip.Dispose() }
}

# Build in a private, fresh directory. Publish both packages as one unit.
$stage = Join-Path $root '.runtime' ([Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
$base = Join-Path $stage "MARX-$version-win-x64"
$archive = "$base.zip"
$installer = "$base-setup.exe"
$cached = Test-Path -LiteralPath $runtime -PathType Leaf
if ($cached) {
    [IO.File]::Copy($runtime, $archive, $false)
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -cne $runtimeHash) { throw 'Unexpected runtime ZIP.' }
    $lockHash = (Get-FileHash -LiteralPath (Join-Path $root 'pnpm-lock.yaml') -Algorithm SHA256).Hash
    if ($lockHash -cne '1BA1F49EDF372EA20466DAF4E8649323CB370892DA0D58C66C715235D097D2CF') {
        throw 'The offline runtime targets a different dependency lock. Build from a clean checkout.'
    }
} else {
    & (Join-Path $PSScriptRoot 'build-runtime.ps1') -Archive $archive
}
$zip = [IO.Compression.ZipFile]::Open($archive, [IO.Compression.ZipArchiveMode]::Update)
try {
    foreach ($name in $shared) {
        $stream = $zip.CreateEntry($name).Open()
        try { $stream.Write($snapshot[$name], 0, $snapshot[$name].Length) }
        finally { $stream.Dispose() }
    }
} finally { $zip.Dispose() }
Confirm-MarxArchive $archive $cached $shared
& (Join-Path $PSScriptRoot 'build-setup.ps1') -Archive $archive -Version $version -Output $installer
$hashes = foreach ($path in $archive, $installer) {
    (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash + '  ' + [IO.Path]::GetFileName($path)
}
[IO.File]::WriteAllLines((Join-Path $stage 'SHA256SUMS.txt'), [string[]]$hashes)
[IO.Directory]::Move($stage, $destination)
$hashes
