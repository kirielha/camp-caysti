import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { staff } from '../data'
import { ErreurDroits, type ResumeFiche, type SaisieCours, type SaisieModule, type SaisieProjet } from '../data/staffRepository'
import { peutModifierProjet, peutValider } from '../lib/droits'
import { TAILLE_MAX_FICHIER, tailleLisible } from '../lib/fichiers'
import { nouvelId } from '../lib/ids'
import type { Personnel, ProjetComplet, Technologie, TypeDepot, TypeFiche } from '../types'
import { useStaff } from './contexteStaff'
import { BlocGeneration, EditeurCarteMentale, EditeurCartes } from './GenerationCours'
import { libelleDepot, libelleValidationProjet } from './libelles'

const nouveauCours = (): SaisieCours => ({ id: nouvelId(), titre_fr: '', ressources: [] })
const nouveauModule = (): SaisieModule => ({
  id: nouvelId(), titre_fr: '', depot_types: [], depot_obligatoire: false, depot_max: 3, cours: [],
})

/** Saisie éditable à partir du projet chargé. */
function versSaisie(p: ProjetComplet): SaisieProjet {
  return {
    projet: { ...p.projet },
    modules: p.modules.map(({ module: m, cours }) => ({
      ...m,
      cours: cours.map((c) => ({
        id: c.id, titre_fr: c.titre_fr, titre_en: c.titre_en, resume_fr: c.resume_fr, resume_en: c.resume_en, pdf: c.pdf,
        fiche_quiz_id: c.fiche_quiz_id, carte_mentale: c.carte_mentale, cartes: c.cartes,
        ressources: c.ressources.map((r) => ({ titre: r.titre, langage: r.langage, contenu: r.contenu })),
      })),
    })),
  }
}

const deplacer = <T,>(liste: T[], i: number, sens: -1 | 1) => {
  const j = i + sens
  if (j < 0 || j >= liste.length) return liste
  const copie = [...liste]
  ;[copie[i], copie[j]] = [copie[j], copie[i]]
  return copie
}

