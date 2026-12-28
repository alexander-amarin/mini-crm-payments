-- Міні-CRM для обліку оплат: таблиці, розрахунки та права доступу.

create schema if not exists private;

create type public.app_role as enum ('manager', 'owner');
-- «Частково оплачено» та «оплачено» тут немає навмисно: вони випливають із платежів.
create type public.invoice_state as enum ('issued', 'awaiting', 'refunded');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  role public.app_role not null default 'manager'
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 160),
  phone text check (length(phone) <= 40),
  manager_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
create index clients_manager_idx on public.clients (manager_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  client_id uuid not null references public.clients (id),
  description text not null default '' check (length(description) <= 300),
  amount numeric(12, 2) not null check (amount > 0),
  due_on date not null,
  state public.invoice_state not null default 'issued',
  refund_reason text,
  refunded_at timestamptz,
  refunded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check ((state = 'refunded') = (refunded_at is not null))
);
create index invoices_client_idx on public.invoices (client_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id),
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (id)
);
create index payments_invoice_idx on public.payments (invoice_id);

-- Допоміжні функції ---------------------------------------------------------

create function private.today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Kyiv')::date $$;

create function private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'owner'
  )
$$;

create function private.can_access_client(p_client uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() or exists (
    select 1 from public.clients
    where id = p_client and manager_id = (select auth.uid())
  )
$$;

create function private.can_access_invoice(p_invoice uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.invoices i
    where i.id = p_invoice and private.can_access_client(i.client_id)
  )
$$;

create function private.paid_total(p_invoice uuid) returns numeric
language sql volatile security definer set search_path = ''
as $$
  select coalesce(sum(amount), 0) from public.payments
  where invoice_id = p_invoice and voided_at is null
$$;

-- Суму рахунку не можна зробити меншою за вже внесені платежі.
create function private.check_invoice_amount() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.amount < private.paid_total(new.id) then
    raise exception 'Сума рахунку не може бути меншою за вже сплачену';
  end if;
  return new;
end $$;

create trigger invoices_check_amount
before update of amount on public.invoices
for each row execute function private.check_invoice_amount();

-- Операції з грошима --------------------------------------------------------

create function public.add_payment(p_invoice uuid, p_amount numeric, p_paid_on date)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_invoice public.invoices;
  v_balance numeric;
  v_id uuid;
begin
  if not private.can_access_invoice(p_invoice) then
    raise exception 'Рахунок не знайдено';
  end if;

  -- Блокування рядка: два одночасні платежі виконуються по черзі.
  select * into v_invoice from public.invoices where id = p_invoice for update;

  if v_invoice.state = 'refunded' then
    raise exception 'За рахунком оформлено повернення, платежі закрито';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Вкажіть суму більше нуля, не більше двох знаків після коми';
  end if;
  if p_paid_on is null or p_paid_on > private.today() then
    raise exception 'Дата платежу не може бути в майбутньому';
  end if;

  v_balance := v_invoice.amount - private.paid_total(p_invoice);
  if p_amount > v_balance then
    raise exception 'Сума більша за залишок (% ₴)', replace(v_balance::text, '.', ',');
  end if;

  insert into public.payments (invoice_id, amount, paid_on, created_by)
  values (p_invoice, p_amount, p_paid_on, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create function public.void_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_invoice uuid;
  v_state public.invoice_state;
begin
  select invoice_id into v_invoice from public.payments where id = p_payment;
  if v_invoice is null or not private.can_access_invoice(v_invoice) then
    raise exception 'Платіж не знайдено';
  end if;

  select state into v_state from public.invoices where id = v_invoice for update;
  if v_state = 'refunded' then
    raise exception 'За рахунком оформлено повернення, платежі закрито';
  end if;

  update public.payments
  set voided_at = now(), voided_by = (select auth.uid())
  where id = p_payment and voided_at is null;
  if not found then
    raise exception 'Платіж уже скасовано';
  end if;
end $$;

create function public.refund_invoice(p_invoice uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.invoice_state;
begin
  if not private.is_owner() then
    raise exception 'Повернення може оформити тільки власник';
  end if;

  select state into v_state from public.invoices where id = p_invoice for update;
  if not found then
    raise exception 'Рахунок не знайдено';
  end if;
  if v_state = 'refunded' then
    raise exception 'Повернення вже оформлено';
  end if;
  if private.paid_total(p_invoice) = 0 then
    raise exception 'За рахунком немає оплат, повертати нічого';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Вкажіть причину повернення';
  end if;

  update public.invoices
  set state = 'refunded', refund_reason = left(trim(p_reason), 300),
      refunded_at = now(), refunded_by = (select auth.uid())
  where id = p_invoice;
end $$;

-- Єдине місце, де рахуються залишок, статус і прострочка ----------------------

create view public.invoice_overview with (security_invoker = true) as
select
  i.id, i.number, i.client_id, i.description, i.amount, i.due_on, i.created_at,
  i.refund_reason, i.refunded_at,
  c.name as client_name, c.phone as client_phone,
  c.manager_id, m.full_name as manager_name,
  p.paid,
  b.balance,
  case
    when i.state = 'refunded' then 'refunded'
    when b.balance = 0 then 'paid'
    when p.paid > 0 then 'partial'
    else i.state::text
  end as status,
  case
    when b.balance > 0 then greatest(0, private.today() - i.due_on)
    else 0
  end as days_overdue
from public.invoices i
join public.clients c on c.id = i.client_id
left join public.profiles m on m.id = c.manager_id
cross join lateral (
  select coalesce(sum(amount), 0)::numeric(12, 2) as paid
  from public.payments where invoice_id = i.id and voided_at is null
) p
cross join lateral (
  select (case when i.state = 'refunded' then 0 else i.amount - p.paid end)::numeric(12, 2) as balance
) b;

-- Права доступу ---------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_owner()));

create policy clients_read on public.clients for select to authenticated
  using (manager_id = (select auth.uid()) or (select private.is_owner()));
create policy clients_insert on public.clients for insert to authenticated
  with check (manager_id = (select auth.uid()) or (select private.is_owner()));
create policy clients_update on public.clients for update to authenticated
  using (manager_id = (select auth.uid()) or (select private.is_owner()))
  with check (manager_id = (select auth.uid()) or (select private.is_owner()));

create policy invoices_read on public.invoices for select to authenticated
  using (private.can_access_client(client_id));
create policy invoices_insert on public.invoices for insert to authenticated
  with check (state <> 'refunded' and private.can_access_client(client_id));
create policy invoices_update on public.invoices for update to authenticated
  using (state <> 'refunded' and private.can_access_client(client_id))
  with check (state <> 'refunded' and private.can_access_client(client_id));

create policy payments_read on public.payments for select to authenticated
  using (private.can_access_invoice(invoice_id));

-- Спершу забираємо все, потім видаємо лише потрібне.
revoke all on public.profiles, public.clients, public.invoices, public.payments,
  public.invoice_overview from public, anon, authenticated;

grant select on public.profiles, public.clients, public.invoices, public.payments,
  public.invoice_overview to authenticated;
grant insert (name, phone, manager_id), update (name, phone, manager_id)
  on public.clients to authenticated;
grant insert (client_id, description, amount, due_on, state),
  update (description, amount, due_on, state)
  on public.invoices to authenticated;
grant all on public.profiles, public.clients, public.invoices, public.payments,
  public.invoice_overview to service_role;

revoke all on function public.add_payment(uuid, numeric, date),
  public.void_payment(uuid), public.refund_invoice(uuid, text) from public, anon;
grant execute on function public.add_payment(uuid, numeric, date),
  public.void_payment(uuid), public.refund_invoice(uuid, text) to authenticated;

grant usage on schema private to authenticated, service_role;
revoke all on all functions in schema private from public;
grant execute on function private.today(), private.is_owner(),
  private.can_access_client(uuid), private.can_access_invoice(uuid)
  to authenticated, service_role;
