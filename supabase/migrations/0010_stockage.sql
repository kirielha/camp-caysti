-- =====================================================================
-- 0010 — Stockage des fichiers de cours (PDF, images, audio)
-- Espace « cours » public en lecture (les élèves lisent sans compte Google),
-- écriture réservée au personnel qui a un rôle.
-- Taille maximale par fichier : 50 Mo (limite de la formule gratuite de Supabase).
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cours', 'cours', true, 52428800,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "cours : le personnel dépose" on storage.objects;
drop policy if exists "cours : le personnel remplace" on storage.objects;
drop policy if exists "cours : le personnel supprime" on storage.objects;

create policy "cours : le personnel dépose" on storage.objects
  for insert to authenticated with check (bucket_id = 'cours' and public.est_personnel());
create policy "cours : le personnel remplace" on storage.objects
  for update to authenticated using (bucket_id = 'cours' and public.est_personnel());
create policy "cours : le personnel supprime" on storage.objects
  for delete to authenticated using (bucket_id = 'cours' and public.est_personnel());
