// =====================================================================
// Edge Function « generer-cours » (Supabase, Deno)
//
// Lit le PDF d'un cours et propose : un résumé, une carte mentale, des cartes
// d'apprentissage et un quiz. Le formateur relit tout avant qu'un admin valide.
//
// Le fournisseur d'IA et le modèle se choisissent dans l'application (Réglages IA).
// Les clés sont des secrets de la fonction, jamais envoyés au navigateur :
//   GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY
//
// Fichier autonome (aucune dépendance) : il se colle tel quel dans l'éditeur
// des Edge Functions du tableau de bord Supabase.
// =====================================================================

export type Fournisseur = 'gemini' | 'anthropic' | 'openai'

export interface NoeudCarte { titre: string; enfants?: NoeudCarte[] }
export interface CarteApprentissage { recto: string; verso: string }
export interface QuestionGeneree { enonce: string; multiple: boolean; choix: { texte: string; correct: boolean }[]; explication?: string }
export interface ContenuGenere {
  resume: string
  carte_mentale: NoeudCarte
  cartes: CarteApprentissage[]
  quiz: QuestionGeneree[]
}

const MO = 1024 * 1024

/**
 * Taille maximale du PDF par fournisseur. Gemini reçoit les gros PDF par son service de fichiers
 * (jusqu'à 50 Mo, la limite du dépôt) ; Claude et OpenAI les reçoivent dans la requête, encodés en base64.
 */
export const PDF_MAX_OCTETS: Record<Fournisseur, number> = { gemini: 50 * MO, anthropic: 22 * MO, openai: 25 * MO }

/** Au-delà, Gemini passe par son service de fichiers plutôt que d'envoyer le PDF dans la requête. */
export const GEMINI_INLINE_MAX = 14 * MO

export const tailleMo = (octets: number) => `${(octets / MO).toFixed(1).replace('.', ',')} Mo`

/** Message quand le PDF dépasse la limite du fournisseur choisi. */
export function messageTropLourd(f: Fournisseur, octets: number): string {
  const max = Math.round(PDF_MAX_OCTETS[f] / MO)
  const conseil = f === 'gemini'
    ? 'découpez-le en plusieurs cours, ou réduisez la taille des images (export « PDF léger »).'
    : 'choisissez Gemini dans Réglages IA (jusqu’à 50 Mo), ou découpez-le en plusieurs cours.'
  return `PDF de ${tailleMo(octets)}, trop lourd pour ${f} (${max} Mo au plus) : ${conseil}`
}

/** Le PDF tel qu'il est transmis : dans la requête (base64) ou déjà envoyé au service de fichiers de Gemini. */
export type SourcePdf = { base64: string } | { uriGemini: string }

export const consigne = (titre: string, langue: 'fr' | 'en') => {
  const fr = langue === 'fr'
  return `Tu prépares des supports d'apprentissage pour des enfants et adolescents de 8 à 16 ans, en Afrique francophone,
à partir du PDF de cours joint (titre : « ${titre} »). Écris en ${fr ? 'français' : 'anglais'}, avec des phrases courtes et un vocabulaire simple.
Règle pédagogique : ne commence jamais par une définition. Pars d'une situation familière pour un enfant africain
(la maison, le marché, l'école, le quartier, le téléphone…), puis amène la notion.
Appuie-toi uniquement sur le contenu du PDF : n'invente ni chiffre ni fait.

Réponds uniquement avec un objet JSON valide, sans texte autour, de cette forme :
{
  "resume": "4 à 6 phrases qui donnent envie de lire le cours",
  "carte_mentale": { "titre": "idée centrale", "enfants": [ { "titre": "branche", "enfants": [ { "titre": "détail" } ] } ] },
  "cartes": [ { "recto": "question ou mot-clé", "verso": "réponse courte" } ],
  "quiz": [ { "enonce": "question", "multiple": false, "choix": [ { "texte": "réponse", "correct": true } ], "explication": "pourquoi" } ]
}
Contraintes : carte mentale de 3 niveaux au plus, 3 à 6 branches, 2 à 5 mots par nœud ;
8 à 12 cartes ; 8 questions de quiz, 4 choix chacune, au moins une bonne réponse
(« multiple » vaut true seulement s'il y en a plusieurs), mauvaises réponses plausibles.`
}

