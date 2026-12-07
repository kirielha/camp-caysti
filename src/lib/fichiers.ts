/** Nom de fichier sûr pour le stockage : sans accents ni espaces. */
export const nomDeFichier = (nom: string) =>
  nom.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'fichier'

/** Taille lisible : « 2,4 Mo ». */
export const tailleLisible = (octets: number) =>
  octets < 1024 * 1024 ? `${Math.max(1, Math.round(octets / 1024))} Ko` : `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`

/** Limite par fichier de la formule gratuite de Supabase. */
export const TAILLE_MAX_FICHIER = 50 * 1024 * 1024
