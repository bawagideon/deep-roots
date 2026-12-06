-- =============================================================================
-- DEEP ROOTS: PRODUCTION POSTGRESQL SCHEMA (SUPABASE)
-- Version: 3.1 (Clerk Identity Migration & Fail-Closed Quota Functions)
-- =============================================================================

-- Enable required extensions
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- PRE-MIGRATION: Non-destructively upgrade from legacy UUID auth to Clerk TEXT IDs
-- Preserves existing user profiles, roots, claims, and edges in place.
-- -----------------------------------------------------------------------------
do $$
begin
    -- If legacy profiles.id is still UUID (from Supabase native auth), convert safely in place
    if exists (
        select 1 from information_schema.columns 
        where table_schema = 'public' and table_name = 'profiles' and column_name = 'id' and data_type = 'uuid'
    ) then
        -- 1. Drop foreign key constraints referencing profiles(id)
        alter table if exists public.subscriptions drop constraint if exists subscriptions_user_id_fkey;
        alter table if exists public.edges drop constraint if exists edges_user_id_fkey;
        alter table if exists public.roots drop constraint if exists roots_user_id_fkey;
        alter table if exists public.profiles drop constraint if exists profiles_id_fkey;

        -- 2. Convert user_id / id columns to text
        alter table public.profiles alter column id type text using id::text;
        
        if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'subscriptions') then
            alter table public.subscriptions alter column user_id type text using user_id::text;
        end if;

        if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'roots') then
            alter table public.roots alter column user_id type text using user_id::text;
        end if;

        if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'edges') then
            alter table public.edges alter column user_id type text using user_id::text;
        end if;

        -- 3. Re-add foreign key constraints
        alter table if exists public.subscriptions add constraint subscriptions_user_id_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
        alter table if exists public.roots add constraint roots_user_id_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
        alter table if exists public.edges add constraint edges_user_id_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
    end if;

    -- Reconcile claims.user_id, claim_sources.user_id, and claim_sources.id (text) for existing databases
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'claims') then
        if not exists (
            select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'claims' and column_name = 'user_id'
        ) then
            alter table public.claims add column user_id text references public.profiles(id) on delete cascade;
        end if;
    end if;

    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'claim_sources') then
        if not exists (
            select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'claim_sources' and column_name = 'user_id'
        ) then
            alter table public.claim_sources add column user_id text references public.profiles(id) on delete cascade;
        end if;

        if exists (
            select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'claim_sources' and column_name = 'id' and data_type = 'uuid'
        ) then
            alter table public.claim_sources alter column id type text using id::text;
            alter table public.claim_sources alter column id set default gen_random_uuid()::text;
        end if;
    end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. APP SETTINGS & EMERGENCY OPERATIONS (Kill switches, model configs)
-- -----------------------------------------------------------------------------
create table if not exists public.app_settings (
    key text primary key,
    value jsonb not null,
    updated_at timestamptz default now()
);

-- Seed default settings
insert into public.app_settings (key, value)
values
    ('scan_kill_switch', 'false'::jsonb),
    ('maintenance_mode', 'false'::jsonb),
    ('free_scan_limit', '5'::jsonb),
    ('pro_scan_limit', '50'::jsonb)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2. USER PROFILES (Clerk user ID as primary key text)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
    id text primary key, -- Clerk User ID (e.g. 'user_2...')
    display_name text default 'Explorer',
    avatar_url text,
    email text,
    plan text not null default 'free' check (plan in ('free', 'pro')),
    role text not null default 'user' check (role in ('user', 'admin', 'moderator')),
    preferences jsonb not null default '{
        "lenses": ["language", "culture", "tech"],
        "depth": "standard",
        "tone": "playful",
        "language": "English",
        "openTo": "home",
        "timezone": "UTC",
        "notifications": {
            "dailyRoot": {"enabled": true, "time": "08:00"},
            "streakReminder": true,
            "weeklyRecap": true,
            "quietHours": {"from": "22:00", "to": "07:00"}
        },
        "privacy": {
            "imageRetentionDays": 0,
            "shareDefault": "off",
            "analytics": true
        }
    }'::jsonb,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

