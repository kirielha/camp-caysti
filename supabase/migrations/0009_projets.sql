-- =====================================================================
-- 0009 — Bibliothèque de projets : projet → modules → cours
--
-- Un PROJET (ex. « Distributeur de jus connecté ») est un contenu réutilisable
-- d'un camp à l'autre, créé par un formateur et validé par un admin.
-- Il se compose de MODULES (ex. IoT, Programmation), chacun avec son prétest,
-- son quiz et son post-test, et de COURS (PDF, code à copier, quiz noté facultatif).
-- Un ATELIER de camp est rattaché à un projet : chaque groupe reçoit le déroulé.
--
-- Remplace les « parties » de 0008 : elles deviennent les modules d'un projet
-- créé pour chaque atelier qui en avait (mêmes identifiants, rien n'est perdu).
-- =====================================================================

-- Garde-fou : les migrations 0001 à 0008 doivent être passées avant celle-ci
do $$
begin
  if to_regtype('public.statut_validation') is null or to_regclass('public.partie') is null then
    raise exception 'Exécutez d’abord les migrations 0001 à 0008, dans l’ordre (la base ne contient pas encore leurs tables).';
  end if;
  -- si une exécution précédente s'est arrêtée en route
  if to_regtype('public.type_depot') is null then
    create type type_depot as enum ('photo', 'video', 'lien', 'fichier', 'code');
  end if;
end $$;

create table projet (
  id                      uuid primary key default gen_random_uuid(),
  titre_fr                text not null,
  titre_en                text,
  description_fr          text,
  description_en          text,
  technologie_id          uuid references technologie(id),
  statut_validation       statut_validation not null default 'brouillon',
  commentaire_validation  text,
  auteur_id               uuid references utilisateur(id),
  validee_par             uuid references utilisateur(id),
  validee_le              timestamptz,
  cree_le                 timestamptz not null default now(),
  modifie_le              timestamptz not null default now()
);
create trigger projet_modifie before update on projet for each row execute function maj_modifie_le();

create table module (
  id                  uuid primary key default gen_random_uuid(),
  projet_id           uuid not null references projet(id) on delete cascade,
  ordre               int not null default 1,
  titre_fr            text not null,
  titre_en            text,
  objectif_fr         text,
  objectif_en         text,
  fiche_pretest_id    uuid references fiche(id),
  fiche_quiz_id       uuid references fiche(id),
  fiche_posttest_id   uuid references fiche(id),
  -- dépôt du projet de démo, réglé par l'admin (aucun type : pas de dépôt)
  depot_types         type_depot[] not null default '{}',
  depot_consigne_fr   text,
  depot_consigne_en   text,
  depot_obligatoire   boolean not null default false,
  depot_max           int not null default 3 check (depot_max between 1 and 20),
  cree_le             timestamptz not null default now()
);
create index on module (projet_id, ordre);

create table cours (
  id              uuid primary key default gen_random_uuid(),
  module_id       uuid not null references module(id) on delete cascade,
  ordre           int not null default 1,
  titre_fr        text not null,
  titre_en        text,
  resume_fr       text,
  resume_en       text,
  pdf             text,     -- chemin du PDF dans le stockage « cours »
  fiche_quiz_id   uuid references fiche(id),   -- quiz noté du cours (facultatif)
  carte_mentale   jsonb,    -- générée puis relue (étape 2)
  cartes          jsonb,    -- cartes d'apprentissage recto-verso (étape 2)
  cree_le         timestamptz not null default now()
);
create index on cours (module_id, ordre);

alter table atelier add column projet_id uuid references projet(id);
alter table ressource add column cours_id uuid references cours(id) on delete cascade;
alter table session_evaluation
  add column module_id uuid references module(id) on delete set null,
  add column cours_id uuid references cours(id) on delete set null;

alter table projet enable row level security;
alter table module enable row level security;
alter table cours enable row level security;
revoke all on projet, module, cours from anon, authenticated;

-- ---------------------------------------------------------------------
-- Reprise des parties de 0008
-- ---------------------------------------------------------------------
do $$
declare a record; v_projet uuid; p record; v_cours uuid;
begin
  for a in select distinct at.* from atelier at join partie pa on pa.atelier_id = at.id loop
    insert into projet (titre_fr, titre_en, description_fr, description_en, technologie_id, statut_validation, validee_le)
    values (a.titre_fr, a.titre_en, a.description_fr, a.description_en, a.technologie_id, 'validee', now())
    returning id into v_projet;
    update atelier set projet_id = v_projet where id = a.id;
    for p in select * from partie where atelier_id = a.id loop
      insert into module (id, projet_id, ordre, titre_fr, titre_en, fiche_pretest_id, fiche_quiz_id, fiche_posttest_id)
      values (p.id, v_projet, p.ordre, p.titre_fr, p.titre_en, p.fiche_pretest_id, p.fiche_quiz_id, p.fiche_posttest_id);
      if exists (select 1 from ressource where partie_id = p.id) then
        insert into cours (module_id, ordre, titre_fr, titre_en) values (p.id, 1, 'Code à copier', 'Code to copy') returning id into v_cours;
        update ressource set cours_id = v_cours where partie_id = p.id;
      end if;
    end loop;
  end loop;
  update session_evaluation set module_id = partie_id where partie_id is not null;
end $$;

drop trigger deroule on groupe;
drop function enregistrer_partie(jsonb);
drop function supprimer_partie(uuid);
drop function ajouter_activite(uuid, uuid, uuid);
drop function j_parties(uuid, boolean);
alter table session_evaluation drop column partie_id;
delete from ressource where cours_id is null;
alter table ressource drop column partie_id;
alter table ressource alter column cours_id set not null;
drop table partie;
create index on ressource (cours_id, ordre);

-- ---------------------------------------------------------------------
-- Droits sur les projets
-- ---------------------------------------------------------------------
create or replace function est_personnel() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from attribution_role r where r.utilisateur_id = moi())
$$;

