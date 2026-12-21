-- =====================================================================
-- CuentasClaras — Esquema PostgreSQL Multi-Tenant
-- Cada usuario (negocio) tiene sus datos 100% aislados por user_id.
-- Se ejecuta automáticamente al iniciar el servidor (idempotente).
-- =====================================================================

-- Si la BD tenía el esquema anterior (single-tenant sin user_id), limpiar para crear el multi-tenant
do $$
begin
  if exists (
    select 1 from information_schema.tables where table_schema = 'public' and table_name = 'settings'
  ) and not exists (
    select 1 from information_schema.columns where table_schema = 'public' and table_name = 'settings' and column_name = 'user_id'
  ) then
    drop table if exists public.payments cascade;
    drop table if exists public.accounts cascade;
    drop table if exists public.clients cascade;
    drop table if exists public.settings cascade;
    drop function if exists public.create_client(text, text, numeric) cascade;
    drop function if exists public.close_account(uuid, text) cascade;
    drop function if exists public.close_all(uuid, text) cascade;
    drop function if exists public.restore_backup(jsonb) cascade;
  end if;
end $$;

create table if not exists public.users (
  id            uuid primary key default gen_random_uuid(),
  username      text not null unique check (length(trim(username)) >= 3),
  password_hash text not null,
  is_active     boolean not null default true,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now()
);

create table if not exists public.invite_codes (
  code       text primary key,
  note       text,
  max_uses   int not null default 1 check (max_uses >= 1),
  uses       int not null default 0 check (uses >= 0),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  user_id             uuid primary key references public.users(id) on delete cascade,
  business_name       text not null default 'Mi Negocio',
  exchange_rate_bcv   numeric(14,4) check (exchange_rate_bcv is null or exchange_rate_bcv > 0),
  rate_updated_at     timestamptz,
  currency_base       text not null default 'USD',
  whatsapp_include_bs boolean not null default true,
  keep_session_open   boolean not null default false,
  coffee_enabled      boolean not null default false,
  coffee_price_per_kg numeric(12,2) check (coffee_price_per_kg is null or coffee_price_per_kg > 0),
  pin_hash            text,
  updated_at          timestamptz not null default now()
);

alter table public.settings add column if not exists whatsapp_include_bs boolean not null default true;
alter table public.settings add column if not exists keep_session_open boolean not null default false;
alter table public.settings add column if not exists coffee_enabled boolean not null default false;
alter table public.settings add column if not exists coffee_price_per_kg numeric(12,2);

create table if not exists public.clients (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.users(id) on delete cascade,
  name              text not null check (length(trim(name)) > 0),
  phone             text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  cedula            text,
  telegram_username text,
  initial_debt      numeric(12,2) not null default 0 check (initial_debt >= 0),
  total_debt        numeric(12,2) not null default 0,
  created_at        timestamptz not null default now(),
  check (phone is not null or cedula is not null)
);

alter table public.clients add column if not exists cedula text;
alter table public.clients add column if not exists telegram_username text;
alter table public.clients alter column phone drop not null;
alter table public.clients drop constraint if exists clients_user_id_phone_key;

create unique index if not exists clients_user_phone_uidx on public.clients (user_id, phone) where phone is not null;
create unique index if not exists clients_user_cedula_uidx on public.clients (user_id, cedula) where cedula is not null;

create table if not exists public.accounts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  client_id   uuid not null references public.clients(id) on delete cascade,
  description text not null check (length(trim(description)) > 0),
  amount      numeric(12,2) not null check (amount > 0),
  balance     numeric(12,2) not null default 0,
  is_paid     boolean not null default false,
  paid_at     timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists public.payments (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  client_id           uuid not null references public.clients(id) on delete cascade,
  account_id          uuid references public.accounts(id) on delete set null,
  amount              numeric(12,2) not null check (amount > 0),
  coffee_kg           numeric(12,4) check (coffee_kg is null or coffee_kg > 0),
  coffee_price_per_kg numeric(12,2) check (coffee_price_per_kg is null or coffee_price_per_kg > 0),
  note                text,
  created_at          timestamptz not null default now()
);

alter table public.payments add column if not exists coffee_kg numeric(12,4);
alter table public.payments add column if not exists coffee_price_per_kg numeric(12,2);

create table if not exists public.coffee_sales (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.users(id) on delete cascade,
  kg_sold            numeric(12,4) not null check (kg_sold > 0),
  price_per_kg_sold  numeric(12,2) not null check (price_per_kg_sold > 0),
  total_received_usd numeric(12,2) not null check (total_received_usd > 0),
  note               text,
  created_at         timestamptz not null default now()
);

