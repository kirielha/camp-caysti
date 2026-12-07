import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BlocCode } from '../../components/BlocCode'
import { CarteMentale } from '../../components/CarteMentale'
import { CartesApprentissage } from '../../components/CartesApprentissage'
import { repo } from '../../data'
import { useCamp } from '../../contexte'
import { traduire } from '../../i18n/textes'
import type { CoursPourEleve, SessionPourEleve } from '../../types'

const LecteurPdf = lazy(() => import('../../components/LecteurPdf').then((m) => ({ default: m.LecteurPdf })))

/** Un cours : support PDF page par page, code à copier, quiz du cours. */
export function PageCours() {
  const { coursId } = useParams()
  const { eleve, langue, t } = useCamp()
  const [donnees, setDonnees] = useState<CoursPourEleve>()
  const [urlPdf, setUrlPdf] = useState<string>()
  const [quiz, setQuiz] = useState<SessionPourEleve[]>([])
  const [erreur, setErreur] = useState(false)

  useEffect(() => {
    if (!eleve || !coursId) return
    let actif = true
    repo.coursPourEleve(eleve.id, coursId).then(async (d) => {
      if (!actif) return
      setDonnees(d)
      if (d.cours.pdf) { const u = await repo.urlFichier(d.cours.pdf); if (actif) setUrlPdf(u) }
    }, () => { if (actif) setErreur(true) })
    repo.ateliersPourEleve(eleve.id).then((ateliers) => {
      if (actif) setQuiz(ateliers.flatMap((a) => a.activites.filter((s) => s.session.cours_id === coursId)))
    }, () => {})
    return () => { actif = false }
  }, [eleve, coursId])

  if (!eleve) return null
  if (erreur) {
    return (
      <section className="page-cours">
        <p className="vide">{t.coursIntrouvable}</p>
        <Link className="lien" to="/eleve">{t.retourAteliers}</Link>
      </section>
    )
  }
  if (!donnees) return <p className="aide">{t.chargement}</p>
  const { cours, module } = donnees
  const resume = traduire(cours, 'resume', langue)

  return (
    <section className="page-cours">
      <Link className="lien" to="/eleve">‹ {t.retourAteliers}</Link>
      <header className="page-cours-entete">
        <p className="page-cours-module">{traduire(module, 'titre', langue)}</p>
        <h1 className="titre-xl">{traduire(cours, 'titre', langue)}</h1>
        {resume && <p>{resume}</p>}
      </header>

      {urlPdf && (
        <div className="bloc-cours">
          <h2>{t.contenuPdf}</h2>
          <Suspense fallback={<p className="aide">{t.chargementPdf}</p>}>
            <LecteurPdf url={urlPdf} libelles={t} cleMemoire={`camp-caysti:page:${eleve.id}:${cours.id}`} />
          </Suspense>
        </div>
      )}

      {cours.carte_mentale && (
        <div className="bloc-cours">
          <h2>{t.contenuCarte}</h2>
          <CarteMentale carte={cours.carte_mentale} libelles={t} />
        </div>
      )}

      {cours.cartes && cours.cartes.length > 0 && (
        <div className="bloc-cours">
          <h2>{t.contenuCartes}</h2>
          <CartesApprentissage cartes={cours.cartes} libelles={t} />
        </div>
      )}

      {cours.ressources.length > 0 && (
        <div className="bloc-cours ressources">
          <h2>{t.aCopier}</h2>
          {cours.ressources.map((r) => <BlocCode key={r.id} r={r} libelles={t} />)}
        </div>
      )}

      {quiz.map((s) => {
        const fait = s.tentative && s.tentative.statut !== 'en_cours'
        const ouvert = s.session.statut === 'ouverte'
        return (
          <div key={s.session.id} className="bloc-cours">
            <h2>{t.quizDuCours}</h2>
            <p>{traduire(s.fiche, 'titre', langue)}</p>
            {fait ? (
              <p className="activite-score">{t.scoreSur(s.tentative?.score ?? 0, s.tentative?.score_max ?? 0)}</p>
            ) : ouvert ? (
              <Link className="bouton bouton-principal" to={`/eleve/session/${s.session.id}`}>{s.tentative ? t.reprendre : t.commencer}</Link>
            ) : (
              <p className="aide">{s.session.statut === 'fermee' ? t.activiteFermee : t.pasEncoreOuvert}</p>
            )}
          </div>
        )
      })}
    </section>
  )
}