create or replace function projet_visible(p projet) returns boolean
language sql stable security definer set search_path = public as $$
  select p.statut_validation = 'validee' or p.auteur_id = moi() or est_admin()
$$;

create or replace function peut_modifier_projet(p projet) returns boolean
language sql stable security definer set search_path = public as $$
  select est_admin() or (p.auteur_id = moi() and p.statut_validation <> 'validee')
$$;

-- Ordre du déroulé dans un groupe : module, puis prétest, quiz des cours, quiz du module, post-test
create or replace function rang_session(s session_evaluation) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(m.ordre, 1e6) * 1000
    + case
        when s.cours_id is not null then 100 + coalesce((select c.ordre from cours c where c.id = s.cours_id), 0)
        else case (select f.type from fiche f where f.id = s.fiche_id) when 'pretest' then 0 when 'quiz' then 500 when 'posttest' then 600 else 700 end
      end
  from (select 1) x left join module m on m.id = s.module_id
$$;

-- ---------------------------------------------------------------------
-- JSON
-- ---------------------------------------------------------------------
create or replace function j_cours(c cours, p_contenu boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(c) - case when p_contenu then '{}'::text[] else array['pdf', 'carte_mentale', 'cartes'] end
    || jsonb_build_object(
      'a_pdf', c.pdf is not null,
      'a_carte_mentale', c.carte_mentale is not null,
      'nb_cartes', coalesce(jsonb_array_length(c.cartes), 0),
      'ressources', case when p_contenu then coalesce((
        select jsonb_agg(to_jsonb(r) order by r.ordre, r.titre) from ressource r where r.cours_id = c.id), '[]') else '[]' end)
$$;

-- Modules d'un projet avec leurs cours ; p_contenu = false : structure seulement (atelier pas démarré)
create or replace function j_modules(p_projet uuid, p_contenu boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'module', to_jsonb(m),
    'cours', coalesce((select jsonb_agg(j_cours(c, p_contenu) order by c.ordre, c.cree_le) from cours c where c.module_id = m.id), '[]'))
    order by m.ordre, m.cree_le), '[]')
  from module m where m.projet_id = p_projet
$$;

