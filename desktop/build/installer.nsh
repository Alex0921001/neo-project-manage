; 安装前强制结束正在运行的旧实例（含托盘常驻与 MCP 进程），
; 并把被占用的旧 exe 改名让位，保证新 exe 能覆盖写入。
!macro customCheckAppRunning
  nsExec::ExecToLog 'taskkill /F /IM neo-project-manage.exe /T'
  Sleep 800
  Delete "$INSTDIR\neo-project-manage.exe.old"
  IfFileExists "$INSTDIR\neo-project-manage.exe" 0 +2
    Rename "$INSTDIR\neo-project-manage.exe" "$INSTDIR\neo-project-manage.exe.old"
!macroend

!macro customInstall
  Delete "$INSTDIR\neo-project-manage.exe.old"
!macroend
