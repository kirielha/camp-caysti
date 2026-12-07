-- Bibliothèque de projets : projet → modules → cours, rattachement à un atelier, espace élève, export
\echo '--- Projets'
do $$
declare
  v_pre uuid := 'f0000000-0000-4000-8000-000000000011';
  v_post uuid := 'f0000000-0000-4000-8000-000000000012';
  v_quiz uuid := 'f0000000-0000-4000-8000-000000000001';
  v_projet uuid := '70000000-0000-4000-8000-000000000001';
  v_m1 uuid := '71000000-0000-4000-8000-000000000001';
  v_m2 uuid := '71000000-0000-4000-8000-000000000002';
  v_c1 uuid := '72000000-0000-4000-8000-000000000001';
  v_c2 uuid := '72000000-0000-4000-8000-000000000002';
  d jsonb;
  saisie jsonb;
  q text := $j$[{"id":"e%s000000-0000-4000-8000-000000000001","type":"qcm_unique","enonce_fr":"Une LED…","duree_secondes":20,"points":1,"mode_bareme":"tout_ou_rien",
                 "choix":[{"id":"e%s100000-0000-4000-8000-000000000001","texte_fr":"éclaire","est_correct":true},{"id":"e%s100000-0000-4000-8000-000000000002","texte_fr":"mesure","est_correct":false}]}]$j$;
