import { useState } from 'react'
import { Link } from 'react-router-dom'
import { staff } from '../data'
import { ErreurDroits, type SaisieCours } from '../data/staffRepository'
import { ficheDepuisQuiz } from '../lib/quizGenere'
import type { CarteApprentissage, NoeudCarte, Personnel } from '../types'

/**
 * Génération par l'IA à partir du PDF du cours : résumé, carte mentale, cartes et quiz.
 * Tout arrive dans les champs du cours pour relecture ; le quiz devient une fiche brouillon.
 */
export function BlocGeneration({ c, moi, technologieId, maj, onFicheCreee }: {
  c: SaisieCours; moi: Personnel; technologieId?: string
  maj: (patch: Partial<SaisieCours>) => void; onFicheCreee: () => void
}) {
  const [etat, setEtat] = useState<'repos' | 'en_cours'>('repos')
  const [message, setMessage] = useState<{ type: 'ok' | 'erreur'; texte: string; fiche?: string }>()

  const generer = async () => {
    if (!c.pdf) return
    const deja = c.carte_mentale || c.cartes?.length || c.resume_fr || c.fiche_quiz_id
    if (deja && !window.confirm('Remplacer le résumé, la carte mentale, les cartes et le quiz de ce cours par une nouvelle proposition de l’IA ?')) return
    setEtat('en_cours'); setMessage(undefined)
    try {
      const { contenu, fournisseur, modele } = await staff.genererContenuCours(c.pdf, c.titre_fr, 'fr', moi)
      let ficheId: string | undefined
      if (contenu.quiz.length) {
        ficheId = await staff.enregistrerFiche(ficheDepuisQuiz(contenu.quiz, c.titre_fr || 'Cours', technologieId), moi)
        onFicheCreee()
      }
      maj({
        resume_fr: contenu.resume || c.resume_fr, carte_mentale: contenu.carte_mentale, cartes: contenu.cartes,
        ...(ficheId ? { fiche_quiz_id: ficheId } : {}),
      })
      setMessage({
        type: 'ok', fiche: ficheId,
        texte: `Proposition de ${fournisseur} (${modele}) : ${contenu.cartes.length} cartes, ${contenu.quiz.length} questions. Relisez tout ci-dessous, puis enregistrez le projet.`
          + (ficheId ? ' Le quiz est une fiche brouillon : relisez-la et soumettez-la pour validation.' : ''),
      })
    } catch (e) {
      setMessage({ type: 'erreur', texte: e instanceof ErreurDroits ? e.message : 'La génération a échoué. Vérifiez la connexion et réessayez.' })
    } finally {
      setEtat('repos')
    }
  }

  return (
    <div className="bloc-generation">
      <button type="button" className="bouton bouton-ia" disabled={!c.pdf || etat === 'en_cours'} onClick={() => void generer()}>
        {etat === 'en_cours' ? 'L’IA lit le PDF… (jusqu’à une minute)' : '✦ Générer avec l’IA'}
      </button>
      {!c.pdf && <span className="aide">Déposez d’abord le PDF du cours.</span>}
      {message && (
        <p className={message.type === 'ok' ? 'message-ok' : 'erreur'} role={message.type === 'ok' ? 'status' : 'alert'}>
          {message.texte}{' '}
          {message.fiche && <Link className="lien" to={`/formateur/fiches/${message.fiche}`} target="_blank">Ouvrir le quiz</Link>}
        </p>
      )}
    </div>
  )
}

/** Édition de la carte mentale : renommer, ajouter ou retirer des idées. */
export function EditeurCarteMentale({ carte, onChange }: { carte: NoeudCarte; onChange: (c?: NoeudCarte) => void }) {
  const remplacer = (n: NoeudCarte, chemin: number[], f: (x: NoeudCarte) => NoeudCarte | undefined): NoeudCarte | undefined => {
    if (!chemin.length) return f(n)
    const [i, ...reste] = chemin
    const enfants = (n.enfants ?? []).map((e, k) => (k === i ? remplacer(e, reste, f) : e)).filter((e): e is NoeudCarte => !!e)
    return { ...n, enfants }
  }
  const agir = (chemin: number[], f: (x: NoeudCarte) => NoeudCarte | undefined) => onChange(remplacer(carte, chemin, f))

  const ligne = (n: NoeudCarte, chemin: number[]) => (
    <li key={chemin.join('.')}>
      <div className="carte-edition-ligne">
        <input className="champ" aria-label="Idée" value={n.titre} onChange={(e) => agir(chemin, (x) => ({ ...x, titre: e.target.value }))} />
        {chemin.length < 3 && (
          <button type="button" className="lien" onClick={() => agir(chemin, (x) => ({ ...x, enfants: [...(x.enfants ?? []), { titre: 'Nouvelle idée' }] }))}>+ branche</button>
        )}
        {chemin.length > 0 && <button type="button" className="lien lien-danger" onClick={() => agir(chemin, () => undefined)}>Retirer</button>}
      </div>
      {(n.enfants ?? []).length > 0 && <ul>{(n.enfants ?? []).map((e, i) => ligne(e, [...chemin, i]))}</ul>}
    </li>
  )

  return (
    <div className="carte-edition">
      <ul className="carte-edition-arbre">{ligne(carte, [])}</ul>
      <button type="button" className="lien lien-danger" onClick={() => { if (window.confirm('Retirer toute la carte mentale ?')) onChange(undefined) }}>Retirer la carte mentale</button>
    </div>
  )
}

/** Édition des cartes d'apprentissage (recto / verso). */
export function EditeurCartes({ cartes, onChange }: { cartes: CarteApprentissage[]; onChange: (c: CarteApprentissage[]) => void }) {
  const majCarte = (i: number, patch: Partial<CarteApprentissage>) => onChange(cartes.map((c, k) => (k === i ? { ...c, ...patch } : c)))
  return (
    <div className="cartes-edition">
      {cartes.map((c, i) => (
        <div key={i} className="carte-edition-ligne">
          <span className="aide">{i + 1}.</span>
          <input className="champ" aria-label={`Carte ${i + 1}, recto`} value={c.recto} placeholder="Recto (question)" onChange={(e) => majCarte(i, { recto: e.target.value })} />
          <input className="champ" aria-label={`Carte ${i + 1}, verso`} value={c.verso} placeholder="Verso (réponse)" onChange={(e) => majCarte(i, { verso: e.target.value })} />
          <button type="button" className="lien lien-danger" onClick={() => onChange(cartes.filter((_, k) => k !== i))}>Retirer</button>
        </div>
      ))}
      <button type="button" className="lien" onClick={() => onChange([...cartes, { recto: '', verso: '' }])}>+ Ajouter une carte</button>
    </div>
  )
}
