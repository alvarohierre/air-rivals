create table public.air_rivals_crystal_wallets (
  user_id uuid not null references auth.users(id) on delete cascade,
  livemode boolean not null,
  balance bigint not null default 0 check (balance >= 0),
  primary key (user_id, livemode)
);
create table public.air_rivals_crystal_payments (
  checkout_session_id text primary key check (checkout_session_id ~ '^cs_[A-Za-z0-9_]+$'),
  user_id uuid not null,
  livemode boolean not null,
  sku text not null,
  amount_eur_cents integer not null check (amount_eur_cents > 0),
  crystals integer not null check (crystals > 0),
  credited_at timestamptz not null default now()
);
alter table public.air_rivals_crystal_wallets enable row level security;
alter table public.air_rivals_crystal_payments enable row level security;
revoke all on public.air_rivals_crystal_wallets, public.air_rivals_crystal_payments from public, anon, authenticated;
grant select on public.air_rivals_crystal_wallets to authenticated;
grant all on public.air_rivals_crystal_wallets, public.air_rivals_crystal_payments to service_role;
create policy crystal_wallet_read_own on public.air_rivals_crystal_wallets for select to authenticated using ((select auth.uid()) = user_id);
create function public.credit_air_rivals_crystals(p_session text, p_user uuid, p_live boolean, p_sku text, p_amount integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare quantity integer; expected integer; inserted text;
begin
  case p_sku
    when 'crystals_50' then quantity := 50; expected := 99;
    when 'crystals_200' then quantity := 200; expected := 299;
    when 'crystals_500' then quantity := 500; expected := 499;
    else raise exception 'Unknown SKU';
  end case;
  if p_amount is distinct from expected or p_user is null or p_live is null or p_session is null then
    raise exception 'Invalid payment';
  end if;
  insert into public.air_rivals_crystal_payments(checkout_session_id,user_id,livemode,sku,amount_eur_cents,crystals)
    values(p_session,p_user,p_live,p_sku,p_amount,quantity)
    on conflict (checkout_session_id) do nothing returning checkout_session_id into inserted;
  if inserted is null then
    if not exists (select 1 from public.air_rivals_crystal_payments where checkout_session_id=p_session
       and user_id=p_user and livemode=p_live and sku=p_sku and amount_eur_cents=p_amount) then
      raise exception 'Conflicting payment';
    end if;
    return false;
  end if;
  insert into public.air_rivals_crystal_wallets(user_id,livemode,balance) values(p_user,p_live,quantity)
    on conflict (user_id,livemode) do update set balance=public.air_rivals_crystal_wallets.balance+excluded.balance;
  return true;
end;
$$;
revoke all on function public.credit_air_rivals_crystals(text,uuid,boolean,text,integer) from public, anon, authenticated;
grant execute on function public.credit_air_rivals_crystals(text,uuid,boolean,text,integer) to service_role;