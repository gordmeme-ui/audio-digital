@echo off
cd /d "%~dp0"
java --enable-native-access=ALL-UNNAMED "-Dorg.lwjgl.librarypath=nativesflat" "-Djava.library.path=nativesflat" -cp "out;lib/*" Metro3D
pause
