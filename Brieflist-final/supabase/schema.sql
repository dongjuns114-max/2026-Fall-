-- Supabase SQL Editor에 이 파일 전체를 붙여넣고 한 번 실행한다.
-- 모든 표는 행 수준 보안(RLS)으로, 로그인한 본인의 행만 읽고 쓸 수 있다.

create table public.reports (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  confirmed_at timestamptz not null,
  data jsonb not null,           -- 제목·매체·링크·시각·순서·메모. 기사 본문은 저장하지 않는다.
  check (pg_column_size(data) < 200000)
);
alter table public.reports enable row level security;
create policy "own reports read" on public.reports for select using (auth.uid() = user_id);
create policy "own reports insert" on public.reports for insert with check (auth.uid() = user_id);
create policy "own reports delete" on public.reports for delete using (auth.uid() = user_id);

-- 접속 기록. 서버의 전용 키만 읽고 쓰므로 정책을 만들지 않는다(로그인한 사용자에게는 보이지 않는다).
create table public.access_log (
  id bigint generated always as identity primary key,
  t timestamptz not null default now(),
  username text not null,
  action text not null,
  detail text
);
alter table public.access_log enable row level security;

create table public.workspaces (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  feeds jsonb not null default '[]',
  check (pg_column_size(feeds) < 50000)
);
alter table public.workspaces enable row level security;
create policy "own workspace" on public.workspaces for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