create or replace function j_projet_resume(p projet) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'projet', to_jsonb(p),
    'auteur', coalesce((select u.prenom || ' ' || u.nom from utilisateur u where u.id = p.auteur_id), '—'),
    'technologie', (select to_jsonb(t) from technologie t where t.id = p.technologie_id),
    'nb_modules', (select count(*) from module m where m.projet_id = p.id),
    'nb_cours', (select count(*) from cours c join module m on m.id = c.module_id where m.projet_id = p.id),
    'nb_ateliers', (select count(*) from atelier a where a.projet_id = p.id))
$$;

-- ---------------------------------------------------------------------
-- Déroulé : les fiches validées du projet deviennent des activités fermées du groupe
-- ---------------------------------------------------------------------
create or replace function appliquer_deroule(p_groupe uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into session_evaluation (fiche_id, groupe_id, module_id, cours_id, mode, mode_correction, statut, classement_affiche, etape)
  select f.id, g.id, x.module_id, x.cours_id, 'libre', f.mode_correction, 'brouillon', f.type <> 'satisfaction', 'attente'
  from groupe g
  join atelier a on a.id = g.atelier_id
  cross join lateral (
    select m.id as module_id, null::uuid as cours_id, v.fiche_id
    from module m cross join lateral (values (m.fiche_pretest_id), (m.fiche_quiz_id), (m.fiche_posttest_id)) v(fiche_id)
    where m.projet_id = a.projet_id
    union all
    select m.id, c.id, c.fiche_quiz_id
    from module m join cours c on c.module_id = m.id
    where m.projet_id = a.projet_id) x
  join fiche f on f.id = x.fiche_id and f.statut_validation = 'validee'
  where g.id = p_groupe
    and not exists (select 1 from session_evaluation s where s.groupe_id = g.id and s.fiche_id = f.id
                    and s.module_id is not distinct from x.module_id and s.cours_id is not distinct from x.cours_id);
end $$;

create trigger deroule after insert on groupe for each row execute function trg_deroule_groupe();

create or replace function appliquer_deroule_projet(p_projet uuid) returns void
language sql security definer set search_path = public as $$
  select appliquer_deroule(g.id) from groupe g join atelier a on a.id = g.atelier_id where a.projet_id = p_projet
$$;

-- ---------------------------------------------------------------------
-- Bibliothèque de projets (personnel)
-- ---------------------------------------------------------------------
create or replace function projets() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform exiger_personnel();
  return jsonb_strip_nulls(coalesce((
    select jsonb_agg(j_projet_resume(p) order by p.titre_fr) from projet p where projet_visible(p)), '[]'));
end $$;

create or replace function charger_projet(p_projet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p projet;
begin
  perform exiger_personnel();
  select * into p from projet where id = p_projet;
  if p.id is null or not projet_visible(p) then raise exception 'droits:Projet introuvable'; end if;
  return jsonb_strip_nulls(j_projet_resume(p) || jsonb_build_object('modules', j_modules(p.id, true)));
end $$;

-- Vérifie qu'une fiche choisie dans un projet existe et a le type attendu
create or replace function verifier_fiche_projet(p_fiche uuid, p_type type_fiche) returns void
language plpgsql stable security definer set search_path = public as $$
declare f fiche;
begin
  if p_fiche is null then return; end if;
  select * into f from fiche where id = p_fiche;
  if f.id is null or not fiche_visible(f) then raise exception 'droits:Fiche introuvable'; end if;
  if f.type <> p_type then raise exception 'droits:La fiche « % » n’a pas le bon type (attendu : %)', f.titre_fr, p_type; end if;
end $$;

-- Crée ou met à jour un projet entier.
-- p = { projet: {...}, modules: [{ ...module, cours: [{ ...cours, ressources: [{ titre, langage, contenu }] }] }] }
create or replace function enregistrer_projet(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_moi uuid := exiger_personnel();
  v projet := jsonb_populate_record(null::projet, p -> 'projet');
  existant projet;
  jm jsonb; jc jsonb; jr jsonb;
  m module; c cours;
  v_modules uuid[] := '{}';
  v_cours uuid[] := '{}';
  i int; k int; n int;
begin
  v.id := coalesce(v.id, gen_random_uuid());
  select * into existant from projet where id = v.id for update;
  if existant.id is not null and not peut_modifier_projet(existant) then raise exception 'droits:Vous ne pouvez pas modifier ce projet'; end if;
  if coalesce(trim(v.titre_fr), '') = '' then raise exception 'droits:Donnez un titre en français au projet'; end if;

  if existant.id is null then
    insert into projet (id, titre_fr, titre_en, description_fr, description_en, technologie_id, auteur_id)
    values (v.id, trim(v.titre_fr), nullif(trim(coalesce(v.titre_en, '')), ''), nullif(trim(coalesce(v.description_fr, '')), ''),
            nullif(trim(coalesce(v.description_en, '')), ''), v.technologie_id, v_moi);
  else
    update projet set titre_fr = trim(v.titre_fr), titre_en = nullif(trim(coalesce(v.titre_en, '')), ''),
      description_fr = nullif(trim(coalesce(v.description_fr, '')), ''), description_en = nullif(trim(coalesce(v.description_en, '')), ''),
      technologie_id = v.technologie_id,
      statut_validation = case when statut_validation = 'refusee' then 'brouillon' else statut_validation end
    where id = v.id;
  end if;

  i := 0;
  for jm in select * from jsonb_array_elements(coalesce(p -> 'modules', '[]')) loop
    i := i + 1;
    m := jsonb_populate_record(null::module, jm);
    m.id := coalesce(m.id, gen_random_uuid());
    if coalesce(trim(m.titre_fr), '') = '' then raise exception 'droits:Chaque module doit avoir un titre'; end if;
    if exists (select 1 from module where id = m.id and projet_id <> v.id) then raise exception 'droits:Module introuvable'; end if;
    perform verifier_fiche_projet(m.fiche_pretest_id, 'pretest');
    perform verifier_fiche_projet(m.fiche_quiz_id, 'quiz');
    perform verifier_fiche_projet(m.fiche_posttest_id, 'posttest');
    insert into module (id, projet_id, ordre, titre_fr, titre_en, objectif_fr, objectif_en, fiche_pretest_id, fiche_quiz_id, fiche_posttest_id,
                        depot_types, depot_consigne_fr, depot_consigne_en, depot_obligatoire, depot_max)
    values (m.id, v.id, i, trim(m.titre_fr), nullif(trim(coalesce(m.titre_en, '')), ''), nullif(trim(coalesce(m.objectif_fr, '')), ''),
            nullif(trim(coalesce(m.objectif_en, '')), ''), m.fiche_pretest_id, m.fiche_quiz_id, m.fiche_posttest_id,
            coalesce(m.depot_types, '{}'), nullif(trim(coalesce(m.depot_consigne_fr, '')), ''), nullif(trim(coalesce(m.depot_consigne_en, '')), ''),
            coalesce(m.depot_obligatoire, false), coalesce(m.depot_max, 3))
    on conflict (id) do update set ordre = excluded.ordre, titre_fr = excluded.titre_fr, titre_en = excluded.titre_en,
      objectif_fr = excluded.objectif_fr, objectif_en = excluded.objectif_en, fiche_pretest_id = excluded.fiche_pretest_id,
      fiche_quiz_id = excluded.fiche_quiz_id, fiche_posttest_id = excluded.fiche_posttest_id, depot_types = excluded.depot_types,
      depot_consigne_fr = excluded.depot_consigne_fr, depot_consigne_en = excluded.depot_consigne_en,
      depot_obligatoire = excluded.depot_obligatoire, depot_max = excluded.depot_max;
    v_modules := v_modules || m.id;

    k := 0;
    for jc in select * from jsonb_array_elements(coalesce(jm -> 'cours', '[]')) loop
      k := k + 1;
      c := jsonb_populate_record(null::cours, jc);
      c.id := coalesce(c.id, gen_random_uuid());
      if coalesce(trim(c.titre_fr), '') = '' then raise exception 'droits:Chaque cours doit avoir un titre'; end if;
      if exists (select 1 from cours x join module y on y.id = x.module_id where x.id = c.id and y.projet_id <> v.id) then
        raise exception 'droits:Cours introuvable';
      end if;
      perform verifier_fiche_projet(c.fiche_quiz_id, 'quiz');
      insert into cours (id, module_id, ordre, titre_fr, titre_en, resume_fr, resume_en, pdf, fiche_quiz_id, carte_mentale, cartes)
      values (c.id, m.id, k, trim(c.titre_fr), nullif(trim(coalesce(c.titre_en, '')), ''), nullif(trim(coalesce(c.resume_fr, '')), ''),
              nullif(trim(coalesce(c.resume_en, '')), ''), nullif(c.pdf, ''), c.fiche_quiz_id, c.carte_mentale, c.cartes)
      on conflict (id) do update set module_id = excluded.module_id, ordre = excluded.ordre, titre_fr = excluded.titre_fr,
        titre_en = excluded.titre_en, resume_fr = excluded.resume_fr, resume_en = excluded.resume_en, pdf = excluded.pdf,
        fiche_quiz_id = excluded.fiche_quiz_id, carte_mentale = excluded.carte_mentale, cartes = excluded.cartes;
      v_cours := v_cours || c.id;

      delete from ressource where cours_id = c.id;
      n := 0;
      for jr in select * from jsonb_array_elements(coalesce(jc -> 'ressources', '[]')) loop
        n := n + 1;
        if coalesce(trim(jr ->> 'contenu'), '') <> '' then
          insert into ressource (cours_id, ordre, titre, langage, contenu)
          values (c.id, n, coalesce(nullif(trim(jr ->> 'titre'), ''), 'Code ' || n), nullif(trim(coalesce(jr ->> 'langage', '')), ''), jr ->> 'contenu');
        end if;
      end loop;
    end loop;
  end loop;

  -- modules et cours retirés : leurs activités pas encore commencées disparaissent des groupes
  delete from participant_session ps using session_evaluation s
    where ps.session_id = s.id and not exists (select 1 from tentative t where t.session_id = s.id)
      and (s.module_id in (select id from module where projet_id = v.id and id <> all (v_modules))
           or s.cours_id in (select x.id from cours x join module y on y.id = x.module_id where y.projet_id = v.id and x.id <> all (v_cours)));
  delete from session_evaluation s
    where not exists (select 1 from tentative t where t.session_id = s.id)
      and (s.module_id in (select id from module where projet_id = v.id and id <> all (v_modules))
           or s.cours_id in (select x.id from cours x join module y on y.id = x.module_id where y.projet_id = v.id and x.id <> all (v_cours)));
  delete from cours x using module y where y.id = x.module_id and y.projet_id = v.id and x.id <> all (v_cours);
  delete from module where projet_id = v.id and id <> all (v_modules);

  perform appliquer_deroule_projet(v.id);
  return v.id;
end $$;

create or replace function soumettre_projet(p_projet uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p projet;
begin
  select * into p from projet where id = p_projet;
  if p.id is null or not peut_modifier_projet(p) then raise exception 'droits:Vous ne pouvez pas modifier ce projet'; end if;
  if not exists (select 1 from module where projet_id = p_projet) then raise exception 'droits:Ajoutez au moins un module avant de soumettre'; end if;
  update projet set statut_validation = 'soumise', commentaire_validation = null where id = p_projet;
end $$;

create or replace function valider_projet(p_projet uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not est_admin() then raise exception 'droits:Seul un admin peut valider un projet'; end if;
  update projet set statut_validation = 'validee', validee_par = moi(), validee_le = now(), commentaire_validation = null where id = p_projet;
  perform appliquer_deroule_projet(p_projet);
end $$;

create or replace function refuser_projet(p_projet uuid, p_commentaire text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not est_admin() then raise exception 'droits:Seul un admin peut refuser un projet'; end if;
  if coalesce(trim(p_commentaire), '') = '' then raise exception 'droits:Expliquez à l’auteur ce qu’il faut corriger'; end if;
  update projet set statut_validation = 'refusee', commentaire_validation = trim(p_commentaire) where id = p_projet;
end $$;

create or replace function supprimer_projet(p_projet uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p projet;
begin
  select * into p from projet where id = p_projet;
  if p.id is null or not peut_modifier_projet(p) then raise exception 'droits:Vous ne pouvez pas modifier ce projet'; end if;
  if exists (select 1 from atelier where projet_id = p_projet) then raise exception 'droits:Ce projet est utilisé par un atelier : détachez-le d’abord'; end if;
  delete from projet where id = p_projet;
end $$;

-- Rattache un projet validé à un atelier du camp (null : détache) ; les groupes reçoivent le déroulé
create or replace function rattacher_projet(p_atelier uuid, p_projet uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not est_admin_camp((select camp_id from atelier where id = p_atelier)) then raise exception 'droits:Réservé aux admins de ce camp'; end if;
  if p_projet is not null and not exists (select 1 from projet where id = p_projet and statut_validation = 'validee') then
    raise exception 'droits:Choisissez un projet validé par un admin';
  end if;
  update atelier set projet_id = p_projet where id = p_atelier;
  perform appliquer_deroule(g.id) from groupe g where g.atelier_id = p_atelier;
end $$;

-- Un formateur peut rattacher une activité ajoutée à la main à un module du projet
create or replace function ajouter_activite(p_groupe uuid, p_fiche uuid, p_module uuid) returns void
language plpgsql security definer set search_path = public as $$
declare f fiche;
begin
  if not peut_piloter(p_groupe) then raise exception 'droits:Ce groupe n’est pas le vôtre'; end if;
  select * into f from fiche where id = p_fiche;
  if f.id is null then raise exception 'droits:Fiche introuvable'; end if;
  if not peut_programmer(f) then raise exception 'droits:Cette fiche doit d’abord être validée par un admin'; end if;
  if p_module is not null and not exists (
    select 1 from module m join atelier a on a.projet_id = m.projet_id join groupe g on g.atelier_id = a.id where m.id = p_module and g.id = p_groupe) then
    raise exception 'droits:Ce module n’appartient pas au projet de l’atelier';
  end if;
  insert into session_evaluation (fiche_id, groupe_id, module_id, mode, mode_correction, statut, classement_affiche, etape)
  values (p_fiche, p_groupe, p_module, 'libre', f.mode_correction, 'brouillon', f.type <> 'satisfaction', 'attente');
end $$;

-- ---------------------------------------------------------------------
-- Lectures enrichies
-- ---------------------------------------------------------------------
-- Les élèves gardent l'accès à leurs ateliers après le camp (espace d'apprentissage)
create or replace function ateliers_eleve() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_eleve uuid := eleve_courant();
begin
  if v_eleve is null then raise exception 'code_inconnu'; end if;
  return jsonb_strip_nulls(coalesce((
    select jsonb_agg(x.j order by x.cle) from (
      select g.date::text || ' ' || to_char(g.heure_debut, 'HH24:MI') as cle,
        jsonb_build_object(
          'atelier', to_jsonb(a), 'groupe', j_groupe(g), 'technologie', to_jsonb(t),
          'projet', (select jsonb_build_object('id', p.id, 'titre_fr', p.titre_fr, 'titre_en', p.titre_en) from projet p where p.id = a.projet_id),
          'modules', case when a.projet_id is null then '[]' else j_modules(a.projet_id, false) end,
          'activites', coalesce((
            select jsonb_agg(
              j_detail_session(s.id) || jsonb_build_object(
                'nb_questions', (select count(*) from fiche_question fq where fq.fiche_id = s.fiche_id),
                'tentative', (select to_jsonb(tt) from tentative tt where tt.session_id = s.id and tt.eleve_id = v_eleve))
              order by rang_session(s), s.cree_le)
            from session_evaluation s where s.groupe_id = g.id), '[]')) as j
      from inscription i
      join groupe g on g.id = i.groupe_id
      join atelier a on a.id = g.atelier_id
      join technologie t on t.id = a.technologie_id
      where i.eleve_id = v_eleve) x), '[]'));
end $$;

-- Contenu d'un cours pour l'élève : seulement si l'un de ses ateliers suit ce projet et a démarré
create or replace function cours_eleve(p_cours uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_eleve uuid := eleve_courant(); c cours;
begin
  if v_eleve is null then raise exception 'code_inconnu'; end if;
  select * into c from cours where id = p_cours;
  if c.id is null or not exists (
    select 1 from inscription i join groupe g on g.id = i.groupe_id join atelier a on a.id = g.atelier_id
    join module m on m.projet_id = a.projet_id
    where i.eleve_id = v_eleve and m.id = c.module_id and g.statut <> 'a_venir') then
    raise exception 'atelier_inactif';
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'cours', j_cours(c, true),
    'module', (select to_jsonb(m) from module m where m.id = c.module_id)));
end $$;

create or replace function progression(p_session uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(f.type, jsonb_build_object('score', coalesce(t.score, 0), 'score_max', coalesce(t.score_max, 0))), '{}')
  from session_evaluation s0
  join session_evaluation s on s.groupe_id = s0.groupe_id and s.module_id is not distinct from s0.module_id and s.cours_id is null
  join fiche f on f.id = s.fiche_id and f.type in ('pretest', 'posttest')
  join tentative t on t.session_id = s.id and t.eleve_id = eleve_courant() and t.statut <> 'en_cours'
  where s0.id = p_session
$$;

create or replace function detail_groupe(p_groupe uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g groupe; v_projet uuid;
begin
  if not peut_piloter(p_groupe) then raise exception 'droits:Ce groupe n’est pas le vôtre'; end if;
  select * into g from groupe where id = p_groupe;
  select projet_id into v_projet from atelier where id = g.atelier_id;
  return jsonb_strip_nulls(j_groupe_formateur(g, (select gf.role from groupe_formateur gf where gf.groupe_id = g.id and gf.utilisateur_id = moi())) || jsonb_build_object(
    'formateurs', coalesce((
      select jsonb_agg(jsonb_build_object('utilisateur', to_jsonb(u), 'role', gf.role) order by gf.role, u.nom)
      from groupe_formateur gf join utilisateur u on u.id = gf.utilisateur_id where gf.groupe_id = p_groupe), '[]'),
    'eleves', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.nom, e.prenom)
      from inscription i join eleve e on e.id = i.eleve_id where i.groupe_id = p_groupe), '[]'),
    'projet', (select jsonb_build_object('id', p.id, 'titre_fr', p.titre_fr) from projet p where p.id = v_projet),
    'modules', case when v_projet is null then '[]' else j_modules(v_projet, true) end,
    'activites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'session', to_jsonb(s), 'fiche', to_jsonb(f),
        'nb_questions', (select count(*) from fiche_question fq where fq.fiche_id = f.id),
        'nb_soumises', (select count(*) from tentative t where t.session_id = s.id and t.statut <> 'en_cours'),
        'nb_en_cours', (select count(*) from tentative t where t.session_id = s.id and t.statut = 'en_cours'))
        order by rang_session(s), s.cree_le)
      from session_evaluation s join fiche f on f.id = s.fiche_id
      where s.groupe_id = p_groupe), '[]')));
