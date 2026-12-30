# Run once per screenshot directory, or use -Watch to update on file changes.
param(
    [Parameter(Mandatory = $true)]
    [string] $Folder,
    [switch] $Watch
)
$ErrorActionPreference = 'Stop'
$root = Get-Item -LiteralPath $Folder
if (-not ($root -is [IO.DirectoryInfo])) { throw 'Select a local screenshot directory.' }
$path = Join-Path $root.FullName '.trail-log-created.json'
$format = 'trail-log-created-v1'
$images = '\.(png|jpe?g|webp|avif|gif|bmp)$'
function Update-TrailLogIndex {
    if (Test-Path -LiteralPath $path) {
        $previous = Get-Item -Force -LiteralPath $path
        if (($previous.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json).format -ne $format) {
            throw "Cannot replace unrelated file: $path"
        }
    }
    $created = @{}
    foreach ($file in $root.EnumerateFiles()) {
        if ($file.Name -match $images) {
            $created[$file.Name] = ([DateTimeOffset]$file.CreationTimeUtc).ToUnixTimeMilliseconds()
        }
    }
    $json = @{ format = $format; created = $created } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($path, $json, [Text.UTF8Encoding]::new($false))
    Write-Output "Indexed $($created.Count) screenshots in $path"
}
Update-TrailLogIndex
if ($Watch) {
    $monitor = [IO.FileSystemWatcher]::new($root.FullName)
    try {
        while ($true) {
            $change = $monitor.WaitForChanged([IO.WatcherChangeTypes]::All, 1500)
            if ($change.Name -match $images -or $change.OldName -match $images) {
                Start-Sleep -Milliseconds 500
                Update-TrailLogIndex
            }
        }
    } finally {
        $monitor.Dispose()
    }
}
