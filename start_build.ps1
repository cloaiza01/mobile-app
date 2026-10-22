<#
.SYNOPSIS
Builds the APK in the background, logs output to build.log
#>
$logFile = "D:\mios\mios\SMTP\mobile-app\android\build.log"
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:ANDROID_HOME = 'C:\Users\Christoph\AppData\Local\Android\Sdk'
$outFile = "D:\mios\mios\SMTP\mobile-app\android\build_out.log"
$errFile = "D:\mios\mios\SMTP\mobile-app\android\build_err.log"
$proc = Start-Process -FilePath "cmd.exe" -ArgumentList "/c gradlew.bat assembleRelease" -WorkingDirectory "D:\mios\mios\SMTP\mobile-app\android" -NoNewWindow -RedirectStandardOutput $outFile -RedirectStandardError $errFile -PassThru
Write-Output "Build started, PID: $($proc.Id)"
Write-Output "Stdout: $outFile"
Write-Output "Stderr: $errFile"

