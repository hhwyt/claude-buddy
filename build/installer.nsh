; Installing over an existing ClaudeBuddy: electron-builder removes the old version first, then writes the new one. When
; the installer is stopped in between (found on My Windows: a watchdog killed every process named claude*), neither is
; left. So the old version is copied aside first and only dropped once the new one is complete:
;   failed install (.onInstFailed)  → the copy goes back at once
;   installer killed                → the next run of any installer puts the copy back before doing anything else
!include LogicLib.nsh

!define CB_PREVIOUS "$INSTDIR.previous"

!macro customInit
  ${If} ${FileExists} "${CB_PREVIOUS}\ClaudeBuddy.exe"
  ${AndIfNot} ${FileExists} "$INSTDIR\ClaudeBuddy.exe"
    RMDir /r "$INSTDIR"
    Rename "${CB_PREVIOUS}" "$INSTDIR"
  ${EndIf}
  RMDir /r "${CB_PREVIOUS}"
  ${If} ${FileExists} "$INSTDIR\ClaudeBuddy.exe"
    CreateDirectory "${CB_PREVIOUS}"
    CopyFiles /SILENT "$INSTDIR\*.*" "${CB_PREVIOUS}"
  ${EndIf}
!macroend

!macro customInstall
  RMDir /r "${CB_PREVIOUS}"
!macroend

!ifndef BUILD_UNINSTALLER
Function .onInstFailed
  ${If} ${FileExists} "${CB_PREVIOUS}\ClaudeBuddy.exe"
    RMDir /r "$INSTDIR"
    Rename "${CB_PREVIOUS}" "$INSTDIR"
  ${EndIf}
FunctionEnd
!endif
