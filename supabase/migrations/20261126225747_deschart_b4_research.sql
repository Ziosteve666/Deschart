create function deschart_accounts.valid_preferences(value jsonb) returns boolean
language sql immutable set search_path = '' as $$
    select case when jsonb_typeof(value) <> 'object' then false else
        not exists (
            select 1 from jsonb_each(value) as item(key, val)
            where case
                when key in ('compactMode', 'showMa20ByDefault', 'showMa50ByDefault', 'showVolumeByDefault',
                             'showRsiByDefault', 'showStochasticByDefault', 'showTradeOverlaysByDefault')
                    then jsonb_typeof(val) <> 'boolean'
                when key = 'defaultPlannerScenario' then val not in ('"BOW"'::jsonb, '"BOB"'::jsonb)
                else true
            end
        )
    end;
$$;
revoke all on function deschart_accounts.valid_preferences(jsonb) from public, anon, authenticated, service_role;
grant execute on function deschart_accounts.valid_preferences(jsonb) to authenticated;

create table public.b4_research (
    user_id uuid not null references auth.users(id) on delete cascade,
    kind text not null,
    ticker text not null default '',
    payload jsonb not null,
    updated_at timestamptz not null default now(),
    primary key (user_id, kind, ticker),
    check (case when kind = 'preferences' then ticker = '' else ticker ~ '^[A-Z0-9]{2,6}$' end),
    check (case kind
        when 'watchlist' then payload = '{}'::jsonb
        when 'preferences' then deschart_accounts.valid_preferences(payload)
        when 'note' then jsonb_typeof(payload) = 'string' and length(payload #>> '{}') <= 10000
        when 'drawing' then case when jsonb_typeof(payload) = 'array'
            then jsonb_array_length(payload) <= 100 and octet_length(payload::text) <= 65536 else false end
        else false end)
);

alter table public.b4_research enable row level security;
revoke all on public.b4_research from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.b4_research to authenticated;
create policy b4_research_read_own on public.b4_research for select to authenticated
    using (user_id = (select auth.uid()));
create policy b4_research_insert_own on public.b4_research for insert to authenticated
    with check (user_id = (select auth.uid()));
create policy b4_research_update_own on public.b4_research for update to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy b4_research_delete_own on public.b4_research for delete to authenticated
    using (user_id = (select auth.uid()));

-- The REST API runs in READ COMMITTED. Serialize inserts for each account and
-- kind, including bulk imports, and allow writes to an existing key at capacity.
create function deschart_accounts.research_limit() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
    cap integer := case new.kind when 'watchlist' then 200 when 'note' then 300 when 'drawing' then 300 else 1 end;
begin
    if tg_op = 'UPDATE' then
        if (new.user_id, new.kind, new.ticker) is distinct from (old.user_id, old.kind, old.ticker) then
            raise check_violation using message = 'Research identity cannot be changed';
        end if;
        return new;
    end if;
    if new.user_id is distinct from auth.uid() then
        raise insufficient_privilege using message = 'Research owner required';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || new.kind, 43874));
    if not exists (select 1 from public.b4_research
                   where user_id = new.user_id and kind = new.kind and ticker = new.ticker)
       and (select count(*) from public.b4_research where user_id = new.user_id and kind = new.kind) >= cap then
        raise check_violation using message = 'Research limit reached';
    end if;
    return new;
end;
$$;
revoke all on function deschart_accounts.research_limit() from public, anon, authenticated, service_role;
create trigger b4_research_limit before insert or update on public.b4_research
    for each row execute function deschart_accounts.research_limit();

create function public.b4_patch_preferences(account uuid, patch jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
    saved jsonb;
begin
    if account is null or account is distinct from auth.uid() then
        raise insufficient_privilege using message = 'Research owner required';
    end if;
    if not deschart_accounts.valid_preferences(patch) or patch is null then
        raise check_violation using message = 'Invalid preferences';
    end if;
    insert into public.b4_research as research (user_id, kind, payload)
    values (auth.uid(), 'preferences', patch)
    on conflict (user_id, kind, ticker) do update
        set payload = research.payload || excluded.payload, updated_at = statement_timestamp()
    returning payload || jsonb_build_object('updatedAt', updated_at) into saved;
    return saved;
end;
$$;
revoke all on function public.b4_patch_preferences(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.b4_patch_preferences(uuid, jsonb) to authenticated;
