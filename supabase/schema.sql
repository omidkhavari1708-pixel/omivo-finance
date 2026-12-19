-- Dedicated Supabase project for one OMIVO workshop. Run once as project administrator.
begin;
create table public.omivo_members (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('employer','staff')),
  name text not null check (length(btrim(name)) between 1 and 100),
  department text not null check (length(btrim(department)) between 1 and 100)
);
create unique index omivo_one_employer on public.omivo_members (role) where role = 'employer';
create table public.omivo_transactions (
  id bigint generated always as identity primary key,
  client_id uuid not null,
  author uuid not null default auth.uid() references auth.users,
  kind text not null check (kind in ('deposit','expense','refund','return')),
  amount bigint not null check (amount between 1 and 999999999999),
  occurred_on date not null,
  purpose text not null check (length(btrim(purpose)) between 1 and 240),
  merchant text not null check (length(btrim(merchant)) between 1 and 160),
  receipt text check (receipt is null or (
    length(receipt) <= 2100000 and
    receipt ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
  )),
  has_receipt boolean generated always as (receipt is not null) stored,
  created_at timestamptz not null default now(),
  unique(author,client_id)
);
alter table public.omivo_members enable row level security;
alter table public.omivo_transactions enable row level security;
revoke all on public.omivo_members, public.omivo_transactions from public, anon, authenticated;
grant select on public.omivo_members, public.omivo_transactions to authenticated;
grant insert (client_id,kind,amount,occurred_on,purpose,merchant,receipt) on public.omivo_transactions to authenticated;
create policy member_read on public.omivo_members for select to authenticated using (id = (select auth.uid()));
create function public.omivo_read_members()
returns table(id uuid,name text,department text) language sql stable security definer set search_path = ''
as $$
  select m.id,m.name,m.department from public.omivo_members m
  where m.id = (select auth.uid()) or exists (
    select 1 from public.omivo_members a where a.id = (select auth.uid()) and a.role = 'employer'
  )
$$;
revoke all on function public.omivo_read_members() from public, anon;
grant execute on function public.omivo_read_members() to authenticated;
create policy transaction_read on public.omivo_transactions for select to authenticated using (
  exists (select 1 from public.omivo_members m where m.id = (select auth.uid())
    and (m.role = 'employer' or author = (select auth.uid())))
);
create policy transaction_insert on public.omivo_transactions for insert to authenticated with check (
  author = (select auth.uid())
  and exists (select 1 from public.omivo_members m where m.id = (select auth.uid()) and m.role = 'staff')
);
commit;
