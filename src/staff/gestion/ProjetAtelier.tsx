import { useState } from 'react'
import { Link } from 'react-router-dom'
import { staff } from '../../data'
import { ErreurDroits } from '../../data/staffRepository'
import type { AtelierDuCamp, Personnel, ResumeProjet } from '../../types'

/**
 * Projet suivi par l'atelier : ses modules, cours et tests arrivent (fermés) dans chaque groupe,
 * y compris les groupes créés plus tard. Le coach les ouvre au moment voulu.
 */
export function ProjetAtelier({ a, projets, moi, onChange }: {
  a: AtelierDuCamp; projets: ResumeProjet[]; moi: Personnel; onChange: () => Promise<unknown>
}) {
  const [choix, setChoix] = useState('')
  const [erreur, setErreur] = useState<string>()
  const valides = projets.filter((p) => p.projet.statut_validation === 'validee')

  const agir = async (f: () => Promise<unknown>) => {
    setErreur(undefined)
    try { await f(); await onChange() } catch (e) { setErreur(e instanceof ErreurDroits ? e.message : 'L’enregistrement a échoué.') }
  }

  return (
    <div className="parties-atelier">
      <p className="sous-titre-gestion">Projet suivi</p>
      {a.projet ? (
        <div className="partie-gestion">
          <div>
            <p><strong>{a.projet.projet.titre_fr}</strong></p>
            <p className="aide">{a.projet.nb_modules} module(s), {a.projet.nb_cours} cours</p>
          </div>
          <div className="groupe-gestion-actions">
            <Link className="lien" to={`/formateur/projets/${a.projet.projet.id}`}>Voir le projet</Link>
            <button type="button" className="lien lien-danger" onClick={() => {
              if (window.confirm('Détacher ce projet ? Les activités déjà programmées restent dans les groupes.')) {
                void agir(() => staff.rattacherProjet(a.atelier.id, undefined, moi))
              }
            }}>Détacher</button>
          </div>
        </div>
      ) : (
        <form className="ajout-role" onSubmit={(e) => { e.preventDefault(); if (choix) void agir(() => staff.rattacherProjet(a.atelier.id, choix, moi)) }}>
          <label className="sr-only" htmlFor={`projet-${a.atelier.id}`}>Projet</label>
          <select id={`projet-${a.atelier.id}`} className="champ" value={choix} onChange={(e) => setChoix(e.target.value)}>
            <option value="">{valides.length ? 'Choisir un projet validé…' : 'Aucun projet validé pour l’instant'}</option>
            {valides.map((p) => <option key={p.projet.id} value={p.projet.id}>{p.projet.titre_fr} ({p.nb_modules} module(s))</option>)}
          </select>
          <button className="bouton" disabled={!choix}>Rattacher</button>
          <Link className="lien" to="/formateur/projets">Bibliothèque de projets</Link>
        </form>
      )}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </div>
  )
}
