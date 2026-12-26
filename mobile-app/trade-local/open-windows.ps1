param([uri]$UrlA, [uri]$UrlB)

$ErrorActionPreference = 'Stop'

function Find-Browser {
    $roots = @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:ProgramW6432, $env:LOCALAPPDATA)
    foreach ($relative in 'Microsoft\Edge\Application\msedge.exe', 'Google\Chrome\Application\chrome.exe') {
        foreach ($root in $roots) {
            if (!$root) { continue }
            $path = Join-Path $root $relative
            if (Test-Path -LiteralPath $path -PathType Leaf) { return $path }
        }
    }
}

try {
    $urls = @($UrlA, $UrlB)
    foreach ($url in $urls) {
        if (!$url.IsAbsoluteUri -or !$url.IsLoopback -or $url.Scheme -ne 'http' -or $url.UserInfo) {
            throw 'Expected two local HTTP addresses.'
        }
    }
    $browser = Find-Browser
    if (!$browser) { throw 'Microsoft Edge and Google Chrome were not found.' }

    # Chromium accepts window bounds in 96-DPI units. Exclude the taskbar.
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $graphics = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero)
    try { $scale = 96.0 / $graphics.DpiX } finally { $graphics.Dispose() }
    $gap = 12
    $width = [Math]::Min(434.0, [Math]::Floor(($area.Width * $scale - $gap - 16) / 2))
    $height = [Math]::Min(900.0, [Math]::Floor($area.Height * $scale - 16))
    $left = [Math]::Floor(($area.Left + $area.Width / 2) * $scale - $width - $gap / 2)
    $top = [Math]::Floor(($area.Top + $area.Height / 2) * $scale - $height / 2)

    # No profile is shared between players, reused on restart or linked to the user's browser.
    $session = Join-Path ([IO.Path]::GetTempPath()) ('PackDex-' + [guid]::NewGuid().ToString('N'))
    $preferences = '{"credentials_enable_service":false,"profile":{"password_manager_enabled":false}}'
    for ($i = 0; $i -lt 2; $i++) {
        $dataDir = Join-Path $session "Player-$i"
        $profileDir = Join-Path $dataDir 'Default'
        [IO.Directory]::CreateDirectory($profileDir) | Out-Null
        Set-Content -LiteralPath (Join-Path $profileDir 'Preferences') -Value $preferences -Encoding Ascii
        $x = $left + $i * ($width + $gap)
        $options = @(
            '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-background-mode'
            ('--user-data-dir="{0}"' -f $dataDir)
            ('--app="{0}"' -f $urls[$i].AbsoluteUri)
            "--window-size=$width,$height"
            "--window-position=$x,$top"
        )
        $process = Start-Process -FilePath $browser -ArgumentList $options -PassThru
        if ($process.WaitForExit(500) -and $process.ExitCode -ne 0) {
            throw 'The browser exited during startup.'
        }
    }
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