/** Édition d'un projet entier : modules (tests, dépôt de projet) et cours (PDF, code, quiz). */
export function EditeurProjet() {
  const { projetId } = useParams()
  const { moi } = useStaff()
  const naviguer = useNavigate()
  const [charge, setCharge] = useState<ProjetComplet>()
  const [s, setS] = useState<SaisieProjet>()
  const [fiches, setFiches] = useState<ResumeFiche[]>([])
  const [technos, setTechnos] = useState<Technologie[]>([])
  const [message, setMessage] = useState<{ type: 'ok' | 'erreur'; texte: string }>()
  const [refus, setRefus] = useState('')
  const [modifie, setModifie] = useState(false)

  useEffect(() => {
    if (!moi) return
    staff.fichesVisibles(moi).then(setFiches)
    staff.technologies().then(setTechnos)
    if (projetId) {
      staff.chargerProjet(projetId, moi).then((p) => { setCharge(p); setS(versSaisie(p)) },
        (e) => setMessage({ type: 'erreur', texte: e instanceof ErreurDroits ? e.message : 'Projet introuvable.' }))
    } else {
      setS({ projet: { id: nouvelId(), titre_fr: '' }, modules: [nouveauModule()] })
    }
  }, [moi, projetId])

  if (!moi) return null
  if (!s) return message ? <p className="erreur">{message.texte}</p> : <p className="aide">Chargement…</p>

  const statut = charge?.projet.statut_validation ?? 'brouillon'
  const lectureSeule = !!charge && !peutModifierProjet(charge.projet, moi)
  const maj = (f: (x: SaisieProjet) => SaisieProjet) => { setS((x) => (x ? f(x) : x)); setModifie(true); setMessage(undefined) }
  const majModule = (i: number, patch: Partial<SaisieModule>) =>
    maj((x) => ({ ...x, modules: x.modules.map((m, k) => (k === i ? { ...m, ...patch } : m)) }))
  const majCours = (i: number, k: number, patch: Partial<SaisieCours>) =>
    majModule(i, { cours: s.modules[i].cours.map((c, n) => (n === k ? { ...c, ...patch } : c)) })

  const executer = async (action: () => Promise<unknown>, ok: string) => {
    setMessage(undefined)
    try {
      await action()
      const p = await staff.chargerProjet(s.projet.id, moi)
      setCharge(p); setS(versSaisie(p)); setModifie(false)
      setMessage({ type: 'ok', texte: ok })
      if (!projetId) naviguer(`/formateur/projets/${s.projet.id}`, { replace: true })
    } catch (e) {
      setMessage({ type: 'erreur', texte: e instanceof ErreurDroits ? e.message : 'L’action a échoué. Vérifiez la connexion et réessayez.' })
    }
  }
  const enregistrer = () => executer(() => staff.enregistrerProjet(s, moi), 'Projet enregistré.')

  return (
    <section className="editeur-projet">
      <Link className="lien" to="/formateur/projets">‹ Tous les projets</Link>
      <div className="titre-avec-action">
        <h1 className="titre-l">{s.projet.titre_fr || 'Nouveau projet'}</h1>
        {charge && <span className={`etat-fiche etat-fiche-${statut}`}>{libelleValidationProjet[statut]}</span>}
      </div>

      {charge?.projet.commentaire_validation && statut === 'refusee' && (
        <p className="encart"><strong>Remarque de l’admin :</strong> {charge.projet.commentaire_validation}</p>
      )}
      {lectureSeule && <p className="encart">Ce projet est validé : seul un admin peut le modifier.</p>}
      {charge && charge.nb_ateliers > 0 && !lectureSeule && (
        <p className="encart">Ce projet est suivi par {charge.nb_ateliers} atelier(s) : vos changements arrivent dans leurs groupes à l’enregistrement.</p>
      )}

      {statut === 'soumise' && peutValider(moi) && !modifie && (
        <div className="encart encart-decision">
          <p><strong>Projet soumis à validation.</strong> Relisez les modules et les cours ci-dessous, puis décidez.</p>
          <div className="decision">
            <button type="button" className="bouton bouton-principal" onClick={() => executer(() => staff.validerProjet(s.projet.id, moi), 'Projet validé : il peut être rattaché à un atelier.')}>
              Valider le projet
            </button>
            <div className="decision-refus">
              <label htmlFor="motif-refus-projet">Ou renvoyer à l’auteur avec une remarque</label>
              <textarea id="motif-refus-projet" className="champ-texte" rows={2} value={refus} onChange={(e) => setRefus(e.target.value)} placeholder="Ce qu’il faut corriger…" />
              <button type="button" className="bouton" disabled={!refus.trim()} onClick={() => executer(() => staff.refuserProjet(s.projet.id, refus, moi), 'Projet renvoyé à son auteur.')}>
                Renvoyer pour correction
              </button>
            </div>
          </div>
        </div>
      )}

      {message && <p className={message.type === 'ok' ? 'message-ok' : 'erreur'} role={message.type === 'ok' ? 'status' : 'alert'}>{message.texte}</p>}

      <form onSubmit={(e) => { e.preventDefault(); void enregistrer() }}>
        <fieldset className="editeur-champs" disabled={lectureSeule}>
          <div className="grille-champs">
            <label className="champ-groupe"><span>Titre (français)</span>
              <input className="champ" required value={s.projet.titre_fr} onChange={(e) => maj((x) => ({ ...x, projet: { ...x.projet, titre_fr: e.target.value } }))} placeholder="Distributeur de jus connecté" />
            </label>
            <label className="champ-groupe"><span>Titre (anglais, facultatif)</span>
              <input className="champ" value={s.projet.titre_en ?? ''} onChange={(e) => maj((x) => ({ ...x, projet: { ...x.projet, titre_en: e.target.value } }))} placeholder="Connected juice dispenser" />
            </label>
            <label className="champ-groupe"><span>Technologie</span>
              <select className="champ" value={s.projet.technologie_id ?? ''} onChange={(e) => maj((x) => ({ ...x, projet: { ...x.projet, technologie_id: e.target.value || undefined } }))}>
                <option value="">—</option>
                {technos.map((t) => <option key={t.id} value={t.id}>{t.nom_fr}</option>)}
              </select>
            </label>
            <label className="champ-groupe champ-large"><span>Description (facultatif)</span>
              <textarea className="champ-texte" rows={2} value={s.projet.description_fr ?? ''} onChange={(e) => maj((x) => ({ ...x, projet: { ...x.projet, description_fr: e.target.value } }))} />
            </label>
          </div>

          {s.modules.map((m, i) => (
            <EditeurModule key={m.id} m={m} numero={i + 1} total={s.modules.length} fiches={fiches} lectureSeule={lectureSeule}
              moi={moi} technologieId={s.projet.technologie_id} rechargerFiches={() => { void staff.fichesVisibles(moi).then(setFiches) }}
              maj={(patch) => majModule(i, patch)} majCours={(k, patch) => majCours(i, k, patch)}
              deplacer={(sens) => maj((x) => ({ ...x, modules: deplacer(x.modules, i, sens) }))}
              retirer={() => { if (window.confirm(`Retirer le module « ${m.titre_fr || i + 1} » et ses cours ?`)) maj((x) => ({ ...x, modules: x.modules.filter((_, k) => k !== i) })) }}
              deposer={async (k, fichier) => {
                if (fichier.size > TAILLE_MAX_FICHIER) { setMessage({ type: 'erreur', texte: `Fichier trop lourd (${tailleLisible(fichier.size)}) : 50 Mo au plus.` }); return }
                try {
                  const chemin = await staff.deposerFichierCours(m.cours[k].id, fichier, moi)
                  majCours(i, k, { pdf: chemin })
                  setMessage({ type: 'ok', texte: `« ${fichier.name} » déposé. Enregistrez le projet pour le garder.` })
                } catch (e) {
                  setMessage({ type: 'erreur', texte: e instanceof Error ? `Dépôt impossible : ${e.message}` : 'Dépôt impossible.' })
                }
              }}
            />
          ))}
          {!lectureSeule && (
            <button type="button" className="bouton bouton-ajout" onClick={() => maj((x) => ({ ...x, modules: [...x.modules, nouveauModule()] }))}>+ Ajouter un module</button>
          )}
        </fieldset>

        {!lectureSeule && (
          <div className="actions-formulaire barre-enregistrer">
            {charge && (statut === 'brouillon' || statut === 'refusee') && charge.projet.auteur_id === moi.id && (
              <button type="button" className="bouton" disabled={modifie} title={modifie ? 'Enregistrez d’abord' : undefined}
                onClick={() => executer(() => staff.soumettreProjet(s.projet.id, moi), 'Projet soumis : un admin va le relire.')}>
                Soumettre à validation
              </button>
            )}
            {charge && charge.nb_ateliers === 0 && (
              <button type="button" className="lien lien-danger" onClick={async () => {
                if (!window.confirm('Supprimer définitivement ce projet ?')) return
                try { await staff.supprimerProjet(s.projet.id, moi); naviguer('/formateur/projets') } catch (e) {
                  setMessage({ type: 'erreur', texte: e instanceof ErreurDroits ? e.message : 'Suppression impossible.' })
                }
              }}>Supprimer le projet</button>
            )}
            <button className="bouton bouton-principal">Enregistrer</button>
          </div>
        )}
      </form>
    </section>
  )
}

