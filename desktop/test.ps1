$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'outputs\windows'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /codepage:65001 /target:winexe /main:DesktopSmoke /platform:x64 "/out:$out\DesktopSmoke.exe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/reference:$out\Microsoft.Web.WebView2.Core.dll" "/reference:$out\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\Window.cs" "$root\tests\DesktopSmoke.cs"
if ($LASTEXITCODE -ne 0) { throw 'Smoke test build failed' }
$smoke = Start-Process -FilePath "$out\DesktopSmoke.exe" -WorkingDirectory $out -WindowStyle Hidden -PassThru
if (!$smoke.WaitForExit(30000)) { throw 'Smoke test timed out' }
Remove-Item -LiteralPath "$out\DesktopSmoke.exe"
if ($smoke.ExitCode -ne 0) { throw 'Desktop failed to reach the offline state' }
Write-Output 'WebView2, bundled reader and offline access gate passed'
