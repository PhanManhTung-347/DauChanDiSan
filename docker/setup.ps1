param([switch]$Sandbox, [string]$CredentialFile = $env:GOOGLE_APPLICATION_CREDENTIALS)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$path = Join-Path $root $(if ($Sandbox) {'.env.test'} else {'.env'})
if (Test-Path $path) {throw "$path exists. Keep existing passwords for persistent SQL volumes."}
function Key {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    'Aa9!' + [BitConverter]::ToString($bytes).Replace('-','')
}
$lines = @("MSSQL_SA_PASSWORD=$(Key)", "DB_APP_PASSWORD=$(Key)", "AI_INTERNAL_KEY=$(Key)", "REGISTRATION_OTP_SECRET=$(Key)")
if ($Sandbox) {
    $lines += 'WEB_PORT=8181','WEB_NETWORK=172.29.62.0/28','FIREBASE_CREDENTIALS_FILE=./docker/auth/firebase.json','VITE_FIREBASE_PROJECT_ID=demo-dcds','VITE_FIREBASE_API_KEY=demo-only','VITE_FIREBASE_AUTH_DOMAIN=demo-dcds.firebaseapp.com','VITE_FIREBASE_APP_ID=demo-only'
} else {
    $file = (Get-Item -LiteralPath $CredentialFile).FullName
    $project = (Get-Content -Raw -LiteralPath $file | ConvertFrom-Json).project_id
    $web = Get-Content (Join-Path $root 'frontend/.env') | Where-Object {$_ -match '^VITE_FIREBASE_(API_KEY|AUTH_DOMAIN|PROJECT_ID|APP_ID)='}
    if (!$project -or $web -notcontains "VITE_FIREBASE_PROJECT_ID=$project") {throw 'Firebase project mismatch.'}
    $lines += $web
    $lines += "FIREBASE_CREDENTIALS_FILE='$($file.Replace('\','/'))'", "FIREBASE_STORAGE_BUCKET=$project.appspot.com", 'WEB_PORT=80'
}
[IO.File]::WriteAllLines($path, [string[]]$lines, [Text.UTF8Encoding]::new($false))
