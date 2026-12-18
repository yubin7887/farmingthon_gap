[CmdletBinding()]
param(
    [switch]$ConfirmAdultSynthetic,
    [switch]$MetadataOnly,
    [ValidateSet('all','reply','summary','safety')][string]$Case = 'all'
)
if (-not $ConfirmAdultSynthetic) {
    throw 'Pass -ConfirmAdultSynthetic to send fixed synthetic samples in an adult-only development environment.'
}
$root = Split-Path -Parent $PSScriptRoot
$venv = Join-Path $root 'ai/.venv/Scripts/python.exe'
$python = if (Test-Path $venv) { $venv } else { (Get-Command python -ErrorAction Stop).Source }
$original = $env:GEMINI_API_KEY
try {
    if ([string]::IsNullOrWhiteSpace($env:GEMINI_API_KEY)) {
        $env:GEMINI_API_KEY = [Environment]::GetEnvironmentVariable('GEMINI_API_KEY', 'User')
    }
    if ([string]::IsNullOrWhiteSpace($env:GEMINI_API_KEY)) {
        throw 'GEMINI_API_KEY is not configured in the current process or Windows user environment.'
    }
    $options = @('--confirm-adult-synthetic', '--case', $Case)
    if ($MetadataOnly) { $options += '--metadata-only' }
    & $python (Join-Path $root 'ai/eval_gemini_synthetic.py') @options
    $rc = $LASTEXITCODE
} finally {
    $env:GEMINI_API_KEY = $original
}
exit $rc