-- Protect sensitive columns (plan, role) from client-side privilege escalation
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    -- Disallow non-service_role callers from mutating plan or role
    if current_user <> 'service_role' and (current_setting('request.jwt.claim.role', true) is distinct from 'service_role') then
        if (OLD.plan is distinct from NEW.plan) then
            raise exception 'Unauthorized: Modifying subscription plan requires server billing webhook authority.';
        end if;
        if (OLD.role is distinct from NEW.role) then
            raise exception 'Unauthorized: Modifying administrative role requires server admin authority.';
        end if;
    end if;
    NEW.updated_at = now();
    return NEW;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
    before update on public.profiles
    for each row
    execute function public.protect_profile_privileged_fields();

-- -----------------------------------------------------------------------------
-- 3. SUBSCRIPTIONS & BILLING EVENTS
-- -----------------------------------------------------------------------------
create table if not exists public.subscriptions (
    user_id text primary key references public.profiles(id) on delete cascade,
    provider text not null default 'paystack', -- 'paystack' | 'stripe' | 'lemonsqueezy'
    provider_customer_id text,
    provider_subscription_id text,
    plan text not null default 'pro',
    status text not null default 'active' check (status in ('active', 'past_due', 'canceled', 'trialing')),
    current_period_end timestamptz,
    cancel_at_period_end boolean default false,
    updated_at timestamptz default now()
);

create table if not exists public.billing_events (
    provider_event_id text primary key,
    provider text not null,
    event_type text not null,
    payload jsonb not null,
    processed_at timestamptz default now()
);

-- -----------------------------------------------------------------------------
-- 4. ROOTS (Cards & Discoveries)
-- -----------------------------------------------------------------------------
create table if not exists public.roots (
    id text primary key,
    user_id text references public.profiles(id) on delete cascade,
    parent_id text references public.roots(id) on delete set null,
    depth integer not null default 0,
    input_kind text not null check (input_kind in ('photo', 'screenshot', 'text', 'question', 'link')),
    title text not null,
    input_text text,
    image_url text,
    card jsonb not null,
    visual jsonb,
    prompt_version text default 'v3.0',
    model text,
    status text not null default 'ready' check (status in ('pending', 'ready', 'failed')),
    created_at timestamptz default now()
);

create index if not exists idx_roots_user_id on public.roots(user_id);
create index if not exists idx_roots_parent_id on public.roots(parent_id);
create index if not exists idx_roots_created_at on public.roots(created_at desc);

-- -----------------------------------------------------------------------------
-- 5. CLAIMS & VERIFIED SOURCES (Evidence Grounding)
-- -----------------------------------------------------------------------------
create table if not exists public.claims (
    id text primary key,
    root_id text not null references public.roots(id) on delete cascade,
    user_id text references public.profiles(id) on delete cascade,
    local_id text not null, -- e.g. 'c1'
    text text not null,
    claim_type text not null default 'fact' check (claim_type in ('fact', 'interpretation', 'open_question')),
    evidence_status text not null default 'unverified' check (evidence_status in ('supported', 'contradicted', 'insufficient', 'unverified')),
    created_at timestamptz default now()
);

create index if not exists idx_claims_root_id on public.claims(root_id);
create index if not exists idx_claims_user_id on public.claims(user_id);

create table if not exists public.claim_sources (
    id text primary key default gen_random_uuid()::text,
    claim_id text not null references public.claims(id) on delete cascade,
    user_id text references public.profiles(id) on delete cascade,
    title text not null,
    url text not null,
    retrieved_at timestamptz default now(),
    excerpt text
);

create index if not exists idx_claim_sources_claim_id on public.claim_sources(claim_id);
create index if not exists idx_claim_sources_user_id on public.claim_sources(user_id);

