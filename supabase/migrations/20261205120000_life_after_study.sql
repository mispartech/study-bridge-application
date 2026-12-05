-- Step F of docs/CANADA_V1_PLAN.md: life after study. Licensing paths, city job markets, rent areas, living-cost
-- lines and opportunities per goal. Country-agnostic, every fact sourced and dated. Additive only (D6).

create table public.licensing_path (
  id uuid primary key default gen_random_uuid(),
  occupation_id uuid not null references public.occupation (id) on delete cascade,
  region text not null default '',
  regulated boolean not null,
  regulator text check (char_length(regulator) <= 160),
  credential text check (char_length(credential) <= 160),
  steps text[] not null default '{}' check (cardinality(steps) <= 12),
  typical_months int check (typical_months between 1 and 120),
  typical_cost_minor bigint check (typical_cost_minor >= 0),
  currency public.currency_code,
  local_experience_required boolean,
  foreign_credentials_assessed boolean,
  source_url text not null check (source_url like 'https://%'),
  last_verified_at timestamptz not null,
  confidence public.confidence_level not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (occupation_id, region),
  check ((typical_cost_minor is null) = (currency is null)),
  check (regulated or (regulator is null and credential is null and cardinality(steps) = 0))
);
comment on table public.licensing_path is 'What it takes to practise an occupation in a province or country. regulated = false says no licence is needed.';

create table public.city_job_market (
  id uuid primary key default gen_random_uuid(),
  occupation_id uuid not null references public.occupation (id) on delete cascade,
  country public.country_code not null,
  city text not null check (char_length(city) between 2 and 80),
  outlook text not null check (char_length(outlook) between 2 and 160),
  median_wage_minor bigint check (median_wage_minor >= 0),
  wage_currency public.currency_code,
  wage_period text check (wage_period in ('hour', 'year')),
  source_url text not null check (source_url like 'https://%'),
  last_verified_at timestamptz not null,
  confidence public.confidence_level not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (occupation_id, country, city),
  check ((median_wage_minor is null) = (wage_currency is null) and (median_wage_minor is null) = (wage_period is null))
);

create table public.rent_area (
  id uuid primary key default gen_random_uuid(),
  country public.country_code not null,
  city text not null check (char_length(city) between 2 and 80),
  area text not null check (char_length(area) between 2 and 80),
  home_type text not null check (home_type in ('room', 'studio', 'one_bed', 'two_bed')),
  rent_low_minor bigint not null check (rent_low_minor >= 0),
  rent_high_minor bigint not null check (rent_high_minor >= rent_low_minor),
  currency public.currency_code not null,
  note text not null default '' check (char_length(note) <= 200),
  source_url text not null check (source_url like 'https://%'),
  last_verified_at timestamptz not null,
  confidence public.confidence_level not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (country, city, area, home_type)
);
comment on table public.rent_area is 'Typical monthly rent by area and home type, from official housing data or university housing pages.';

create table public.opportunity (
  id uuid primary key default gen_random_uuid(),
  pathway_key text not null references public.pathway (key) on delete cascade on update cascade,
  country public.country_code,
  region text not null default '',
  kind text not null check (kind in ('community', 'programme', 'professional_body', 'event', 'incubator', 'funding')),
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '' check (char_length(description) <= 280),
  url text not null check (url like 'https://%'),
  active boolean not null default true,
  source_url text not null check (source_url like 'https://%'),
  last_verified_at timestamptz not null,
  confidence public.confidence_level not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.opportunity is 'Networks, programmes, professional bodies and events for a goal. Country null = anywhere.';

alter table public.city_cost add column living_breakdown jsonb
  check (living_breakdown is null or jsonb_typeof(living_breakdown) = 'object');
comment on column public.city_cost.living_breakdown is
  'Optional monthly lines in minor units, e.g. {"food": 40000, "transport": 15600}. Only what the source states.';

do $$
declare t text;
begin
  foreach t in array array['licensing_path', 'city_job_market', 'rent_area', 'opportunity'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
