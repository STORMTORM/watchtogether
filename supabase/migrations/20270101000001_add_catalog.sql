-- Shared media catalog managed from the local watchtogether-admin app.
-- Mobile app (anon/authenticated) only sees movies with a drive_url and
-- series/episodes that have a drive_url attached.

create table if not exists public.catalog_titles (
  id uuid primary key default gen_random_uuid(),
  tmdb_id integer not null unique,
  imdb_id text null,
  type text not null,
  title text not null,
  year integer null,
  poster_url text null,
  overview text null,
  drive_url text null,
  created_at timestamptz not null default now(),

  constraint catalog_titles_type_chk check (type in ('movie', 'series')),
  constraint catalog_titles_drive_url_chk check (drive_url is null or drive_url ~* '^https?://')
);

create table if not exists public.catalog_episodes (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.catalog_titles(id) on delete cascade,
  season_number integer not null,
  episode_number integer not null,
  episode_title text not null,
  runtime_min integer null,
  still_url text null,
  overview text null,
  drive_url text null,
  created_at timestamptz not null default now(),

  constraint catalog_episodes_unique unique (title_id, season_number, episode_number),
  constraint catalog_episodes_season_chk check (season_number >= 0),
  constraint catalog_episodes_episode_chk check (episode_number >= 1),
  constraint catalog_episodes_drive_url_chk check (drive_url is null or drive_url ~* '^https?://')
);

create index if not exists catalog_episodes_title_season_idx
  on public.catalog_episodes (title_id, season_number, episode_number);

create index if not exists catalog_episodes_ready_idx
  on public.catalog_episodes (title_id)
  where drive_url is not null;

alter table public.catalog_titles enable row level security;
alter table public.catalog_episodes enable row level security;

drop policy if exists "Available catalog titles are viewable" on public.catalog_titles;
create policy "Available catalog titles are viewable"
  on public.catalog_titles
  for select
  to anon, authenticated
  using (
    drive_url is not null
    or exists (
      select 1
      from public.catalog_episodes e
      where e.title_id = catalog_titles.id
        and e.drive_url is not null
    )
  );

drop policy if exists "Available catalog episodes are viewable" on public.catalog_episodes;
create policy "Available catalog episodes are viewable"
  on public.catalog_episodes
  for select
  to anon, authenticated
  using (drive_url is not null);