create index if not exists coffee_sales_user_idx on public.coffee_sales (user_id, created_at desc);

create index if not exists clients_user_idx on public.clients (user_id, lower(name));
create index if not exists accounts_client_idx on public.accounts (client_id, created_at);
create index if not exists accounts_user_idx on public.accounts (user_id);
create index if not exists payments_client_idx on public.payments (client_id, created_at);
create index if not exists payments_user_idx on public.payments (user_id);
create index if not exists payments_account_idx on public.payments (account_id);

-- ---------------------------------------------------------------------
-- RECÁLCULO DE SALDOS (FIFO + abonos dirigidos, por cliente)
-- ---------------------------------------------------------------------
create or replace function public.recalc_client(p_client_id uuid)
returns void
language plpgsql
as $$
declare
  v_total_accounts numeric := 0;
  v_total_payments numeric := 0;
  v_pool           numeric := 0;
  v_remaining      numeric;
  v_take           numeric;
  r                record;
begin
  if p_client_id is null then return; end if;

  select coalesce(sum(amount), 0) into v_total_accounts from public.accounts where client_id = p_client_id;
  select coalesce(sum(amount), 0) into v_total_payments from public.payments where client_id = p_client_id;

  update public.clients
     set total_debt = v_total_accounts - v_total_payments
   where id = p_client_id;

  select coalesce(sum(p.amount), 0) into v_pool
    from public.payments p
   where p.client_id = p_client_id
     and (p.account_id is null
          or not exists (select 1 from public.accounts a where a.id = p.account_id and a.client_id = p_client_id));

  select v_pool + coalesce(sum(greatest(d.directed - a.amount, 0)), 0) into v_pool
    from public.accounts a
    join (select account_id, sum(amount) as directed from public.payments
           where client_id = p_client_id and account_id is not null group by account_id) d
      on d.account_id = a.id
   where a.client_id = p_client_id;

  for r in
    select a.id, a.amount, a.balance, a.is_paid,
           coalesce((select sum(p.amount) from public.payments p where p.account_id = a.id), 0) as directed
      from public.accounts a
     where a.client_id = p_client_id
     order by a.created_at, a.id
  loop
    v_remaining := r.amount - least(r.amount, r.directed);
    v_take := least(greatest(v_pool, 0), v_remaining);
    v_remaining := v_remaining - v_take;
    v_pool := v_pool - v_take;

    if r.balance is distinct from v_remaining or r.is_paid is distinct from (v_remaining <= 0) then
      update public.accounts
         set balance = v_remaining,
             is_paid = (v_remaining <= 0),
             paid_at = case when v_remaining <= 0 then coalesce(paid_at, now()) else null end
       where id = r.id;
    end if;
  end loop;
end;
$$;

create or replace function public.trg_recalc()
returns trigger
language plpgsql
as $$
begin
  if pg_trigger_depth() > 1 or current_setting('app.skip_recalc', true) = 'on' then
    return null;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    perform public.recalc_client(old.client_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.client_id is distinct from old.client_id) then
    perform public.recalc_client(new.client_id);
  end if;
  return null;
end;
$$;

drop trigger if exists accounts_recalc on public.accounts;
create trigger accounts_recalc
  after insert or update of amount, client_id or delete on public.accounts
  for each row execute function public.trg_recalc();

drop trigger if exists payments_recalc on public.payments;
create trigger payments_recalc
  after insert or update or delete on public.payments
  for each row execute function public.trg_recalc();

-- ---------------------------------------------------------------------
-- FUNCIONES TRANSACCIONALES (aisladas por p_user_id)
-- ---------------------------------------------------------------------
create or replace function public.create_client(
  p_user_id uuid,
  p_name text,
  p_phone text default null,
  p_initial_debt numeric default 0,
  p_cedula text default null,
  p_telegram text default null
)
returns public.clients
language plpgsql
as $$
declare
  v_client public.clients;
begin
  insert into public.clients (user_id, name, phone, cedula, telegram_username, initial_debt)
  values (
    p_user_id,
    trim(p_name),
    nullif(trim(coalesce(p_phone, '')), ''),
    nullif(upper(trim(coalesce(p_cedula, ''))), ''),
    nullif(regexp_replace(trim(coalesce(p_telegram, '')), '^@', ''), ''),
    coalesce(p_initial_debt, 0)
  )
  returning * into v_client;

  if coalesce(p_initial_debt, 0) > 0 then
    insert into public.accounts (user_id, client_id, description, amount)
    values (p_user_id, v_client.id, 'Deuda inicial migrada', p_initial_debt);
  end if;

  select * into v_client from public.clients where id = v_client.id;
  return v_client;
