# Brieflist 가입 승인제 설정. Supabase 주소와 키를 이 창에서 직접 입력하면 Vercel 환경 변수에 저장하고 다시 배포한다.
# 키는 화면에 보이지 않고, 파일이나 GitHub에 남지 않는다. Claude에게도 전달되지 않는다.
# 주의: 이 설정을 켜면 아이디/비밀번호 방식(APP_USERS)은 더 이상 쓰이지 않고, Supabase 계정으로만 로그인한다.
$ErrorActionPreference = 'Continue'
Set-Location (Join-Path $PSScriptRoot '..')
$utf8 = [Text.UTF8Encoding]::new($false)

function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}
function Set-Env($name, $value, $sensitive) {
  $tmp = Join-Path $env:TEMP "bl-$name.txt"
  [IO.File]::WriteAllText($tmp, $value, $utf8)
  $flag = if ($sensitive) { '--sensitive' } else { '--no-sensitive' }
  cmd /c "npx --yes vercel@latest env add $name --environment production $flag --force --yes < `"$tmp`" 2>&1" | Select-String -Pattern 'Overrode|Added|Error|error' | ForEach-Object { "$name : " + $_.Line.Trim() }
  Remove-Item $tmp -Force
}

$url = (Read-Host 'Supabase Project URL (https://....supabase.co)').Trim().TrimEnd('/')
if ($url -notmatch '^https://[a-z0-9]+\.supabase\.co$') { throw 'Project URL 형식이 아닙니다. https://xxxx.supabase.co 형태여야 합니다.' }
$anon = Read-Secret 'anon (public) key'
$service = Read-Secret 'service_role key (절대 공유 금지)'
if ($anon.Length -lt 40 -or $service.Length -lt 40) { throw '키가 너무 짧습니다. 전체를 복사했는지 확인하세요.' }
if ($anon -eq $service) { throw 'anon 키와 service_role 키가 같습니다. 서로 다른 키를 넣어야 합니다.' }
$admin = (Read-Host '관리자로 쓸 이메일 (Supabase에 미리 만든 계정)').Trim()
if ($admin -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { throw '이메일 형식이 아닙니다.' }

Set-Env 'VITE_SUPABASE_URL' $url $false
Set-Env 'VITE_SUPABASE_ANON_KEY' $anon $false
Set-Env 'SUPABASE_SERVICE_ROLE_KEY' $service $true
Set-Env 'APP_ADMINS' $admin $false
cmd /c "npx --yes vercel@latest --prod --yes 2>&1" | Select-String -Pattern 'readyState|Aliased|Error' | ForEach-Object { $_.Line.Trim() }
Write-Host ''
Write-Host '끝났습니다. https://brieflist-ten.vercel.app 에서 관리자 이메일로 로그인해 보세요.'