-- -----------------------------------------------------------------------------
-- 6. KNOWLEDGE GRAPH EDGES
-- -----------------------------------------------------------------------------
create table if not exists public.edges (
    id text primary key,
    user_id text references public.profiles(id) on delete cascade,
    from_root text not null references public.roots(id) on delete cascade,
    to_root text not null references public.roots(id) on delete cascade,
    type text not null check (type in ('parent', 'shared_concept', 'cause', 'contrast', 'unexpected', 'flows', 'becomes', 'contains')),
    why text not null,
    limits text,
    created_by text default 'ai',
    created_at timestamptz default now()
);

create index if not exists idx_edges_user_id on public.edges(user_id);
create index if not exists idx_edges_from_root on public.edges(from_root);
create index if not exists idx_edges_to_root on public.edges(to_root);

-- -----------------------------------------------------------------------------
-- 7. USAGE & ATOMIC QUOTA
-- -----------------------------------------------------------------------------
create table if not exists public.usage (
    user_id text not null,
    day date not null default current_date,
    kind text not null default 'scan',
    count integer not null default 1,
    primary key (user_id, day, kind)
);

-- Atomic quota function: reserves a slot if count < limit with transactional row locking
create or replace function public.atomic_reserve_quota(
    p_user_id text,
    p_day date,
    p_kind text,
    p_limit integer
)
returns table (
    allowed boolean,
    new_count integer,
    remaining integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_current integer;
begin
    -- 1. Ensure the row exists atomically without crashing concurrent first requests
    insert into public.usage (user_id, day, kind, count)
    values (p_user_id, p_day, p_kind, 0)
    on conflict (user_id, day, kind) do nothing;

    -- 2. Lock row authoritatively for update
    select count into v_current
    from public.usage
    where user_id = p_user_id and day = p_day and kind = p_kind
    for update;

    -- 3. Check limit and increment atomically
    if v_current < p_limit then
        update public.usage
        set count = v_current + 1
        where user_id = p_user_id and day = p_day and kind = p_kind;
        return query select true, v_current + 1, p_limit - (v_current + 1);
    else
        return query select false, v_current, 0;
    end if;
end;
$$;

-- Refund quota if model execution failed
create or replace function public.refund_quota(
    p_user_id text,
    p_day date,
    p_kind text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    update public.usage
    set count = greatest(0, count - 1)
    where user_id = p_user_id and day = p_day and kind = p_kind;
end;
$$;

-- Restrict execution grants on SECURITY DEFINER functions to server role
revoke execute on function public.atomic_reserve_quota(text, date, text, integer) from public, anon, authenticated;
grant execute on function public.atomic_reserve_quota(text, date, text, integer) to service_role;

revoke execute on function public.refund_quota(text, date, text) from public, anon, authenticated;
grant execute on function public.refund_quota(text, date, text) to service_role;

-- -----------------------------------------------------------------------------
-- 8. OBSERVABILITY & RUN LOGS
-- -----------------------------------------------------------------------------
create table if not exists public.analysis_runs (
    id uuid primary key default gen_random_uuid(),
    user_id text,
    root_id text,
    job text not null, -- 'scan', 'deepen', 'evidence', 'visual', 'link'
    provider text not null,
    model text not null,
    latency_ms integer not null,
    status text not null check (status in ('success', 'failure', 'retry')),
    error_code text,
    est_cost_usd numeric(8, 6),
    created_at timestamptz default now()
);

create index if not exists idx_analysis_runs_job on public.analysis_runs(job);
create index if not exists idx_analysis_runs_created_at on public.analysis_runs(created_at desc);

-- -----------------------------------------------------------------------------
-- 9. MISTAKE REPORTS (User Feedback Loop)
-- -----------------------------------------------------------------------------
create table if not exists public.mistake_reports (
    id text primary key,
    user_id text,
    root_id text,
    claim_id text not null,
    claim_text text,
    reason text not null,
    status text not null default 'pending' check (status in ('pending', 'reviewed', 'resolved', 'dismissed')),
    created_at timestamptz default now()
);

-- -----------------------------------------------------------------------------
-- 10. VISUAL SPEC CACHE
-- -----------------------------------------------------------------------------
create table if not exists public.visual_assets (
    cache_key text primary key,
    spec jsonb not null,
    archetype text not null,
    hits integer not null default 1,
    created_at timestamptz default now()
);

-- -----------------------------------------------------------------------------
-- 11. PUBLIC SHARES
-- -----------------------------------------------------------------------------
create table if not exists public.shares (
    token text primary key,
    snapshot jsonb not null,
    created_at timestamptz default now()
);

-- -----------------------------------------------------------------------------
-- 12. ROW LEVEL SECURITY (RLS) - Idempotent
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;
alter table public.roots enable row level security;
alter table public.claims enable row level security;
alter table public.claim_sources enable row level security;
alter table public.edges enable row level security;
alter table public.usage enable row level security;
alter table public.analysis_runs enable row level security;
alter table public.mistake_reports enable row level security;
alter table public.visual_assets enable row level security;
alter table public.shares enable row level security;
alter table public.app_settings enable row level security;

-- Profiles
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles
    for select using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
    for update using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = id);

-- Subscriptions: view own subscription only
drop policy if exists "Users can view own subscription" on public.subscriptions;
create policy "Users can view own subscription" on public.subscriptions
    for select using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id);

