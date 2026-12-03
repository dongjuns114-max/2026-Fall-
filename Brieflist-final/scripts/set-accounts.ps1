# Brieflist 계정 설정. 아이디와 비밀번호를 이 창에서 직접 입력하면 Vercel 환경 변수(APP_USERS, APP_ADMINS)에 저장하고 다시 배포한다.
# 입력한 비밀번호는 화면에 보이지 않고, 파일이나 GitHub에 남지 않는다. Claude에게도 전달되지 않는다.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$OutputEncoding = [Text.UTF8Encoding]::new($false)

function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}

$users = [ordered]@{}
Write-Host ''
Write-Host '계정을 한 명씩 만듭니다. 아이디는 영문·숫자·한글, 비밀번호는 8자 이상입니다. 다 만들었으면 아이디 칸을 비우고 Enter를 누르세요.'
while ($true) {
  $id = (Read-Host '아이디 (끝내려면 그냥 Enter)').Trim()
  if (-not $id) { break }
  if ($id -notmatch '^[\p{L}\p{N}_.@-]{1,30}$') { Write-Host '  아이디는 30자 이내의 글자·숫자와 _ . @ - 만 쓸 수 있습니다.'; continue }
  if ($users.Contains($id)) { Write-Host '  이미 입력한 아이디입니다.'; continue }
  $pw = Read-Secret "  $id 의 비밀번호 (8자 이상)"
  if ($pw.Length -lt 8) { Write-Host '  비밀번호가 8자보다 짧습니다. 다시 입력하세요.'; continue }
  if ($pw -ne (Read-Secret '  한 번 더 입력')) { Write-Host '  두 번 입력한 값이 다릅니다. 처음부터 다시 하세요.'; continue }
  $users[$id] = $pw
  Write-Host "  $id 계정을 담았습니다."
}
if ($users.Count -eq 0) { Write-Host '만든 계정이 없어 아무것도 바꾸지 않았습니다.'; return }

$admins = (Read-Host "관리자로 쓸 아이디 (쉼표로 구분, 목록: $($users.Keys -join ', '))").Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ }
foreach ($a in $admins) { if (-not $users.Contains($a)) { throw "관리자 '$a' 는 위에서 만든 아이디가 아닙니다." } }
if (-not $admins) { throw '관리자를 한 명 이상 정해 주세요.' }

Write-Host ''
Write-Host "계정 $($users.Count)개(관리자: $($admins -join ', '))를 Vercel에 저장하고 다시 배포합니다."
$json = $users | ConvertTo-Json -Compress
$json | npx --yes vercel@latest env add APP_USERS --environment production --sensitive --force --yes
if ($LASTEXITCODE -ne 0) { throw 'APP_USERS 저장에 실패했습니다.' }
($admins -join ',') | npx --yes vercel@latest env add APP_ADMINS --environment production --force --yes
if ($LASTEXITCODE -ne 0) { throw 'APP_ADMINS 저장에 실패했습니다.' }
# 계정이 있으면 예전 공용 비밀번호는 쓰이지 않는다. 다른 곳과 같은 비밀번호를 썼다면 지워 두는 편이 안전하다.
if ((Read-Host '예전 공용 비밀번호(APP_PASSWORD)를 Vercel에서 삭제할까요? (Y/N)') -match '^[Yy]') {
  npx --yes vercel@latest env rm APP_PASSWORD production --yes
  if ($LASTEXITCODE -ne 0) { Write-Host '삭제하지 못했습니다. 이미 없거나 이름이 다를 수 있으니 Vercel 화면에서 확인하세요.' }
}
npx --yes vercel@latest --prod --yes
if ($LASTEXITCODE -ne 0) { throw '배포에 실패했습니다.' }
Write-Host ''
Write-Host '끝났습니다. https://brieflist-ten.vercel.app 에서 새 아이디로 로그인해 보세요.'
