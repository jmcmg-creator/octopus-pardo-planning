-- ─────────────────────────────────────────────────────────────────────────────
-- Pré-remplit la table `projects` avec les regroupements détectés sur GitHub.
-- À exécuter APRÈS `npm run sync:github` (pour que les `repos` existent).
-- Idempotent : peut être relancé sans dupliquer.
--
-- ⚠️  REMPLACE l'UUID ci-dessous par ton SUPABASE_OWNER_USER_ID avant Run.
-- ─────────────────────────────────────────────────────────────────────────────

do $$
declare
  v_user_id uuid := '00000000-0000-0000-0000-000000000000'::uuid;  -- ⚠️ REPLACE
begin

  -- ── PROJETS ────────────────────────────────────────────────────────────────
  insert into projects (name, type, status, description, color, user_id)
  select * from (values
    ('Octopus — location bateau',       'pro',   'active', 'Pôle pro : planning, contrats, recap WhatsApp, monitoring Airbnb/Booking (Groupe FDL)', '#3b82f6', v_user_id),
    ('Veille presse',                    'perso', 'active', 'Digest WhatsApp quotidien (Les Echos, Le Monde, FT, Figaro)',                          '#a855f7', v_user_id),
    ('Éducation — Kangourou des maths', 'perso', 'active', 'Concours / outils maths',                                                                '#10b981', v_user_id),
    ('Autres',                           'autre', 'active', 'Repos non encore catégorisés',                                                          '#6b7280', v_user_id)
  ) as v(name, type, status, description, color, user_id)
  where not exists (
    select 1 from projects p where p.name = v.name and p.user_id = v.user_id
  );

  -- ── LIENS PROJETS ↔ REPOS ──────────────────────────────────────────────────
  -- Octopus
  insert into project_repos (project_id, repo_id, user_id)
  select
    (select id from projects where name = 'Octopus — location bateau' and user_id = v_user_id),
    r.id,
    v_user_id
  from repos r
  where r.full_name in (
    'jmcmg-creator/octopus-pardo-planning',
    'jmcmg-creator/octopus-shared-boat',
    'jmcmg-creator/octopus-contrat',
    'jmcmg-creator/daily-recap-whatsapp',
    'jmcmg-creator/listing-monitor'
  )
  on conflict do nothing;

  -- Veille presse
  insert into project_repos (project_id, repo_id, user_id)
  select
    (select id from projects where name = 'Veille presse' and user_id = v_user_id),
    r.id,
    v_user_id
  from repos r
  where r.full_name = 'jmcmg-creator/news-digest-whatsapp'
  on conflict do nothing;

  -- Éducation
  insert into project_repos (project_id, repo_id, user_id)
  select
    (select id from projects where name = 'Éducation — Kangourou des maths' and user_id = v_user_id),
    r.id,
    v_user_id
  from repos r
  where r.full_name = 'jmcmg-creator/kangourou-maths'
  on conflict do nothing;

  -- Autres (mw-app, à recatégoriser plus tard)
  insert into project_repos (project_id, repo_id, user_id)
  select
    (select id from projects where name = 'Autres' and user_id = v_user_id),
    r.id,
    v_user_id
  from repos r
  where r.full_name = 'jmcmg-creator/mw-app'
  on conflict do nothing;

end $$;

-- Vérification
select p.name, p.type, count(pr.repo_id) as repos
from projects p
left join project_repos pr on pr.project_id = p.id
group by p.id, p.name, p.type
order by p.type, p.name;
