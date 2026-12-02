Add-Type -AssemblyName System.IO.Compression.FileSystem
$dir = 'D:\s\AUDIO DIGITAL!\game3d\lib'
$out = 'D:\s\AUDIO DIGITAL!\game3d\natives'
New-Item -ItemType Directory -Force -Path $out | Out-Null

Get-ChildItem $dir -Filter '*-natives-windows.jar' | ForEach-Object {
    $zip = [System.IO.Compression.ZipFile]::OpenRead($_.FullName)
    foreach ($entry in $zip.Entries) {
        if ($entry.FullName.StartsWith('META-INF') -or $entry.FullName.EndsWith('/')) { continue }
        $target = Join-Path $out $entry.FullName
        $parent = Split-Path -Parent $target
        if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
        if (-not (Test-Path $target)) {
            $stream = $entry.Open()
            $file = [System.IO.File]::Create($target)
            $stream.CopyTo($file)
            $file.Dispose()
            $stream.Dispose()
        }
    }
    $zip.Dispose()
}
Get-ChildItem $out -Recurse -Filter *.dll | Select-Object FullName
