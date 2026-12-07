-- =====================================================================
-- 0011 — Génération de contenus de cours par l'IA
-- Le super-admin choisit le fournisseur (Gemini, Anthropic, OpenAI) et le modèle.
-- Les clés d'API ne sont jamais en base : ce sont des secrets des Edge Functions
-- (GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY), lus par la fonction « generer-cours ».
-- =====================================================================

create table reglage_ia (
  id           int primary key default 1 check (id = 1),
  fournisseur  text not null default 'gemini' check (fournisseur in ('gemini', 'anthropic', 'openai')),
  modele       text not null default 'gemini-3.5-flash',
  modifie_par  uuid references utilisateur(id),
  modifie_le   timestamptz not null default now()
);
insert into reglage_ia (id) values (1);

alter table reglage_ia enable row level security;
revoke all on reglage_ia from anon, authenticated;

create or replace function reglage_ia() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform exiger_personnel();
  return (select jsonb_build_object('fournisseur', fournisseur, 'modele', modele) from reglage_ia where id = 1);
end $$;

create or replace function changer_reglage_ia(p_fournisseur text, p_modele text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not est_super_admin() then raise exception 'droits:Seul un super-admin choisit l’IA'; end if;
  if p_fournisseur not in ('gemini', 'anthropic', 'openai') then raise exception 'droits:Fournisseur inconnu'; end if;
  if coalesce(trim(p_modele), '') !~ '^[A-Za-z0-9._:/-]{2,80}$' then raise exception 'droits:Nom de modèle invalide'; end if;
  update reglage_ia set fournisseur = p_fournisseur, modele = trim(p_modele), modifie_par = moi(), modifie_le = now() where id = 1;
end $$;

-- Utilisée par la fonction « generer-cours » avec le jeton de l'appelant
create or replace function peut_generer() returns boolean
language sql stable security definer set search_path = public as $$
  select est_personnel()
$$;

revoke execute on function reglage_ia(), changer_reglage_ia(text, text), peut_generer() from public, anon;
grant execute on function reglage_ia(), changer_reglage_ia(text, text), peut_generer() to authenticated;
