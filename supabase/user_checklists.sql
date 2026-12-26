-- 체크첩 사용자별 카테고리·항목·챙길 목록·달력 기록 클라우드 동기화 테이블
-- Supabase Dashboard -> SQL Editor 에 붙여넣고 실행하세요.

create table if not exists public.user_checklists (
  owner_email text primary key,
  state_json jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_checklists_updated
  on public.user_checklists (updated_at desc);

alter table public.user_checklists enable row level security;

-- 본인 이메일 소유 데이터만 조회
create policy "user_checklists_select_owner"
  on public.user_checklists for select
  using (lower(auth.jwt() ->> 'email') = lower(owner_email));

-- 본인 이메일 소유 데이터만 추가
create policy "user_checklists_insert_owner"
  on public.user_checklists for insert
  with check (lower(auth.jwt() ->> 'email') = lower(owner_email));

-- 본인 이메일 소유 데이터만 수정
create policy "user_checklists_update_owner"
  on public.user_checklists for update
  using (lower(auth.jwt() ->> 'email') = lower(owner_email))
  with check (lower(auth.jwt() ->> 'email') = lower(owner_email));

-- 본인 이메일 소유 데이터만 삭제
create policy "user_checklists_delete_owner"
  on public.user_checklists for delete
  using (lower(auth.jwt() ->> 'email') = lower(owner_email));
