' Launch node with a completely hidden window (no console flash, no taskbar button).
' Usage: wscript //nologo launch-hidden.vbs "<node.exe or node>" "<full path to server.js>"
' With one argument the first one is treated as the script and "node" is used from PATH.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
Dim args, target, nodeExe, cmd
Set args = WScript.Arguments
If args.Count = 0 Then WScript.Quit 1
If args.Count >= 2 Then
  nodeExe = args(0)
  target = args(1)
Else
  nodeExe = "node"
  target = args(0)
End If
sh.CurrentDirectory = fso.GetParentFolderName(target)
If LCase(nodeExe) = "node" Then
  cmd = "node """ & target & """"
Else
  cmd = """" & nodeExe & """ """ & target & """"
End If
sh.Run cmd, 0, False
