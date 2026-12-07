\echo '--- Reprise des parties en projet (0009)'
do $$
declare v_projet uuid;
begin
  select projet_id into v_projet from atelier where id = '99000000-0000-4000-8000-000000000005';
  if v_projet is null then raise exception 'ÉCHEC reprise : atelier sans projet'; end if;
  if (select statut_validation from projet where id = v_projet) <> 'validee' then raise exception 'ÉCHEC reprise : projet non validé'; end if;
  if (select count(*) from module where projet_id = v_projet) <> 2 then raise exception 'ÉCHEC reprise : modules'; end if;
  if (select titre_fr from module where id = '99000000-0000-4000-8000-000000000008') <> 'IoT' then raise exception 'ÉCHEC reprise : identifiant du module'; end if;
  if (select r.contenu from ressource r join cours c on c.id = r.cours_id where c.module_id = '99000000-0000-4000-8000-000000000008') <> 'void setup() {}' then
    raise exception 'ÉCHEC reprise : code à copier';
  end if;
  if (select module_id from session_evaluation where groupe_id = '99000000-0000-4000-8000-000000000006') <> '99000000-0000-4000-8000-000000000008' then
    raise exception 'ÉCHEC reprise : activité du groupe';
  end if;
  raise notice 'ok  reprise des parties en modules';
  -- nettoyage, pour que le scénario parte d'une base vide
  delete from session_evaluation where groupe_id = '99000000-0000-4000-8000-000000000006';
  delete from camp where id = '99000000-0000-4000-8000-000000000004';
  delete from projet where id = v_projet;
  delete from fiche where id = '99000000-0000-4000-8000-000000000007';
  delete from utilisateur where id = '99000000-0000-4000-8000-000000000010';
  delete from auth.users where id = '99000000-0000-4000-8000-000000000010';
  delete from technologie where id = '99000000-0000-4000-8000-000000000003';
  delete from ville where id = '99000000-0000-4000-8000-000000000002';
  delete from pays where id = '99000000-0000-4000-8000-000000000001';
end $$;
