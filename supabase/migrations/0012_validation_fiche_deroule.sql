-- =====================================================================
-- 0012 — Une fiche validée après coup arrive dans les groupes
-- Ex. : le quiz créé par l'IA pour un cours est validé après le projet ;
-- les ateliers qui suivent ce projet reçoivent alors l'activité (fermée).
-- =====================================================================

create or replace function valider_fiche(p_fiche uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not est_admin() then raise exception 'droits:Seul un admin peut valider une fiche'; end if;
  update fiche set statut_validation = 'validee', visibilite = 'officielle', validee_par = moi(), validee_le = now(), commentaire_validation = null
  where id = p_fiche;
  perform appliquer_deroule_projet(p.id) from projet p
  where p.statut_validation = 'validee' and exists (
    select 1 from module m left join cours c on c.module_id = m.id
    where m.projet_id = p.id
      and p_fiche in (m.fiche_pretest_id, m.fiche_quiz_id, m.fiche_posttest_id, c.fiche_quiz_id));
end $$;
