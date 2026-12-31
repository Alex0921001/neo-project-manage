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
  ; Electron 45 沙箱进程要求安装目录对 ALL APPLICATION PACKAGES 可读（S-1-15-2-1），
  ; 缺失时启动即 FATAL（install_dir_access.cc）。父目录 ACL 不带该条目时需安装期补齐。
  nsExec::ExecToLog 'icacls "$INSTDIR" /grant "*S-1-15-2-1:(OI)(CI)(RX)" /T /C'
!macroend