function ChoixFiche({ id, libelle, type, valeur, fiches, onChange }: {
  id: string; libelle: string; type: TypeFiche; valeur?: string; fiches: ResumeFiche[]; onChange: (v?: string) => void
}) {
  const liste = fiches.filter((f) => f.fiche.type === type)
  const choisie = fiches.find((f) => f.fiche.id === valeur)
  return (
    <label className="champ-groupe" htmlFor={id}><span>{libelle}</span>
      <select id={id} className="champ" value={valeur ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Aucune</option>
        {liste.map((f) => (
          <option key={f.fiche.id} value={f.fiche.id}>
            {f.fiche.titre_fr} ({f.nb_questions} q.){f.fiche.statut_validation !== 'validee' ? ' — pas encore validée' : ''}
          </option>
        ))}
      </select>
      {choisie && choisie.fiche.statut_validation !== 'validee' && (
        <small className="aide">Elle n’arrivera dans les groupes qu’une fois validée.</small>
      )}
    </label>
  )
}

function EditeurModule({ m, numero, total, fiches, lectureSeule, moi, technologieId, rechargerFiches, maj, majCours, deplacer, retirer, deposer }: {
  m: SaisieModule; numero: number; total: number; fiches: ResumeFiche[]; lectureSeule: boolean
  moi: Personnel; technologieId?: string; rechargerFiches: () => void
  maj: (patch: Partial<SaisieModule>) => void
  majCours: (k: number, patch: Partial<SaisieCours>) => void
  deplacer: (sens: -1 | 1) => void
  retirer: () => void
  deposer: (k: number, fichier: File) => Promise<void>
}) {
  const p = `module-${m.id}`
  const basculerDepot = (t: TypeDepot) =>
    maj({ depot_types: m.depot_types.includes(t) ? m.depot_types.filter((x) => x !== t) : [...m.depot_types, t] })

  return (
    <details className="bloc-module" open>
      <summary className="bloc-module-entete">
        <span className="partie-numero">Module {numero}</span> {m.titre_fr || 'Sans titre'}
        <span className="aide"> · {m.cours.length} cours</span>
      </summary>
      {!lectureSeule && (
        <div className="bloc-module-actions">
          <button type="button" className="lien" disabled={numero === 1} onClick={() => deplacer(-1)}>Monter</button>
          <button type="button" className="lien" disabled={numero === total} onClick={() => deplacer(1)}>Descendre</button>
          <button type="button" className="lien lien-danger" onClick={retirer}>Retirer le module</button>
        </div>
      )}
      <div className="grille-champs">
        <label className="champ-groupe"><span>Titre du module (français)</span>
          <input className="champ" required value={m.titre_fr} onChange={(e) => maj({ titre_fr: e.target.value })} placeholder="IoT" />
        </label>
        <label className="champ-groupe"><span>Titre (anglais, facultatif)</span>
          <input className="champ" value={m.titre_en ?? ''} onChange={(e) => maj({ titre_en: e.target.value })} />
        </label>
        <label className="champ-groupe champ-large"><span>Objectif, vu par les élèves (facultatif)</span>
          <input className="champ" value={m.objectif_fr ?? ''} onChange={(e) => maj({ objectif_fr: e.target.value })} placeholder="Brancher un capteur et lire sa valeur" />
        </label>
      </div>

      <p className="sous-titre-gestion">Tests notés du module</p>
      <div className="grille-champs">
        <ChoixFiche id={`${p}-pre`} libelle="Prétest" type="pretest" valeur={m.fiche_pretest_id} fiches={fiches} onChange={(v) => maj({ fiche_pretest_id: v })} />
        <ChoixFiche id={`${p}-quiz`} libelle="Quiz / évaluation interne" type="quiz" valeur={m.fiche_quiz_id} fiches={fiches} onChange={(v) => maj({ fiche_quiz_id: v })} />
        <ChoixFiche id={`${p}-post`} libelle="Post-test" type="posttest" valeur={m.fiche_posttest_id} fiches={fiches} onChange={(v) => maj({ fiche_posttest_id: v })} />
      </div>

      <p className="sous-titre-gestion">Cours</p>
      {m.cours.length === 0 && <p className="aide">Aucun cours : ajoutez-en un pour déposer un support PDF ou du code.</p>}
      {m.cours.map((c, k) => (
        <EditeurCours key={c.id} c={c} numero={`${numero}.${k + 1}`} premier={k === 0} dernier={k === m.cours.length - 1}
          fiches={fiches} lectureSeule={lectureSeule} maj={(patch) => majCours(k, patch)}
          moi={moi} technologieId={technologieId} rechargerFiches={rechargerFiches}
          deplacer={(sens) => maj({ cours: deplacerListe(m.cours, k, sens) })}
          retirer={() => { if (window.confirm(`Retirer le cours « ${c.titre_fr || k + 1} » ?`)) maj({ cours: m.cours.filter((_, n) => n !== k) }) }}
          deposer={(f) => deposer(k, f)} />
      ))}
      {!lectureSeule && <button type="button" className="lien" onClick={() => maj({ cours: [...m.cours, nouveauCours()] })}>+ Ajouter un cours</button>}

      <p className="sous-titre-gestion">Projet de démo déposé par les élèves</p>
      <fieldset className="cases">
        <legend className="sr-only">Ce que l’élève peut déposer</legend>
        {(Object.keys(libelleDepot) as TypeDepot[]).map((t) => (
          <label key={t} className="interrupteur"><input type="checkbox" checked={m.depot_types.includes(t)} onChange={() => basculerDepot(t)} /> {libelleDepot[t]}</label>
        ))}
      </fieldset>
      {m.depot_types.length === 0 ? (
        <p className="aide">Aucun dépôt pour ce module. Cochez ce que l’élève pourra déposer (photo, vidéo, lien…).</p>
      ) : (
        <div className="grille-champs">
          <label className="champ-groupe champ-large"><span>Consigne</span>
            <input className="champ" value={m.depot_consigne_fr ?? ''} onChange={(e) => maj({ depot_consigne_fr: e.target.value })} placeholder="Filme ton distributeur en marche (30 secondes)" />
          </label>
          <label className="champ-groupe"><span>Fichiers au plus</span>
            <input className="champ" type="number" min={1} max={20} value={m.depot_max} onChange={(e) => maj({ depot_max: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} />
          </label>
          <label className="interrupteur"><input type="checkbox" checked={m.depot_obligatoire} onChange={(e) => maj({ depot_obligatoire: e.target.checked })} /> Dépôt obligatoire</label>
        </div>
      )}
    </details>
  )
}

const deplacerListe = deplacer

function EditeurCours({ c, numero, premier, dernier, fiches, lectureSeule, moi, technologieId, rechargerFiches, maj, deplacer: bouger, retirer, deposer }: {
  c: SaisieCours; numero: string; premier: boolean; dernier: boolean; fiches: ResumeFiche[]; lectureSeule: boolean
  moi: Personnel; technologieId?: string; rechargerFiches: () => void
  maj: (patch: Partial<SaisieCours>) => void; deplacer: (sens: -1 | 1) => void; retirer: () => void; deposer: (f: File) => Promise<void>
}) {
  const [envoi, setEnvoi] = useState(false)
  const [urlPdf, setUrlPdf] = useState<string>()
  const p = `cours-${c.id}`
  const majRessource = (n: number, patch: Partial<SaisieCours['ressources'][number]>) =>
    maj({ ressources: c.ressources.map((r, j) => (j === n ? { ...r, ...patch } : r)) })

  useEffect(() => {
    let actif = true
    if (c.pdf) staff.urlFichier(c.pdf).then((u) => { if (actif) setUrlPdf(u) })
    else setUrlPdf(undefined)
    return () => { actif = false }
  }, [c.pdf])

  return (
    <div className="bloc-cours-edition">
      <div className="bloc-module-actions">
        <strong>Cours {numero}</strong>
        {!lectureSeule && (
          <>
            <button type="button" className="lien" disabled={premier} onClick={() => bouger(-1)}>Monter</button>
            <button type="button" className="lien" disabled={dernier} onClick={() => bouger(1)}>Descendre</button>
            <button type="button" className="lien lien-danger" onClick={retirer}>Retirer</button>
          </>
        )}
      </div>
      <div className="grille-champs">
        <label className="champ-groupe"><span>Titre du cours (français)</span>
          <input className="champ" required value={c.titre_fr} onChange={(e) => maj({ titre_fr: e.target.value })} placeholder="Les capteurs" />
        </label>
        <label className="champ-groupe"><span>Titre (anglais, facultatif)</span>
          <input className="champ" value={c.titre_en ?? ''} onChange={(e) => maj({ titre_en: e.target.value })} />
        </label>
        <ChoixFiche id={`${p}-quiz`} libelle="Quiz noté du cours (facultatif)" type="quiz" valeur={c.fiche_quiz_id} fiches={fiches} onChange={(v) => maj({ fiche_quiz_id: v })} />
        <label className="champ-groupe champ-large"><span>Résumé, vu par les élèves (facultatif)</span>
          <textarea className="champ-texte" rows={2} value={c.resume_fr ?? ''} onChange={(e) => maj({ resume_fr: e.target.value })} />
        </label>
      </div>

      <div className="depot-pdf">
        <span className="champ-groupe"><span>Support de cours (PDF, 50 Mo au plus)</span></span>
        {c.pdf ? (
          <p className="depot-pdf-ligne">
            <span>PDF déposé</span>
            {urlPdf && <a className="lien" href={urlPdf} target="_blank" rel="noreferrer">Ouvrir</a>}
            {!lectureSeule && <button type="button" className="lien lien-danger" onClick={() => maj({ pdf: undefined })}>Retirer</button>}
          </p>
        ) : (
          <p className="aide">Aucun PDF.</p>
        )}
        {!lectureSeule && (
          <label className="bouton bouton-fichier">
            {envoi ? 'Envoi en cours…' : c.pdf ? 'Remplacer le PDF' : 'Déposer un PDF'}
            <input type="file" accept="application/pdf" className="sr-only" disabled={envoi} onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              setEnvoi(true)
              try { await deposer(f) } finally { setEnvoi(false) }
            }} />
          </label>
        )}
      </div>

      {!lectureSeule && <BlocGeneration c={c} moi={moi} technologieId={technologieId} maj={maj} onFicheCreee={rechargerFiches} />}

      <p className="sous-titre-gestion">Carte mentale</p>
      {c.carte_mentale ? (
        lectureSeule ? <p className="aide">Carte mentale : {c.carte_mentale.titre}</p>
          : <EditeurCarteMentale carte={c.carte_mentale} onChange={(carte_mentale) => maj({ carte_mentale })} />
      ) : (
        <p className="aide">
          Aucune carte mentale.{' '}
          {!lectureSeule && <button type="button" className="lien" onClick={() => maj({ carte_mentale: { titre: c.titre_fr || 'Idée centrale', enfants: [] } })}>En créer une à la main</button>}
        </p>
      )}

      <p className="sous-titre-gestion">Cartes d’apprentissage ({c.cartes?.length ?? 0})</p>
      {lectureSeule ? null : <EditeurCartes cartes={c.cartes ?? []} onChange={(cartes) => maj({ cartes: cartes.length ? cartes : undefined })} />}

      <p className="sous-titre-gestion">Code à copier</p>
      {c.ressources.map((r, n) => (
        <div key={n} className="ressource-edition">
          <div className="grille-champs">
            <label className="champ-groupe"><span>Titre</span>
              <input className="champ" value={r.titre} onChange={(e) => majRessource(n, { titre: e.target.value })} placeholder="Allumer la LED" />
            </label>
            <label className="champ-groupe"><span>Langage</span>
              <input className="champ" value={r.langage ?? ''} onChange={(e) => majRessource(n, { langage: e.target.value })} placeholder="Arduino" />
            </label>
          </div>
          <label className="champ-groupe"><span>Code</span>
            <textarea className="champ" spellCheck={false} value={r.contenu} onChange={(e) => majRessource(n, { contenu: e.target.value })} />
          </label>
          {!lectureSeule && <button type="button" className="lien lien-danger" onClick={() => maj({ ressources: c.ressources.filter((_, j) => j !== n) })}>Retirer ce code</button>}
        </div>
      ))}
      {!lectureSeule && <button type="button" className="lien" onClick={() => maj({ ressources: [...c.ressources, { titre: '', langage: '', contenu: '' }] })}>+ Ajouter un code</button>}
    </div>
  )
}