/** Extrait l'objet JSON d'une réponse, même entourée de ```json … ``` ou de texte. */
export function extraireJson(texte: string): unknown {
  const sansClotures = texte.replace(/```(?:json)?/gi, '')
  const debut = sansClotures.indexOf('{')
  const fin = sansClotures.lastIndexOf('}')
  if (debut < 0 || fin <= debut) throw new Error('La réponse de l’IA ne contient pas de JSON.')
  return JSON.parse(sansClotures.slice(debut, fin + 1))
}

const texte = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function noeud(v: unknown, profondeur: number): NoeudCarte | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  const titre = texte(o.titre, 120)
  if (!titre) return undefined
  const enfants = profondeur < 3 && Array.isArray(o.enfants)
    ? o.enfants.slice(0, 8).map((e) => noeud(e, profondeur + 1)).filter((e): e is NoeudCarte => !!e)
    : []
  return enfants.length ? { titre, enfants } : { titre }
}

/** Vérifie et nettoie le contenu proposé : on ne garde que ce qui est bien formé. */
export function normaliser(brut: unknown): ContenuGenere {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
  const carte = noeud(o.carte_mentale, 0)
  const cartes = (Array.isArray(o.cartes) ? o.cartes : [])
    .map((c) => ({ recto: texte((c as Record<string, unknown>)?.recto, 200), verso: texte((c as Record<string, unknown>)?.verso, 400) }))
    .filter((c) => c.recto && c.verso)
    .slice(0, 20)
  const quiz = (Array.isArray(o.quiz) ? o.quiz : []).map((q) => {
    const x = (q ?? {}) as Record<string, unknown>
    const choix = (Array.isArray(x.choix) ? x.choix : [])
      .map((c) => ({ texte: texte((c as Record<string, unknown>)?.texte, 200), correct: (c as Record<string, unknown>)?.correct === true }))
      .filter((c) => c.texte)
      .slice(0, 6)
    const nbCorrects = choix.filter((c) => c.correct).length
    return { enonce: texte(x.enonce, 400), multiple: nbCorrects > 1, choix, explication: texte(x.explication, 400) || undefined }
  }).filter((q) => q.enonce && q.choix.length >= 2 && q.choix.some((c) => c.correct)).slice(0, 15)
  const resume = texte(o.resume, 1200)
  if (!carte && !cartes.length && !quiz.length) throw new Error('L’IA n’a rien proposé d’exploitable. Réessayez, ou changez de modèle.')
  return { resume, carte_mentale: carte ?? { titre: 'Cours' }, cartes, quiz }
}

/** Base64 par morceaux (un PDF de plusieurs Mo dépasse la taille d'arguments de String.fromCharCode). */
export function enBase64(octets: Uint8Array): string {
  let binaire = ''
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000))
  return btoa(binaire)
}

type Appel = { url: string; init: RequestInit; lire: (json: any) => string }

/** Requête vers chaque fournisseur : PDF en base64 + consigne. */
export function requete(f: Fournisseur, modele: string, cle: string, pdf: SourcePdf | undefined, invite: string): Appel {
  const pdf64 = pdf && 'base64' in pdf ? pdf.base64 : undefined
  if (f === 'gemini') {
    const parts: unknown[] = []
    if (pdf && 'uriGemini' in pdf) parts.push({ file_data: { mime_type: 'application/pdf', file_uri: pdf.uriGemini } })
    else if (pdf64) parts.push({ inline_data: { mime_type: 'application/pdf', data: pdf64 } })
    parts.push({ text: invite })
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': cle },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: pdf ? { responseMimeType: 'application/json' } : {} }),
      },
      lire: (j) => (j?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join(''),
    }
  }
  if (f === 'anthropic') {
    const content: unknown[] = []
    if (pdf64) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf64 } })
    content.push({ type: 'text', text: invite })
    return {
      url: 'https://api.anthropic.com/v1/messages',
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': cle, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: modele, max_tokens: 8000, messages: [{ role: 'user', content }] }),
      },
      lire: (j) => (j?.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join(''),
    }
  }
  const content: unknown[] = []
  if (pdf64) content.push({ type: 'input_file', filename: 'cours.pdf', file_data: `data:application/pdf;base64,${pdf64}` })
  content.push({ type: 'input_text', text: invite })
  return {
    url: 'https://api.openai.com/v1/responses',
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cle}` },
      body: JSON.stringify({ model: modele, input: [{ role: 'user', content }] }),
    },
    lire: (j) => (j?.output ?? []).flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? [])
      .filter((c: { type: string }) => c.type === 'output_text').map((c: { text?: string }) => c.text ?? '').join(''),
  }
}

