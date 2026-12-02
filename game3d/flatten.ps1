$src = 'D:\s\AUDIO DIGITAL!\game3d\natives'
$dst = 'D:\s\AUDIO DIGITAL!\game3d\nativesflat'
New-Item -ItemType Directory -Force -Path $dst | Out-Null
Get-ChildItem -Path $src -Recurse -Filter *.dll | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $dst -Force
}
Get-ChildItem $dst | Select-Object Name