-- Roots
drop policy if exists "Users can view own roots" on public.roots;
create policy "Users can view own roots" on public.roots
    for select using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id or user_id is null);

drop policy if exists "Users can insert own roots" on public.roots;
create policy "Users can insert own roots" on public.roots
    for insert with check (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id or user_id is null);

drop policy if exists "Users can update own roots" on public.roots;
create policy "Users can update own roots" on public.roots
    for update using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id);

drop policy if exists "Users can delete own roots" on public.roots;
create policy "Users can delete own roots" on public.roots
    for delete using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id);

-- Edges
drop policy if exists "Users can view own edges" on public.edges;
create policy "Users can view own edges" on public.edges
    for select using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id or user_id is null);

drop policy if exists "Users can insert own edges" on public.edges;
create policy "Users can insert own edges" on public.edges
    for insert with check (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id or user_id is null);

drop policy if exists "Users can delete own edges" on public.edges;
create policy "Users can delete own edges" on public.edges
    for delete using (coalesce(auth.jwt()->>'sub', auth.uid()::text) = user_id);

-- Claims & sources (scoped to root ownership)
drop policy if exists "Claims readable with root" on public.claims;
drop policy if exists "Users can view claims of readable roots" on public.claims;
create policy "Users can view claims of readable roots" on public.claims
    for select using (
        exists (
            select 1 from public.roots
            where roots.id = claims.root_id
              and (roots.user_id is null or roots.user_id = coalesce(auth.jwt()->>'sub', auth.uid()::text))
        )
    );

drop policy if exists "Users can insert claims for own roots" on public.claims;
create policy "Users can insert claims for own roots" on public.claims
    for insert with check (
        exists (
            select 1 from public.roots
            where roots.id = claims.root_id
              and (roots.user_id is null or roots.user_id = coalesce(auth.jwt()->>'sub', auth.uid()::text))
        )
    );

drop policy if exists "Users can delete claims of own roots" on public.claims;
create policy "Users can delete claims of own roots" on public.claims
    for delete using (
        exists (
            select 1 from public.roots
            where roots.id = claims.root_id
              and roots.user_id = coalesce(auth.jwt()->>'sub', auth.uid()::text)
        )
    );

