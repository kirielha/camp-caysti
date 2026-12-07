-- Données au format 0008 (parties d'atelier), pour vérifier leur reprise en projet par 0009
insert into pays (id, nom, code_iso) values ('99000000-0000-4000-8000-000000000001', 'Pays reprise', 'ZZ');
insert into ville (id, pays_id, nom) values ('99000000-0000-4000-8000-000000000002', '99000000-0000-4000-8000-000000000001', 'Ville reprise');
insert into technologie (id, nom_fr, nom_en) values ('99000000-0000-4000-8000-000000000003', 'IoT reprise', 'IoT');
insert into camp (id, ville_id, nom, date_debut, date_fin) values ('99000000-0000-4000-8000-000000000004', '99000000-0000-4000-8000-000000000002', 'Camp reprise', '2026-11-10', '2026-11-20');
insert into atelier (id, camp_id, technologie_id, titre_fr) values ('99000000-0000-4000-8000-000000000005', '99000000-0000-4000-8000-000000000004', '99000000-0000-4000-8000-000000000003', 'Distributeur de jus');
insert into groupe (id, atelier_id, nom, date, heure_debut, heure_fin) values ('99000000-0000-4000-8000-000000000006', '99000000-0000-4000-8000-000000000005', 'Jour 1', '2026-11-10', '09:00', '12:00');
insert into auth.users (id, email) values ('99000000-0000-4000-8000-000000000010', 'reprise@exemple.org');
insert into utilisateur (id, nom, prenom, email) values ('99000000-0000-4000-8000-000000000010', 'Reprise', 'R', 'reprise@exemple.org');
insert into fiche (id, titre_fr, type, technologie_id, visibilite, statut_validation, auteur_id, validee_par, validee_le) values
  ('99000000-0000-4000-8000-000000000007', 'Prétest IoT', 'pretest', '99000000-0000-4000-8000-000000000003', 'officielle', 'validee', '99000000-0000-4000-8000-000000000010', '99000000-0000-4000-8000-000000000010', now());
insert into partie (id, atelier_id, ordre, titre_fr, fiche_pretest_id) values
  ('99000000-0000-4000-8000-000000000008', '99000000-0000-4000-8000-000000000005', 1, 'IoT', '99000000-0000-4000-8000-000000000007'),
  ('99000000-0000-4000-8000-000000000009', '99000000-0000-4000-8000-000000000005', 2, 'Programmation', null);
insert into ressource (partie_id, ordre, titre, contenu) values ('99000000-0000-4000-8000-000000000008', 1, 'LED', 'void setup() {}');
-- le déroulé 0008 a créé l'activité du prétest dans le groupe
select appliquer_deroule('99000000-0000-4000-8000-000000000006');
