$dir = 'D:\s\AUDIO DIGITAL!\game3d\lib'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$base = 'https://repo1.maven.org/maven2/org/lwjgl/'
$version = '3.3.3'
$modules = @('lwjgl', 'lwjgl-glfw', 'lwjgl-opengl')
foreach ($module in $modules) {
    $jar = "$module-$version.jar"
    $native = "$module-$version-natives-windows.jar"
    Invoke-WebRequest -Uri "$base$module/$version/$jar" -OutFile (Join-Path $dir $jar)
    Invoke-WebRequest -Uri "$base$module/$version/$native" -OutFile (Join-Path $dir $native)
}
Get-ChildItem $dir | Select-Object Name, Length
