# Is this PC free for a heavy job (Blender, terrain build, browser running the game, full build)? Exit 0 = go, 1 = hold.
# Another project uses Unreal and Blender here and comes first. Never stops anything.
param([double]$NeedGB = 3)
$free = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB; $cpu = @(); $gpu = @()
for ($i = 0; $i -lt 4; $i++) { $cpu += (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average; $g = nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits 2>$null; if ($g) { $gpu += [double]$g }; Start-Sleep -Milliseconds 1500 }
$c = ($cpu | Measure-Object -Average).Average; $u = ($gpu | Measure-Object -Average).Average; $why = @()
$p = Get-Process -ErrorAction SilentlyContinue; $names = $p | Where-Object { $_.ProcessName -match '^(UnrealEditor|UE4Editor|UnrealBuildTool|ShaderCompileWorker|UnrealLightmass|blender)' } | Group-Object ProcessName | ForEach-Object { "$($_.Name) x$($_.Count)" }
if ($free -lt $NeedGB) { $why += "only $([math]::Round($free,1)) GB free" }; if ($c -gt 70) { $why += "cpu $([int]$c)%" }; if ($u -gt 70) { $why += "gpu $([int]$u)%" }
if ($names -match 'ShaderCompileWorker|UnrealBuildTool|UnrealLightmass') { $why += 'Unreal is compiling' }; if ($names -match 'blender') { $why += 'a Blender is running (fine only if it is yours)' }
"free $([math]::Round($free,1)) GB, cpu $([int]$c)%, gpu $([int]$u)%, $(if ($names) { $names -join ', ' } else { 'no Unreal or Blender' })"
if ($why) { "HOLD: $($why -join '; ')"; exit 1 } else { 'GO'; exit 0 }
