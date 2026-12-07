\echo '--- Réglages de l’IA'
do $$
begin
  perform test.comme('a0000000-0000-4000-8000-000000000002');
  perform test.ok(reglage_ia() ->> 'fournisseur' = 'gemini', 'réglage par défaut : Gemini');
  perform test.ok(peut_generer(), 'un formateur peut générer');
  perform test.ok(test.erreur($q$select changer_reglage_ia('anthropic', 'claude-sonnet-5-5')$q$) like 'droits:Seul un super-admin%', 'un formateur ne change pas d’IA');
  perform test.comme('a0000000-0000-4000-8000-000000000001');
  perform changer_reglage_ia('anthropic', 'claude-sonnet-5-5');
  perform test.ok(reglage_ia() = '{"fournisseur": "anthropic", "modele": "claude-sonnet-5-5"}', 'le super-admin choisit Anthropic');
  perform test.ok(test.erreur($q$select changer_reglage_ia('autre', 'x1')$q$) = 'droits:Fournisseur inconnu', 'fournisseur inconnu refusé');
  perform test.ok(test.erreur($q$select changer_reglage_ia('openai', 'gpt 5; drop')$q$) = 'droits:Nom de modèle invalide', 'nom de modèle vérifié');
  perform test.comme('d0000000-0000-4000-8000-000000000001', true);
  perform test.ok(not peut_generer(), 'une tablette élève ne génère pas');
  perform test.ok(test.erreur('select reglage_ia()') like 'droits:%', 'une tablette élève ne lit pas le réglage');
end $$;
\echo 'Tests de l’IA passés.'
