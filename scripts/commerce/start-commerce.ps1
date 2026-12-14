$ErrorActionPreference = "Stop"
$env:NEXT_TELEMETRY_DISABLED = "1"
$env:FFMPEG_PATH = (Get-Command ffmpeg.exe).Source
$env:FFPROBE_PATH = (Get-Command ffprobe.exe).Source
function Start-IdealCommerceTool([string]$Folder, [int]$Port, [string]$Extra) {
    if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) { return }
    Start-Process -WindowStyle Hidden -FilePath (Get-Command node.exe).Source -WorkingDirectory (Join-Path $PSScriptRoot $Folder) -ArgumentList "node_modules/next/dist/bin/next dev -H 127.0.0.1 -p $Port $Extra" -RedirectStandardOutput "$PSScriptRoot/$Folder.out.log" -RedirectStandardError "$PSScriptRoot/$Folder.err.log"
}
Start-IdealCommerceTool "studio1" 3211 "--webpack"
Start-IdealCommerceTool "studio0" 3212 ""
if (-not (Get-NetTCPConnection -State Listen -LocalPort 3213 -ErrorAction SilentlyContinue)) {
    & "$PSScriptRoot/start-mxpage.ps1"
}
