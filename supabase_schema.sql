-- Выполните в SQL Editor вашего проекта Supabase. Повторный запуск безопасен.
-- Существующие расписания не удаляются.
create table if not exists public.school_schedules (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default clock_timestamp()
);

-- Время версии выставляет сервер. Это позволяет проверять одновременные записи
-- и не зависит от неверных часов на телефоне или компьютере.
create or replace function public.school_schedule_set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
drop trigger if exists school_schedule_updated_at on public.school_schedules;
create trigger school_schedule_updated_at
before update on public.school_schedules
for each row execute function public.school_schedule_set_updated_at();

alter table public.school_schedules enable row level security;
drop policy if exists "read own schedule" on public.school_schedules;
drop policy if exists "insert own schedule" on public.school_schedules;
drop policy if exists "update own schedule" on public.school_schedules;
create policy "read own schedule" on public.school_schedules for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own schedule" on public.school_schedules for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own schedule" on public.school_schedules for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.school_schedules from anon;
grant select, insert, update on public.school_schedules to authenticated;
