-- Hub personnel : agrégation GitHub + sessions Claude (cowork web + local CLI)
-- Toutes les tables sont protégées par RLS "owner only" via auth.uid().

create extension if not exists "pgcrypto";

-- ─────────────────────────────────────────────────────────────────────────────
-- REPOS GITHUB
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists repos (
  id              bigserial primary key,
  github_id       bigint unique,
  full_name       text not null unique,
  owner           text not null,
  name            text not null,
  description     text,
  language        text,
  is_private      boolean default false,
  is_fork         boolean default false,
  is_archived     boolean default false,
  default_branch  text,
  stars           int default 0,
  forks           int default 0,
  open_issues     int default 0,
  url             text,
  homepage        text,
  topics          text[],
  created_at_gh   timestamptz,
  updated_at_gh   timestamptz,
  pushed_at       timestamptz,
  ingested_at     timestamptz default now(),
  user_id         uuid not null default auth.uid()
);

create index if not exists repos_user_idx        on repos(user_id);
create index if not exists repos_pushed_at_idx   on repos(pushed_at desc);
create index if not exists repos_full_name_idx   on repos(full_name);

-- ─────────────────────────────────────────────────────────────────────────────
-- SESSIONS CLAUDE (cowork web ou CLI local)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists claude_sessions (
  id                       text primary key,            -- session_xxx (web) ou uuid (local)
  source                   text not null check (source in ('github','local')),
  session_url              text,                        -- https://claude.ai/code/session_xxx
  repo_id                  bigint references repos(id) on delete set null,
  repo_full_name           text,
  branch                   text,
  cwd                      text,                        -- chemin local du projet
  hostname                 text,                        -- nom de la machine (sync local)
  os                       text,
  username                 text,                        -- user OS
  started_at               timestamptz,
  ended_at                 timestamptz,
  duration_seconds         int,
  message_count            int default 0,
  user_message_count       int default 0,
  assistant_message_count  int default 0,
  tool_use_count           int default 0,
  tokens_input             bigint default 0,
  tokens_output            bigint default 0,
  tokens_cache_read        bigint default 0,
  tokens_cache_write       bigint default 0,
  initial_user_prompt      text,
  last_user_prompt         text,
  models                   text[],
  status                   text default 'unknown',      -- active | completed | abandoned | merged
  tags                     text[],
  notes                    text,
  raw_metadata             jsonb,
  ingested_at              timestamptz default now(),
  user_id                  uuid not null default auth.uid()
);

create index if not exists sessions_user_idx        on claude_sessions(user_id);
create index if not exists sessions_started_idx     on claude_sessions(started_at desc);
create index if not exists sessions_repo_idx        on claude_sessions(repo_full_name);
create index if not exists sessions_source_idx      on claude_sessions(source);
create index if not exists sessions_hostname_idx    on claude_sessions(hostname);

-- ─────────────────────────────────────────────────────────────────────────────
-- COMMITS LIES A UNE SESSION (depuis GitHub)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists claude_session_commits (
  id              bigserial primary key,
  session_id      text references claude_sessions(id) on delete cascade,
  sha             text not null,
  repo_full_name  text,
  message         text,
  author_name     text,
  author_email    text,
  committed_at    timestamptz,
  additions       int,
  deletions       int,
  files_changed   int,
  url             text,
  user_id         uuid not null default auth.uid(),
  unique(session_id, sha)
);

create index if not exists session_commits_session_idx on claude_session_commits(session_id);
create index if not exists session_commits_date_idx    on claude_session_commits(committed_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- PRS LIEES A UNE SESSION
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists claude_session_prs (
  id              bigserial primary key,
  session_id      text references claude_sessions(id) on delete set null,
  repo_full_name  text not null,
  pr_number       int not null,
  title           text,
  body            text,
  state           text,           -- open | closed
  merged          boolean default false,
  merged_at       timestamptz,
  created_at_gh   timestamptz,
  updated_at_gh   timestamptz,
  url             text,
  user_id         uuid not null default auth.uid(),
  unique(repo_full_name, pr_number)
);

create index if not exists session_prs_session_idx on claude_session_prs(session_id);
create index if not exists session_prs_state_idx   on claude_session_prs(state);

-- ─────────────────────────────────────────────────────────────────────────────
-- MESSAGES D'UNE SESSION (transcript local, optionnel mais précieux)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists claude_session_messages (
  id           bigserial primary key,
  session_id   text references claude_sessions(id) on delete cascade,
  seq          int not null,
  role         text,                 -- user | assistant | system | tool_result
  content      text,
  tool_name    text,
  tokens_in    int,
  tokens_out   int,
  ts           timestamptz,
  user_id      uuid not null default auth.uid(),
  unique(session_id, seq)
);

