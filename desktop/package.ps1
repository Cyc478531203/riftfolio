$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'outputs\windows'
$cache = Join-Path $root '.sites-runtime'
New-Item -ItemType Directory -Force -Path $cache | Out-Null
$sdk = Join-Path $cache 'webview.nupkg'
if (!(Test-Path -LiteralPath $sdk)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg' -OutFile $sdk
}
$sha = [Security.Cryptography.SHA256]::Create()
try { $hash = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($sdk))).Replace('-', '') }
finally { $sha.Dispose() }
if ($hash -ne '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA') {
    throw 'WebView2 SDK integrity check failed'
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($sdk)
try {
    foreach ($file in @('lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt')) {
        $target = Join-Path $out ([IO.Path]::GetFileName($file))
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($file), $target, $true)
    }
} finally {
    $zip.Dispose()
}

# Use the same two shapes as public/favicon.svg.
Add-Type -AssemblyName System.Drawing
$bitmap = New-Object Drawing.Bitmap(80,80)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = 'AntiAlias'
$graphics.ScaleTransform(2,2)
$graphics.Clear([Drawing.ColorTranslator]::FromHtml('#111819'))
$mint = New-Object Drawing.SolidBrush([Drawing.ColorTranslator]::FromHtml('#48e4bb'))
$graphics.FillPolygon($mint,[Drawing.Point[]]@('6,30','16,8','36,8','32,15','20,15','13,30'))
$graphics.FillPolygon($mint,[Drawing.Point[]]@('18,30','23,19','32,19','28,25','25,25','23,30'))
$ico = Join-Path $cache 'riftfolio.ico'
$stream = [IO.File]::Create($ico)
try { [Drawing.Icon]::FromHandle($bitmap.GetHicon()).Save($stream) }
finally { $stream.Dispose(); $mint.Dispose(); $graphics.Dispose(); $bitmap.Dispose() }

$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$out\Riftfolio.exe" "/win32icon:$ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/reference:$out\Microsoft.Web.WebView2.Core.dll" "/reference:$out\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\Window.cs"
if ($LASTEXITCODE -ne 0) { throw 'Desktop host build failed' }