begin
  -- un formateur prépare ses fiches et son projet
  perform test.comme('a0000000-0000-4000-8000-000000000002');
  perform enregistrer_fiche(jsonb_build_object('fiche', jsonb_build_object('id', v_pre, 'titre_fr', 'Prétest IoT', 'type', 'pretest',
    'technologie_id', test.id('tech_rob'), 'visibilite', 'partagee', 'mode_correction', 'ia_definitive'), 'questions', format(q, '8', '8', '8')::jsonb));
  perform enregistrer_fiche(jsonb_build_object('fiche', jsonb_build_object('id', v_post, 'titre_fr', 'Post-test IoT', 'type', 'posttest',
    'technologie_id', test.id('tech_rob'), 'visibilite', 'partagee', 'mode_correction', 'ia_definitive'), 'questions', format(q, '9', '9', '9')::jsonb));

  saisie := jsonb_build_object(
    'projet', jsonb_build_object('id', v_projet, 'titre_fr', 'Distributeur de jus connecté', 'technologie_id', test.id('tech_rob')),
    'modules', jsonb_build_array(
      jsonb_build_object('id', v_m1, 'titre_fr', 'IoT', 'fiche_pretest_id', v_pre, 'fiche_quiz_id', v_quiz, 'fiche_posttest_id', v_post,
        'depot_types', jsonb_build_array('photo', 'video'), 'depot_consigne_fr', 'Filmez votre montage',
        'cours', jsonb_build_array(
          jsonb_build_object('id', v_c1, 'titre_fr', 'Les capteurs', 'pdf', 'capteurs.pdf', 'fiche_quiz_id', v_quiz,
            'ressources', jsonb_build_array(jsonb_build_object('titre', 'Allumer la LED', 'langage', 'arduino', 'contenu', E'void setup() {\n  pinMode(13, OUTPUT);\n}'),
                                            jsonb_build_object('titre', 'vide', 'contenu', '  '))),
          jsonb_build_object('id', v_c2, 'titre_fr', 'La pompe'))),
      jsonb_build_object('id', v_m2, 'titre_fr', 'Programmation')));

  perform test.ok(test.erreur(format('select enregistrer_projet(%L)', jsonb_set(saisie, '{modules,0,fiche_quiz_id}', to_jsonb(v_pre)))) like 'droits:La fiche « Prétest IoT » n’a pas le bon type%',
                  'une fiche du mauvais type est refusée dans un module');
  perform enregistrer_projet(saisie);
  d := charger_projet(v_projet);
  perform test.ok(d -> 'projet' ->> 'statut_validation' = 'brouillon' and (d ->> 'nb_modules')::int = 2 and (d ->> 'nb_cours')::int = 2, 'projet enregistré en brouillon');
  perform test.ok(jsonb_array_length(d -> 'modules' -> 0 -> 'cours' -> 0 -> 'ressources') = 1, 'code vide ignoré');
  perform test.ok(d -> 'modules' -> 0 -> 'module' -> 'depot_types' = '["photo", "video"]', 'types de dépôt du module enregistrés');
  perform test.ok(test.erreur(format('select rattacher_projet(%L, %L)', 'b0000000-0000-4000-8000-000000000001', v_projet)) like 'droits:%', 'un formateur ne rattache pas de projet');

  perform soumettre_projet(v_projet);
  perform test.comme('a0000000-0000-4000-8000-000000000001');
  perform test.ok(test.erreur(format('select rattacher_projet(%L, %L)', 'b0000000-0000-4000-8000-000000000001', v_projet)) = 'droits:Choisissez un projet validé par un admin',
                  'un projet non validé ne se rattache pas');
  perform test.ok(test.erreur(format('select refuser_projet(%L, %L)', v_projet, ' ')) like 'droits:Expliquez%', 'un refus demande un commentaire');
  perform valider_projet(v_projet);
  perform rattacher_projet('b0000000-0000-4000-8000-000000000001', v_projet);

  -- les fiches non validées (prétest, post-test) n'entrent pas encore dans le déroulé
  d := detail_groupe('c0000000-0000-4000-8000-000000000001');
  perform test.ok((select count(*) from jsonb_array_elements(d -> 'activites') a where a -> 'session' ->> 'module_id' = v_m1::text) = 2,
                  'déroulé : seules les fiches validées (quiz du module et quiz du cours)');
  perform test.comme('a0000000-0000-4000-8000-000000000002');
  perform soumettre_fiche(v_pre); perform soumettre_fiche(v_post);
  perform test.comme('a0000000-0000-4000-8000-000000000001');
  perform valider_fiche(v_pre); perform valider_fiche(v_post);
  perform valider_projet(v_projet);   -- revalider recopie le déroulé
  d := detail_groupe('c0000000-0000-4000-8000-000000000001');
  perform test.ok((select count(*) from jsonb_array_elements(d -> 'activites') a where a -> 'session' ->> 'module_id' = v_m1::text) = 4,
                  'déroulé complet du module : prétest, quiz du cours, quiz, post-test');
  perform test.ok((select string_agg(a -> 'fiche' ->> 'type' || coalesce('/' || left(a -> 'session' ->> 'cours_id', 2), ''), ',')
                   from jsonb_array_elements(d -> 'activites') a where a -> 'session' ->> 'module_id' = v_m1::text) = 'pretest,quiz/72,quiz,posttest',
                  'ordre du déroulé');
  perform test.ok(d -> 'projet' ->> 'titre_fr' = 'Distributeur de jus connecté' and d -> 'modules' -> 0 -> 'cours' -> 0 -> 'ressources' -> 0 ->> 'contenu' like 'void setup%',
                  'le coach voit le projet et le code');

  -- un admin modifie le projet validé : il reste validé, un module retiré disparaît des groupes
  perform enregistrer_projet(jsonb_set(saisie, '{modules}', jsonb_build_array(saisie -> 'modules' -> 0)));
  d := charger_projet(v_projet);
  perform test.ok(d -> 'projet' ->> 'statut_validation' = 'validee' and (d ->> 'nb_modules')::int = 1,
                  'module retiré du projet');
  perform enregistrer_projet(saisie);

  perform enregistrer_groupe('{"id":"c0000000-0000-4000-8000-000000000003","atelier_id":"b0000000-0000-4000-8000-000000000001","nom":"Jour 2","date":"2026-12-02","heure_debut":"09:00","heure_fin":"12:00"}', '[]');
  perform test.ok(jsonb_array_length(detail_groupe('c0000000-0000-4000-8000-000000000003') -> 'activites') = 4, 'un nouveau groupe reçoit le déroulé du projet');
  perform test.ok((select count(*) from jsonb_array_elements(projets()) p where p -> 'projet' ->> 'id' = v_projet::text and (p ->> 'nb_ateliers')::int = 1) = 1,
                  'bibliothèque : projet utilisé par un atelier');
  perform test.ok(test.erreur(format('select supprimer_projet(%L)', v_projet)) like 'droits:Ce projet est utilisé%', 'un projet utilisé ne se supprime pas');
  perform test.ok(test.erreur(format('select ajouter_activite(%L, %L, %L)', 'c0000000-0000-4000-8000-000000000001', v_quiz, gen_random_uuid())) like 'droits:Ce module%',
                  'activité rattachée à un module d’un autre projet refusée');