end $$;

create or replace function structure_camp(p_camp uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not est_admin_camp(p_camp) then raise exception 'droits:Réservé aux admins de ce camp'; end if;
  return jsonb_strip_nulls(coalesce((
    select jsonb_agg(x.j order by x.cle nulls last) from (
      select (select min(g.date::text || ' ' || to_char(g.heure_debut, 'HH24:MI')) from groupe g where g.atelier_id = a.id) as cle,
        jsonb_build_object('atelier', to_jsonb(a), 'technologie', to_jsonb(t),
          'projet', (select j_projet_resume(p) from projet p where p.id = a.projet_id),
          'groupes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'groupe', j_groupe(g),
            'formateurs', coalesce((select jsonb_agg(jsonb_build_object('utilisateur', to_jsonb(u), 'role', gf.role) order by gf.role, u.nom)
                                    from groupe_formateur gf join utilisateur u on u.id = gf.utilisateur_id where gf.groupe_id = g.id), '[]'),
            'nb_eleves', (select count(*) from inscription i where i.groupe_id = g.id)) order by g.date, g.heure_debut)
          from groupe g where g.atelier_id = a.id), '[]')) as j
      from atelier a join technologie t on t.id = a.technologie_id where a.camp_id = p_camp) x), '[]'));
end $$;

