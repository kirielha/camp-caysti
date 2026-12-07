// Bibliothèque de projets en stockage local : mêmes règles que la migration 0009.
import { nouvelId } from '../lib/ids'
import type { Cours, ModuleAvecCours, ResumeProjet, SessionEvaluation, TypeFiche } from '../types'
import type { BaseCamp, CoursStocke } from './db'

/** Cours complet : ressources et champs calculés ; sans contenu, seulement la structure. */
export async function coursComplet(db: BaseCamp, c: CoursStocke, contenu: boolean): Promise<Cours> {
  const ressources = contenu ? (await db.ressource.where('cours_id').equals(c.id).toArray()).sort((a, b) => a.ordre - b.ordre) : []
  const base: Cours = {
    ...c, ressources, a_pdf: !!c.pdf, a_carte_mentale: !!c.carte_mentale, nb_cartes: c.cartes?.length ?? 0,
  }
  if (!contenu) { delete base.pdf; delete base.carte_mentale; delete base.cartes }
  return base
}

export async function modulesDe(db: BaseCamp, projetId: string | undefined, contenu: boolean): Promise<ModuleAvecCours[]> {
  if (!projetId) return []
  const modules = (await db.module.where('projet_id').equals(projetId).toArray()).sort((a, b) => a.ordre - b.ordre)
  return Promise.all(modules.map(async (module) => ({
    module,
    cours: await Promise.all((await db.cours.where('module_id').equals(module.id).toArray())
      .sort((a, b) => a.ordre - b.ordre).map((c) => coursComplet(db, c, contenu))),
  })))
}

export async function resumeProjet(db: BaseCamp, projetId: string): Promise<ResumeProjet | undefined> {
  const projet = await db.projet.get(projetId)
  if (!projet) return undefined
  const modules = await db.module.where('projet_id').equals(projet.id).toArray()
  const auteur = projet.auteur_id ? await db.utilisateur.get(projet.auteur_id) : undefined
  return {
    projet,
    auteur: auteur ? `${auteur.prenom} ${auteur.nom}` : '—',
    technologie: projet.technologie_id ? await db.technologie.get(projet.technologie_id) : undefined,
    nb_modules: modules.length,
    nb_cours: await db.cours.where('module_id').anyOf(modules.map((m) => m.id)).count(),
    nb_ateliers: (await db.atelier.toArray()).filter((a) => a.projet_id === projet.id).length,
  }
}

const RANG: Record<TypeFiche, number> = { pretest: 0, quiz: 500, posttest: 600, satisfaction: 700 }

/** Ordre du déroulé : module, puis prétest, quiz des cours, quiz du module, post-test (activités hors module à la fin). */
export async function comparateurDeroule(db: BaseCamp) {
  const modules = new Map((await db.module.toArray()).map((m) => [m.id, m.ordre]))
  const cours = new Map((await db.cours.toArray()).map((c) => [c.id, c.ordre]))
  const rang = (s: SessionEvaluation, type: TypeFiche) =>
    (modules.get(s.module_id ?? '') ?? 1e6) * 1000 + (s.cours_id ? 100 + (cours.get(s.cours_id) ?? 0) : RANG[type])
  return (a: { session: SessionEvaluation; fiche: { type: TypeFiche } }, b: { session: SessionEvaluation; fiche: { type: TypeFiche } }) =>
    rang(a.session, a.fiche.type) - rang(b.session, b.fiche.type)
}

/** Les fiches validées du projet de l'atelier deviennent des activités fermées du groupe, si elles n'y sont pas déjà. */
export async function appliquerDeroule(db: BaseCamp, groupeId: string) {
  const groupe = await db.groupe.get(groupeId)
  const atelier = groupe && await db.atelier.get(groupe.atelier_id)
  if (!groupe || !atelier?.projet_id) return
  const existantes = await db.session_evaluation.where('groupe_id').equals(groupeId).toArray()
  const voulues: { module_id: string; cours_id?: string; fiche_id?: string }[] = []
  for (const m of (await db.module.where('projet_id').equals(atelier.projet_id).toArray()).sort((a, b) => a.ordre - b.ordre)) {
    for (const f of [m.fiche_pretest_id, m.fiche_quiz_id, m.fiche_posttest_id]) voulues.push({ module_id: m.id, fiche_id: f })
    for (const c of await db.cours.where('module_id').equals(m.id).toArray()) voulues.push({ module_id: m.id, cours_id: c.id, fiche_id: c.fiche_quiz_id })
  }
  for (const v of voulues) {
    if (!v.fiche_id) continue
    if (existantes.some((s) => s.fiche_id === v.fiche_id && s.module_id === v.module_id && (s.cours_id ?? undefined) === v.cours_id)) continue
    const fiche = await db.fiche.get(v.fiche_id)
    if (fiche?.statut_validation !== 'validee') continue
    const session: SessionEvaluation = {
      id: nouvelId(), fiche_id: fiche.id, groupe_id: groupeId, module_id: v.module_id, cours_id: v.cours_id, mode: 'libre',
      mode_correction: fiche.mode_correction, statut: 'brouillon', classement_affiche: fiche.type !== 'satisfaction', etape: 'attente',
    }
    await db.session_evaluation.add(session)
    existantes.push(session)
  }
}

export async function appliquerDerouleProjet(db: BaseCamp, projetId: string) {
  for (const a of (await db.atelier.toArray()).filter((x) => x.projet_id === projetId)) {
    for (const g of await db.groupe.where('atelier_id').equals(a.id).toArray()) await appliquerDeroule(db, g.id)
  }
}

const urls = new Map<string, string>()

/** Adresse d'un fichier gardé dans le navigateur (mode démo) ; les fichiers d'exemple sont servis par l'application. */
export async function urlFichierLocal(db: BaseCamp, chemin: string): Promise<string> {
  if (/^(https?:|data:|blob:)/.test(chemin)) return chemin
  const deja = urls.get(chemin)
  if (deja) return deja
  const f = await db.fichier.get(chemin)
  if (!f) return `${import.meta.env.BASE_URL}${chemin.replace(/^\//, '')}`
  const url = URL.createObjectURL(f.donnees)
  urls.set(chemin, url)
  return url
}