/**
 * Envoie un gros PDF au service de fichiers de Gemini (envoi « resumable » en une fois),
 * attend qu'il soit prêt et renvoie son adresse. Le fichier s'efface seul chez Google après 48 h.
 */
export async function envoyerFichierGemini(cle: string, octets: Uint8Array, nom: string, recuperer: typeof fetch = fetch): Promise<string> {
  const base = 'https://generativelanguage.googleapis.com'
  const debut = await recuperer(`${base}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': cle, 'content-type': 'application/json',
      'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(octets.length), 'X-Goog-Upload-Header-Content-Type': 'application/pdf',
    },
    body: JSON.stringify({ file: { display_name: nom.slice(0, 100) } }),
  })
  const adresse = debut.headers.get('x-goog-upload-url')
  if (!debut.ok || !adresse) throw new Error(erreurFournisseur('gemini', debut.status, await debut.text()))
  const envoi = await recuperer(adresse, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize', 'content-length': String(octets.length) },
    body: octets as unknown as BodyInit,
  })
  const brut = await envoi.text()
  if (!envoi.ok) throw new Error(erreurFournisseur('gemini', envoi.status, brut))
  const recu = JSON.parse(brut)?.file as { name: string; uri: string; state?: string } | undefined
  if (!recu?.uri) throw new Error('Gemini n’a pas accepté le PDF.')
  let fichier = recu
  // un PDF est en général prêt aussitôt ; sinon on attend quelques secondes
  for (let i = 0; fichier.state === 'PROCESSING' && i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1500))
    const etat = await recuperer(`${base}/v1beta/${fichier.name}`, { headers: { 'x-goog-api-key': cle } })
    if (etat.ok) fichier = { ...fichier, ...(await etat.json()) }
  }
  if (fichier.state === 'FAILED') throw new Error('Gemini n’a pas réussi à lire ce PDF.')
  return fichier.uri
}

/** Message d'erreur lisible à partir de la réponse d'un fournisseur. */
export function erreurFournisseur(f: Fournisseur, statut: number, corps: string): string {
  let detail = ''
  try { const j = JSON.parse(corps); detail = j?.error?.message ?? j?.error?.type ?? '' } catch { detail = corps.slice(0, 200) }
  if (statut === 401 || statut === 403) return `Clé ${f} refusée : vérifiez le secret dans Supabase.`
  if (statut === 404) return `Modèle introuvable chez ${f} : vérifiez son nom dans les Réglages IA.`
  if (statut === 429) return `Quota ${f} atteint : réessayez plus tard, ou changez de fournisseur.`
  if (statut === 413) return 'PDF trop lourd pour ce fournisseur : découpez-le.'
  return `Erreur ${f} (${statut})${detail ? ` : ${detail}` : ''}`
}

const NOMS_CLES: Record<Fournisseur, string> = { gemini: 'GEMINI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY' }

// ---------------------------------------------------------------------
// Serveur (seulement quand le fichier tourne dans Supabase)
// ---------------------------------------------------------------------
declare const Deno: { env: { get(nom: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void } | undefined

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
}
const repondre = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'content-type': 'application/json' } })

async function servir(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return repondre({ erreur: 'Méthode non permise' }, 405)
  const env = (n: string) => Deno?.env.get(n)
  const base = env('SUPABASE_URL')
  const jeton = req.headers.get('authorization')
  const apikey = req.headers.get('apikey') ?? env('SUPABASE_ANON_KEY') ?? ''
  if (!base || !jeton) return repondre({ erreur: 'Connectez-vous à l’espace formateur.' }, 401)

  // les droits sont vérifiés par la base, avec le jeton de l'appelant
  const rpc = async (nom: string) => {
    const r = await fetch(`${base}/rest/v1/rpc/${nom}`, {
      method: 'POST', headers: { apikey, authorization: jeton, 'content-type': 'application/json' }, body: '{}',
    })
    return r.ok ? r.json() : undefined
  }
  if ((await rpc('peut_generer')) !== true) return repondre({ erreur: 'Réservé au personnel du camp.' }, 403)
  const reglage = (await rpc('reglage_ia')) as { fournisseur: Fournisseur; modele: string } | undefined
  if (!reglage) return repondre({ erreur: 'Réglages IA introuvables : exécutez la migration 0011.' }, 500)

  let corps: { action?: string; chemin?: string; titre?: string; langue?: 'fr' | 'en' }
  try { corps = await req.json() } catch { return repondre({ erreur: 'Requête illisible' }, 400) }

  const disponibles = Object.fromEntries((Object.keys(NOMS_CLES) as Fournisseur[]).map((f) => [f, !!env(NOMS_CLES[f])]))
  if (corps.action === 'etat') return repondre({ reglage, fournisseurs: disponibles })

  const cle = env(NOMS_CLES[reglage.fournisseur])
  if (!cle) return repondre({ erreur: `Aucune clé pour ${reglage.fournisseur} : ajoutez le secret ${NOMS_CLES[reglage.fournisseur]} dans Supabase, ou choisissez un autre fournisseur.` }, 400)

  const appeler = async (pdf: SourcePdf | undefined, invite: string) => {
    const a = requete(reglage.fournisseur, reglage.modele, cle, pdf, invite)
    const r = await fetch(a.url, a.init)
    const brut = await r.text()
    if (!r.ok) throw new Error(erreurFournisseur(reglage.fournisseur, r.status, brut))
    return a.lire(JSON.parse(brut))
  }

  try {
    if (corps.action === 'tester') {
      const t = await appeler(undefined, 'Réponds seulement par le mot : prêt')
      return repondre({ ok: true, fournisseur: reglage.fournisseur, modele: reglage.modele, reponse: t.slice(0, 100) })
    }
    if (corps.action !== 'generer') return repondre({ erreur: 'Action inconnue' }, 400)
    const chemin = corps.chemin ?? ''
    if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.pdf$/i.test(chemin)) return repondre({ erreur: 'PDF introuvable : déposez-le d’abord.' }, 400)
    const pdf = await fetch(`${base}/storage/v1/object/public/cours/${chemin}`)
    if (!pdf.ok) return repondre({ erreur: 'Le PDF n’a pas pu être lu dans le stockage.' }, 400)
    const octets = new Uint8Array(await pdf.arrayBuffer())
    if (octets.length > PDF_MAX_OCTETS[reglage.fournisseur]) return repondre({ erreur: messageTropLourd(reglage.fournisseur, octets.length) }, 400)
    const source: SourcePdf = reglage.fournisseur === 'gemini' && octets.length > GEMINI_INLINE_MAX
      ? { uriGemini: await envoyerFichierGemini(cle, octets, corps.titre || 'cours') }
      : { base64: enBase64(octets) }
    const reponse = await appeler(source, consigne(corps.titre?.slice(0, 200) || 'Cours', corps.langue === 'en' ? 'en' : 'fr'))
    const contenu = normaliser(extraireJson(reponse))
    return repondre({ contenu, fournisseur: reglage.fournisseur, modele: reglage.modele })
  } catch (e) {
    return repondre({ erreur: e instanceof Error ? e.message : 'La génération a échoué.' }, 502)
  }
}

if (typeof Deno !== 'undefined') Deno.serve(servir)
