import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { staff } from '../data'
import type { ResumeProjet } from '../types'
import { useStaff } from './contexteStaff'
import { libelleValidationProjet } from './libelles'

/** Bibliothèque des projets (projet → modules → cours), réutilisables d'un camp à l'autre. */
export function BanqueProjets() {
  const { moi } = useStaff()
  const [projets, setProjets] = useState<ResumeProjet[]>()
  const [recherche, setRecherche] = useState('')

  useEffect(() => { if (moi) staff.projets(moi).then(setProjets) }, [moi])

  const visibles = useMemo(() => (projets ?? [])
    .filter((p) => !recherche.trim() || p.projet.titre_fr.toLowerCase().includes(recherche.trim().toLowerCase())),
  [projets, recherche])

  if (!moi) return null

  return (
    <section>
      <div className="titre-avec-action">
        <h1 className="titre-l">Projets</h1>
        <Link className="bouton bouton-principal" to="/formateur/projets/nouveau">Créer un projet</Link>
      </div>
      <p className="aide">
        Un projet (ex. « Distributeur de jus connecté ») se découpe en modules, chacun avec son prétest, son quiz, son post-test
        et ses cours (support PDF, code à copier, quiz du cours). Une fois validé par un admin, il se rattache à un atelier de n’importe quel camp.
      </p>
      <div className="filtres">
        <label className="sr-only" htmlFor="recherche-projet">Rechercher</label>
        <input id="recherche-projet" className="champ" type="search" placeholder="Rechercher un projet…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </div>
      {!projets && <p className="aide">Chargement…</p>}
      {projets && visibles.length === 0 && <p className="vide">{projets.length ? 'Aucun projet ne correspond.' : 'Aucun projet pour l’instant. Créez le premier.'}</p>}
      <div className="tableau-defilant">
        <table className="tableau">
          <thead>
            <tr><th>Projet</th><th>Technologie</th><th className="nombre">Modules</th><th className="nombre">Cours</th><th className="nombre">Ateliers</th><th>État</th><th>Auteur</th></tr>
          </thead>
          <tbody>
            {visibles.map((p) => (
              <tr key={p.projet.id}>
                <td><Link className="lien" to={`/formateur/projets/${p.projet.id}`}>{p.projet.titre_fr}</Link></td>
                <td>{p.technologie?.nom_fr ?? '—'}</td>
                <td className="nombre">{p.nb_modules}</td>
                <td className="nombre">{p.nb_cours}</td>
                <td className="nombre">{p.nb_ateliers}</td>
                <td><span className={`etat-fiche etat-fiche-${p.projet.statut_validation}`}>{libelleValidationProjet[p.projet.statut_validation]}</span></td>
                <td>{p.auteur}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