end $$;

\echo '--- Élève : espace d’apprentissage'
do $$
declare a jsonb; c jsonb;
begin
  perform test.comme('d0000000-0000-4000-8000-000000000001', true);
  select x into a from jsonb_array_elements(ateliers_eleve()) x where x -> 'groupe' ->> 'id' = 'c0000000-0000-4000-8000-000000000001';
  perform test.ok(a -> 'projet' ->> 'titre_fr' = 'Distributeur de jus connecté' and a -> 'modules' -> 0 -> 'module' ->> 'titre_fr' = 'IoT', 'l’élève voit le projet et ses modules');
  perform test.ok(a -> 'modules' -> 0 -> 'cours' -> 0 ->> 'pdf' is null and (a -> 'modules' -> 0 -> 'cours' -> 0 ->> 'a_pdf')::boolean, 'la liste ne livre pas le contenu des cours');
  c := cours_eleve('72000000-0000-4000-8000-000000000001');
  perform test.ok(c -> 'cours' ->> 'pdf' = 'capteurs.pdf' and jsonb_array_length(c -> 'cours' -> 'ressources') = 1, 'contenu du cours : PDF et code');
  perform test.ok(c -> 'module' ->> 'titre_fr' = 'IoT', 'le cours rappelle son module');
  perform test.ok(test.erreur(format('select cours_eleve(%L)', gen_random_uuid())) = 'atelier_inactif', 'cours inconnu refusé');
  perform test.ok(test.erreur(format('select enregistrer_projet(%L)', '{"projet":{"titre_fr":"X"}}')) like 'droits:%', 'une tablette élève ne crée pas de projet');
  perform test.ok(test.erreur(format('select appliquer_deroule(%L)', 'c0000000-0000-4000-8000-000000000001')) like 'permission denied%', 'déroulé : fonction interne fermée');
  perform test.ok(test.erreur(format('select export_resultats(%L)', test.id('camp'))) like 'droits:%', 'une tablette élève n’exporte pas');
  perform test.ok(not est_personnel(), 'une tablette élève n’est pas du personnel (stockage fermé)');
end $$;

\echo '--- Export des résultats'
do $$
declare x jsonb;
begin
  perform test.comme('a0000000-0000-4000-8000-000000000001');
  perform test.ok(est_personnel(), 'un admin est du personnel');
  x := export_resultats(test.id('camp'));
  perform test.ok(exists (select 1 from jsonb_array_elements(x) l where l ->> 'module' = 'IoT' and l ->> 'type' = 'pretest' and l -> 'eleve' ->> 'prenom' = 'Ama'),
                  'export : une ligne par élève, module et activité');
  perform test.ok(exists (select 1 from jsonb_array_elements(x) l where l ->> 'cours' = 'Les capteurs' and l ->> 'type' = 'quiz'), 'export : quiz du cours');
  perform rattacher_projet('b0000000-0000-4000-8000-000000000001', null);
  perform supprimer_groupe('c0000000-0000-4000-8000-000000000003');
  perform supprimer_projet('70000000-0000-4000-8000-000000000001');
  perform test.ok(jsonb_array_length(projets()) = 0, 'projet détaché puis supprimé');
end $$;

\echo 'Tests des projets passés.'