create index if not exists session_messages_session_idx on claude_session_messages(session_id, seq);

-- ─────────────────────────────────────────────────────────────────────────────
-- PROJETS : groupage manuel/auto de repos + sessions
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists projects (
  id           bigserial primary key,
  name         text not null,
  type         text check (type in ('claude','perso','pro','autre')) default 'autre',
  status       text default 'active',
  description  text,
  notes        text,
  color        text,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now(),
  user_id      uuid not null default auth.uid()
);

create table if not exists project_repos (
  project_id   bigint references projects(id) on delete cascade,
  repo_id      bigint references repos(id) on delete cascade,
  user_id      uuid not null default auth.uid(),
  primary key (project_id, repo_id)
);

create table if not exists project_sessions (
  project_id   bigint references projects(id) on delete cascade,
  session_id   text references claude_sessions(id) on delete cascade,
  user_id      uuid not null default auth.uid(),
  primary key (project_id, session_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- TAGS
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists tags (
  id        bigserial primary key,
  name      text not null,
  color     text,
  user_id   uuid not null default auth.uid(),
  unique(user_id, name)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- MACHINES (recensement des ordis depuis lesquels Claude a tourné)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists machines (
  id            bigserial primary key,
  hostname      text not null,
  os            text,
  username      text,
  first_seen    timestamptz default now(),
  last_seen     timestamptz default now(),
  sessions_count int default 0,
  user_id       uuid not null default auth.uid(),
  unique(user_id, hostname)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS : owner only sur tout
-- ─────────────────────────────────────────────────────────────────────────────
alter table repos                    enable row level security;
alter table claude_sessions          enable row level security;
alter table claude_session_commits   enable row level security;
alter table claude_session_prs       enable row level security;
alter table claude_session_messages  enable row level security;
alter table projects                 enable row level security;
alter table project_repos            enable row level security;
alter table project_sessions         enable row level security;
alter table tags                     enable row level security;
alter table machines                 enable row level security;

do $$
declare t text;
begin
  for t in select unnest(array[
    'repos','claude_sessions','claude_session_commits','claude_session_prs',
    'claude_session_messages','projects','project_repos','project_sessions',
    'tags','machines'
  ]) loop
    execute format($f$
      drop policy if exists owner_select on %1$I;
      drop policy if exists owner_insert on %1$I;
      drop policy if exists owner_update on %1$I;
      drop policy if exists owner_delete on %1$I;
      create policy owner_select on %1$I for select using (user_id = auth.uid());
      create policy owner_insert on %1$I for insert with check (user_id = auth.uid());
      create policy owner_update on %1$I for update using (user_id = auth.uid()) with check (user_id = auth.uid());
      create policy owner_delete on %1$I for delete using (user_id = auth.uid());
    $f$, t);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- VUES POUR LE DASHBOARD
-- ─────────────────────────────────────────────────────────────────────────────
create or replace view sessions_summary as
select
  s.id,
  s.source,
  s.session_url,
  s.repo_full_name,
  s.branch,
  s.hostname,
  s.started_at,
  s.duration_seconds,
  s.message_count,
  s.tokens_input + s.tokens_output as total_tokens,
  s.status,
  s.user_id,
  count(distinct c.sha)              as commits_count,
  count(distinct p.pr_number)        as prs_count,
  bool_or(p.merged)                  as has_merged_pr
from claude_sessions s
left join claude_session_commits c on c.session_id = s.id
left join claude_session_prs     p on p.session_id = s.id
group by s.id;

create or replace view repos_summary as
select
  r.*,
  (select count(*) from claude_sessions s where s.repo_full_name = r.full_name) as sessions_count,
  (select max(started_at) from claude_sessions s where s.repo_full_name = r.full_name) as last_session_at
from repos r;
