# claude-netguard for Windows: Claude processes may only reach loopback and Clash fake-ip.
#
# Every exe signed by "Anthropic, PBC" gets one outbound Windows Firewall rule that blocks
# every remote address except 127.0.0.0/8, ::1 and 198.18.0.0/15. Windows Firewall lets a
# block rule win over any allow rule, so "allow some, block the rest" is written as
# "block the complement". Loopback is never filtered by Windows Firewall anyway.
#
# Firewall rules match a program path, and Claude's paths change when it updates (Claude
# desktop lives in versioned app-x.y.z folders). So install also registers a SYSTEM
# scheduled task that re-syncs the rules every minute: new Claude exes get a rule, rules for
# paths that are gone are removed. The task runs a copy of this script from a folder only
# administrators can write.
#
# Usage (elevated): powershell -NoProfile -ExecutionPolicy Bypass -File claude-netguard.ps1 install | status | uninstall

param([Parameter(Mandatory)][ValidateSet('install', 'status', 'uninstall', 'sync')][string]$Command)

$ErrorActionPreference = 'Stop'
$RuleGroup = 'claude-netguard'
$TaskName = 'claude-netguard'
$InstallDirectory = "$env:ProgramData\claude-netguard"
$InstalledScript = "$InstallDirectory\claude-netguard.ps1"
$ExtraRootsFile = "$InstallDirectory\extra-roots.txt"
$AnthropicSignerPattern = 'CN="Anthropic, PBC"'
$BlockedRemoteAddresses = @(
    '0.0.0.0-126.255.255.255',
    '128.0.0.0-198.17.255.255',
    '198.20.0.0-255.255.255.255',
    '::2-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'
)

function Get-SearchRoots {
    # The sync task runs as SYSTEM, so look in every user profile rather than $env:LOCALAPPDATA.
    $profiles = Get-CimInstance Win32_UserProfile | Where-Object { -not $_.Special -and $_.LocalPath } | ForEach-Object LocalPath
    $roots = foreach ($userProfile in $profiles) {
        "$userProfile\AppData\Local\AnthropicClaude"              # Claude desktop (versioned app-* folders)
        "$userProfile\.local\bin"                                 # native Claude Code
        "$userProfile\.local\share\claude"
        "$userProfile\AppData\Roaming\npm\node_modules\@anthropic-ai"  # npm Claude Code, default prefix
        "$userProfile\.claudebuddy\fake-claude"                  # ClaudeBuddy's fake Claude App (acceptance runs)
    }
    # npm prefixes found on PATH at install time (the SYSTEM task cannot see a user's PATH).
    if (Test-Path $ExtraRootsFile) { $roots += Get-Content $ExtraRootsFile }
    $roots | Where-Object { $_ -and (Test-Path $_) } | Sort-Object -Unique
}

function Test-FakeClaude($file) {
    # ClaudeBuddy's fake Claude App is a copy of curl, not signed by Anthropic; it is held in like Claude
    $file.Name -eq 'claude.exe' -and $file.Directory.Name -eq 'fake-claude' -and $file.Directory.Parent.Name -eq '.claudebuddy'
}

function Get-ClaudeExecutables {
    Get-SearchRoots |
        ForEach-Object { Get-ChildItem $_ -Recurse -Filter *.exe -ErrorAction SilentlyContinue } |
        Where-Object { (Test-FakeClaude $_) -or (Get-AuthenticodeSignature $_.FullName).SignerCertificate.Subject -like "*$AnthropicSignerPattern*" } |
        ForEach-Object FullName | Sort-Object -Unique
}

function Assert-Elevated {
    $principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw '需要管理员权限：请用「以管理员身份运行」打开 PowerShell 再执行。'
    }
}

function Get-GuardRules {
    # program path -> rule, for enabled outbound block rules in our group
    $rules = @{}
    foreach ($rule in Get-NetFirewallRule -Group $RuleGroup -ErrorAction SilentlyContinue) {
        $program = ($rule | Get-NetFirewallApplicationFilter).Program
        if ($rule.Enabled -eq 'True' -and $rule.Action -eq 'Block' -and $rule.Direction -eq 'Outbound') { $rules[$program] = $rule }
        else { $rules["(broken) $($rule.Name)"] = $rule }
    }
    $rules
}