drop policy if exists "Claim sources readable" on public.claim_sources;
drop policy if exists "Users can view claim sources of readable roots" on public.claim_sources;
create policy "Users can view claim sources of readable roots" on public.claim_sources
    for select using (
        exists (
            select 1 from public.claims
            join public.roots on roots.id = claims.root_id
            where claims.id = claim_sources.claim_id
              and (roots.user_id is null or roots.user_id = coalesce(auth.jwt()->>'sub', auth.uid()::text))
        )
    );

drop policy if exists "Users can insert claim sources for own roots" on public.claim_sources;
create policy "Users can insert claim sources for own roots" on public.claim_sources
    for insert with check (
        exists (
            select 1 from public.claims
            join public.roots on roots.id = claims.root_id
            where claims.id = claim_sources.claim_id
              and (roots.user_id is null or roots.user_id = coalesce(auth.jwt()->>'sub', auth.uid()::text))
        )
    );

drop policy if exists "Users can delete claim sources of own roots" on public.claim_sources;
create policy "Users can delete claim sources of own roots" on public.claim_sources
    for delete using (
        exists (
            select 1 from public.claims
            join public.roots on roots.id = claims.root_id
            where claims.id = claim_sources.claim_id
              and roots.user_id = coalesce(auth.jwt()->>'sub', auth.uid()::text)
        )
    );

-- Shares (block full table scans via anon RLS; lookup strictly by token RPC)
drop policy if exists "Public shares readable by token" on public.shares;

create or replace function public.get_share_by_token(p_token text)
returns table (
    token text,
    snapshot jsonb,
    created_at timestamptz
)
language sql
security definer
set search_path = public, pg_temp
as $$
    select s.token, s.snapshot, s.created_at
    from public.shares s
    where s.token = p_token
      and length(trim(p_token)) >= 6
    limit 1;
$$;

revoke all on function public.get_share_by_token(text) from public;
grant execute on function public.get_share_by_token(text) to anon, authenticated, service_role;