create or replace function export_resultats(p_camp uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not est_admin_camp(p_camp) then raise exception 'droits:Réservé aux admins de ce camp'; end if;
  return jsonb_strip_nulls(coalesce((
    select jsonb_agg(jsonb_build_object(
      'eleve', to_jsonb(e),
      'ecole', (select ec.nom from ecole ec where ec.id = e.ecole_id),
      'atelier', a.titre_fr, 'groupe', g.nom, 'date', g.date,
      'module', m.titre_fr, 'module_ordre', m.ordre, 'cours', c.titre_fr,
      'type', f.type, 'fiche', f.titre_fr,
      'score', t.score, 'score_max', t.score_max, 'temps_total_ms', t.temps_total_ms, 'statut', t.statut)
      order by g.date, a.titre_fr, g.nom, e.nom, e.prenom, rang_session(s))
    from atelier a
    join groupe g on g.atelier_id = a.id
    join inscription i on i.groupe_id = g.id
    join eleve e on e.id = i.eleve_id
    join session_evaluation s on s.groupe_id = g.id
    join fiche f on f.id = s.fiche_id and f.type in ('pretest', 'quiz', 'posttest')
    left join module m on m.id = s.module_id
    left join cours c on c.id = s.cours_id
    left join tentative t on t.session_id = s.id and t.eleve_id = e.id
    where a.camp_id = p_camp), '[]'));
end $$;

-- ---------------------------------------------------------------------
-- Droits : liste blanche complète
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  -- élèves
  connexion_eleve(text), changer_langue(langue_interface), ateliers_eleve(), charger_session(uuid),
  demarrer_tentative(uuid, langue_interface), enregistrer_reponse(uuid, uuid, uuid[], text, int),
  soumettre_tentative(uuid), tentative_de(uuid), progression(uuid), classement(uuid, int),
  rejoindre_pilote(uuid, langue_interface), repondre_pilote(uuid, uuid, uuid[], text), etat_pilote(uuid),
  classement_en_direct(uuid, int), cours_eleve(uuid),
  -- comptes du personnel
  mon_profil(), creer_mon_profil(text, text, text), liste_personnel(), attribuer_role(uuid, role_utilisateur, uuid), retirer_role(uuid),
  -- pilotage
  groupes_personnel(), detail_groupe(uuid), resultats_session(uuid), changer_statut_groupe(uuid, statut_groupe),
  changer_statut_session(uuid, statut_session), changer_affichage_classement(uuid, boolean), changer_mode_session(uuid, mode_session),
  piloter(uuid, text), ajouter_activite(uuid, uuid), ajouter_activite(uuid, uuid, uuid), retirer_activite(uuid),
  -- fiches
  fiches_visibles(), charger_fiche(uuid), enregistrer_fiche(jsonb), dupliquer_fiche(uuid), soumettre_fiche(uuid),
  valider_fiche(uuid), refuser_fiche(uuid, text), supprimer_fiche(uuid),
  -- projets
  projets(), charger_projet(uuid), enregistrer_projet(jsonb), soumettre_projet(uuid), valider_projet(uuid),
  refuser_projet(uuid, text), supprimer_projet(uuid), rattacher_projet(uuid, uuid),
  -- camp
  camps(), enregistrer_camp(jsonb), structure_camp(uuid), enregistrer_atelier(jsonb), enregistrer_groupe(jsonb, jsonb),
  supprimer_groupe(uuid), formateurs(), eleves_camp(uuid), enregistrer_eleve(uuid, jsonb, jsonb, uuid[]),
  importer_eleves(uuid, jsonb, uuid[], text), export_resultats(uuid),
  -- référentiels
  ecoles(), langues(), identites_eleves(), technologies(), competences(uuid), ajouter_competence(uuid, text, text),
  -- utilisée par les règles du stockage de fichiers (0010)
  est_personnel()
to authenticated;