function Sync-Rules {
    # Add rules for new Claude exes, remove rules whose exe is gone. Never removes a rule that is still needed.
    $wanted = @(Get-ClaudeExecutables)
    $existing = Get-GuardRules
    foreach ($program in $wanted | Where-Object { -not $existing.ContainsKey($_) }) {
        New-NetFirewallRule -Group $RuleGroup -DisplayName "claude-netguard: $program" `
            -Direction Outbound -Action Block -Profile Any -Program $program `
            -RemoteAddress $BlockedRemoteAddresses | Out-Null
        "  + $program"
    }
    foreach ($program in @($existing.Keys) | Where-Object { $wanted -notcontains $_ }) {
        $existing[$program] | Remove-NetFirewallRule
        "  - $program"
    }
    $wanted
}

function Install-SyncTask {
    # Only administrators and SYSTEM may write the script the SYSTEM task runs.
    New-Item -ItemType Directory -Force -Path $InstallDirectory | Out-Null
    icacls $InstallDirectory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null
    Copy-Item -Force $PSCommandPath $InstalledScript
    $npmRoots = Get-Command claude -All -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path (Split-Path $_.Source) 'node_modules\@anthropic-ai' } | Where-Object { Test-Path $_ } | Sort-Object -Unique
    Set-Content -Path $ExtraRootsFile -Value @($npmRoots) -Encoding UTF8

    $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$InstalledScript`" sync"
    $everyMinute = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
    $atStartup = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($everyMinute, $atStartup) `
        -Principal $principal -Settings $settings -Force | Out-Null
}

switch ($Command) {
    'install' {
        Assert-Elevated
        Install-SyncTask
        $programs = @(Sync-Rules)
        "已为 $($programs.Count) 个 Claude 程序设好出站规则：只放行回环和 198.18.0.0/15，其余拦截。"
        "每分钟自动同步一次（计划任务 $TaskName），Claude 更新后新程序会自动补上规则。"
    }
    'sync' {
        Assert-Elevated
        Sync-Rules | Out-Null
    }
    'status' {
        $problems = @()
        $disabledProfiles = Get-NetFirewallProfile | Where-Object { -not $_.Enabled } | ForEach-Object Name
        if ($disabledProfiles) { $problems += "Windows 防火墙未启用：$($disabledProfiles -join ', ')" }
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        $elevated = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        # Without administrator rights the SYSTEM task is not visible; the installed copy of this script (admin-only
        # folder, written by install alongside the task) stands in for it
        if (-not $task -and -not $elevated -and (Test-Path $InstalledScript)) { "自动同步：已安装（不是管理员，看不到任务状态）" }
        elseif (-not $task) { $problems += "没有自动同步任务 $TaskName（Claude 更新后会失去保护），请重新运行 install" }
        elseif ($task.State -eq 'Disabled') { $problems += "自动同步任务 $TaskName 被禁用了" }
        else {
            $lastRun = Get-ScheduledTaskInfo -TaskName $TaskName
            "自动同步：上次 $($lastRun.LastRunTime)，结果 $($lastRun.LastTaskResult)"
        }
        $guarded = Get-GuardRules
        "Claude 程序规则："
        foreach ($program in Get-ClaudeExecutables) {
            $ok = $guarded.ContainsKey($program)
            "  $(if ($ok) { '✓' } else { '✗' }) $program"
            if (-not $ok) { $problems += "$program 缺少规则（自动同步一分钟内会补上；急用就重新运行 install）" }
        }
        if ($problems) { "`n未受保护："; $problems | ForEach-Object { "  - $_" }; exit 1 }
        "`n已受保护：Claude 只能连本机代理和 Clash fake-ip。"
    }
    'uninstall' {
        Assert-Elevated
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        $rules = @(Get-NetFirewallRule -Group $RuleGroup -ErrorAction SilentlyContinue)
        $rules | Remove-NetFirewallRule
        Remove-Item -Recurse -Force $InstallDirectory -ErrorAction SilentlyContinue
        "已删除 $($rules.Count) 条 claude-netguard 规则和自动同步任务。"
    }
}