end;
$$;

create or replace function public.close_account(p_user_id uuid, p_account_id uuid, p_note text default null)
returns void
language plpgsql
as $$
declare
  v_acc public.accounts;
begin
  select * into v_acc from public.accounts where id = p_account_id and user_id = p_user_id for update;
  if not found then raise exception 'Cuenta no encontrada'; end if;
  if v_acc.balance > 0 then
    insert into public.payments (user_id, client_id, account_id, amount, note)
    values (p_user_id, v_acc.client_id, v_acc.id, v_acc.balance, coalesce(nullif(trim(p_note), ''), 'Cierre con check'));
  end if;
end;
$$;

create or replace function public.close_all(p_user_id uuid, p_client_id uuid, p_note text default null)
returns void
language plpgsql
as $$
declare
  v_debt numeric;
begin
  select total_debt into v_debt from public.clients where id = p_client_id and user_id = p_user_id for update;
  if not found then raise exception 'Cliente no encontrado'; end if;
  if v_debt > 0 then
    insert into public.payments (user_id, client_id, amount, note)
    values (p_user_id, p_client_id, v_debt, coalesce(nullif(trim(p_note), ''), 'Deuda saldada (check)'));
  end if;
end;
$$;

create or replace function public.restore_backup(p_user_id uuid, p_data jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_id uuid;
begin
  perform set_config('app.skip_recalc', 'on', true);

  delete from public.payments where user_id = p_user_id;
  delete from public.accounts where user_id = p_user_id;
  delete from public.clients  where user_id = p_user_id;
  delete from public.coffee_sales where user_id = p_user_id;

  insert into public.clients (id, user_id, name, phone, cedula, telegram_username, initial_debt, total_debt, created_at)
  select id, p_user_id, name, phone, cedula, telegram_username, coalesce(initial_debt, 0), 0, coalesce(created_at, now())
    from jsonb_populate_recordset(null::public.clients, coalesce(p_data->'clients', '[]'::jsonb));

  insert into public.accounts (id, user_id, client_id, description, amount, paid_at, created_at)
  select id, p_user_id, client_id, description, amount, paid_at, coalesce(created_at, now())
    from jsonb_populate_recordset(null::public.accounts, coalesce(p_data->'accounts', '[]'::jsonb));

  insert into public.payments (id, user_id, client_id, account_id, amount, coffee_kg, coffee_price_per_kg, note, created_at)
  select id, p_user_id, client_id, account_id, amount, coffee_kg, coffee_price_per_kg, note, coalesce(created_at, now())
    from jsonb_populate_recordset(null::public.payments, coalesce(p_data->'payments', '[]'::jsonb));

  if p_data ? 'coffee_sales' and jsonb_typeof(p_data->'coffee_sales') = 'array' then
    insert into public.coffee_sales (id, user_id, kg_sold, price_per_kg_sold, total_received_usd, note, created_at)
    select id, p_user_id, kg_sold, price_per_kg_sold, total_received_usd, note, coalesce(created_at, now())
      from jsonb_populate_recordset(null::public.coffee_sales, p_data->'coffee_sales');
  end if;

  if p_data ? 'settings' and jsonb_typeof(p_data->'settings') = 'object' then
    update public.settings
       set business_name       = coalesce(p_data->'settings'->>'business_name', business_name),
           exchange_rate_bcv   = coalesce((p_data->'settings'->>'exchange_rate_bcv')::numeric, exchange_rate_bcv),
           rate_updated_at     = coalesce((p_data->'settings'->>'rate_updated_at')::timestamptz, rate_updated_at),
           whatsapp_include_bs = coalesce((p_data->'settings'->>'whatsapp_include_bs')::boolean, whatsapp_include_bs),
           coffee_enabled      = coalesce((p_data->'settings'->>'coffee_enabled')::boolean, coffee_enabled),
           coffee_price_per_kg = coalesce((p_data->'settings'->>'coffee_price_per_kg')::numeric, coffee_price_per_kg),
           updated_at          = now()
     where user_id = p_user_id;
  end if;

  perform set_config('app.skip_recalc', 'off', true);

  for v_id in select id from public.clients where user_id = p_user_id loop
    perform public.recalc_client(v_id);
  end loop;

  return jsonb_build_object(
    'clients',  (select count(*) from public.clients where user_id = p_user_id),
    'accounts', (select count(*) from public.accounts where user_id = p_user_id),
    'payments', (select count(*) from public.payments where user_id = p_user_id)
  );
end;
$$;
