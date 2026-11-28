# Copia la configuración de agentes, comandos y permisos a .claude\ (ejecutar desde la carpeta del proyecto)
$ErrorActionPreference = "Stop"
$dest = ".claude"
New-Item -ItemType Directory -Force "$dest\agents", "$dest\commands" | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item -Recurse -Force $dest "setup\respaldo-claude-$stamp"
Copy-Item -Force "setup\claude\agents\*.md"   "$dest\agents\"
Copy-Item -Force "setup\claude\commands\*.md" "$dest\commands\"
Copy-Item -Force "setup\claude\settings.json" "$dest\settings.json"
Write-Host "Listo. Respaldo anterior en setup\respaldo-claude-$stamp"