-- Transactional Atomic Persistence RPC for roots + claims + sources + edges
create or replace function public.save_root_graph_atomic(
    p_user_id text,
    p_root jsonb,
    p_claims jsonb default '[]'::jsonb,
    p_sources jsonb default '[]'::jsonb,
    p_edges jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_root_id text := p_root->>'id';
    v_parent_id text := nullif(p_root->>'parent_id', '');
    v_existing_owner text;
    v_parent_owner text;
    v_claim jsonb;
    v_src jsonb;
    v_edge jsonb;
begin
    if p_user_id is null or length(trim(p_user_id)) = 0 or v_root_id is null then
        raise exception 'BAD_REQUEST: Missing user_id or root.id';
    end if;

    -- Block overwriting another user's root or system-owned/null-owner starter root
    select user_id into v_existing_owner from public.roots where id = v_root_id for update;
    if found and (v_existing_owner is null or v_existing_owner <> p_user_id) then
        raise exception 'FORBIDDEN: Root ownership collision';
    end if;

    -- Verify parent root ownership if parent_id provided
    if v_parent_id is not null then
        select user_id into v_parent_owner from public.roots where id = v_parent_id;
        if not found then
            raise exception 'INVALID_PARENT: Parent root does not exist';
        end if;
        if v_parent_owner is not null and v_parent_owner <> p_user_id then
            raise exception 'FORBIDDEN_PARENT: Parent root belongs to another account';
        end if;
    end if;

    insert into public.profiles (id, updated_at)
    values (p_user_id, now())
    on conflict (id) do update set updated_at = now();

    insert into public.roots (
        id, user_id, parent_id, depth, input_kind, title, input_text,
        image_url, card, visual, prompt_version, model, status, created_at
    )
    values (
        v_root_id,
        p_user_id,
        v_parent_id,
        coalesce((p_root->>'depth')::integer, 0),
        coalesce(p_root->>'input_kind', 'text'),
        p_root->>'title',
        nullif(p_root->>'input_text', ''),
        nullif(p_root->>'image_url', ''),
        coalesce(p_root->'card', '{}'::jsonb),
        p_root->'visual',
        coalesce(p_root->>'prompt_version', 'v3.0'),
        nullif(p_root->>'model', ''),
        coalesce(p_root->>'status', 'ready'),
        coalesce((p_root->>'created_at')::timestamptz, now())
    )
    on conflict (id) do update set
        title = excluded.title,
        card = excluded.card,
        visual = excluded.visual,
        depth = excluded.depth,
        status = excluded.status;

    for v_claim in select * from jsonb_array_elements(coalesce(p_claims, '[]'::jsonb))
    loop
        insert into public.claims (id, root_id, user_id, local_id, text, claim_type, evidence_status, created_at)
        values (
            v_claim->>'id',
            v_root_id,
            p_user_id,
            v_claim->>'local_id',
            v_claim->>'text',
            coalesce(v_claim->>'claim_type', 'fact'),
            coalesce(v_claim->>'evidence_status', 'unverified'),
            coalesce((v_claim->>'created_at')::timestamptz, now())
        )
        on conflict (id) do update set
            text = excluded.text,
            claim_type = excluded.claim_type,
            evidence_status = excluded.evidence_status;
    end loop;

    for v_src in select * from jsonb_array_elements(coalesce(p_sources, '[]'::jsonb))
    loop
        insert into public.claim_sources (id, claim_id, user_id, title, url, retrieved_at, excerpt)
        values (
            v_src->>'id',
            v_src->>'claim_id',
            p_user_id,
            v_src->>'title',
            v_src->>'url',
            coalesce((v_src->>'retrieved_at')::timestamptz, now()),
            nullif(v_src->>'excerpt', '')
        )
        on conflict (id) do update set
            title = excluded.title,
            url = excluded.url,
            excerpt = excluded.excerpt;
    end loop;

    for v_edge in select * from jsonb_array_elements(coalesce(p_edges, '[]'::jsonb))
    loop
        insert into public.edges (id, user_id, from_root, to_root, type, why, limits, created_by, created_at)
        values (
            v_edge->>'id',
            p_user_id,
            v_edge->>'from_root',
            v_edge->>'to_root',
            v_edge->>'type',
            v_edge->>'why',
            nullif(v_edge->>'limits', ''),
            coalesce(v_edge->>'created_by', 'ai'),
            coalesce((v_edge->>'created_at')::timestamptz, now())
        )
        on conflict (id) do update set
            type = excluded.type,
            why = excluded.why,
            limits = excluded.limits;
    end loop;

    return jsonb_build_object('ok', true, 'root_id', v_root_id);
end;
$$;

revoke execute on function public.save_root_graph_atomic(text, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_root_graph_atomic(text, jsonb, jsonb, jsonb, jsonb) to service_role;

-- Visual assets
drop policy if exists "Visual assets cache readable" on public.visual_assets;
create policy "Visual assets cache readable" on public.visual_assets
    for select using (true);

-- Mistake reports
drop policy if exists "Anyone can submit mistake reports" on public.mistake_reports;
create policy "Anyone can submit mistake reports" on public.mistake_reports
    for insert with check (true);

drop policy if exists "Admins can view mistake reports" on public.mistake_reports;
create policy "Admins can view mistake reports" on public.mistake_reports
    for select using (
        exists (
            select 1 from public.profiles
            where id = coalesce(auth.jwt()->>'sub', auth.uid()::text) and role in ('admin', 'moderator')
        )
    );

-- App Settings
drop policy if exists "Public can read kill switch setting" on public.app_settings;
create policy "Public can read kill switch setting" on public.app_settings
    for select using (key in ('scan_kill_switch', 'maintenance_mode'));

drop policy if exists "Admins can manage settings" on public.app_settings;
create policy "Admins can manage settings" on public.app_settings
    for all using (
        exists (
            select 1 from public.profiles
            where id = coalesce(auth.jwt()->>'sub', auth.uid()::text) and role = 'admin'
        )
    );
