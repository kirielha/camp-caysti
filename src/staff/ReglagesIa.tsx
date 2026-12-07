import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { modeDemo, staff } from '../data'
import { ErreurDroits } from '../data/staffRepository'
import { estSuperAdmin } from '../lib/droits'
import type { EtatIa, FournisseurIa } from '../types'
import { useStaff } from './contexteStaff'

const FOURNISSEURS: { id: FournisseurIa; nom: string; secret: string; modeles: string[]; aide: string }[] = [
  { id: 'gemini', nom: 'Gemini (Google)', secret: 'GEMINI_API_KEY', modeles: ['gemini-3.5-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite'],
    aide: 'Offre gratuite pour démarrer. Clé sur aistudio.google.com, bouton « Get API key ».' },
  { id: 'anthropic', nom: 'Claude (Anthropic)', secret: 'ANTHROPIC_API_KEY', modeles: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
    aide: 'Payant à l’usage. Clé sur console.anthropic.com, rubrique « API Keys ».' },
  { id: 'openai', nom: 'OpenAI', secret: 'OPENAI_API_KEY', modeles: ['gpt-5.5'],
    aide: 'Payant à l’usage. Clé sur platform.openai.com, rubrique « API keys ».' },
]

/** Choix de l'IA qui lit les PDF des cours (super-admin). Les clés restent des secrets de Supabase. */
export function ReglagesIa() {
  const { moi } = useStaff()
  const [etat, setEtat] = useState<EtatIa>()
  const [fournisseur, setFournisseur] = useState<FournisseurIa>('gemini')
  const [modele, setModele] = useState('')
  const [message, setMessage] = useState<{ type: 'ok' | 'erreur'; texte: string }>()
  const [test, setTest] = useState(false)

  const charger = async () => {
    if (!moi) return
    const e = await staff.etatIa(moi)
    setEtat(e); setFournisseur(e.reglage.fournisseur); setModele(e.reglage.modele)
  }
  useEffect(() => { void charger() }, [moi]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!moi) return null
  if (!estSuperAdmin(moi)) return <Navigate to="/formateur/groupes" replace />
  if (!etat) return <p className="aide">Chargement…</p>

  const choisi = FOURNISSEURS.find((f) => f.id === fournisseur)!
  const modifie = fournisseur !== etat.reglage.fournisseur || modele.trim() !== etat.reglage.modele

  return (
    <section className="reglages-ia">
      <h1 className="titre-l">Réglages IA</h1>
      <p className="aide">
        L’IA choisie ici lit le PDF d’un cours et propose un résumé, une carte mentale, des cartes d’apprentissage et un quiz.
        Le formateur relit tout, puis un admin valide. Changer d’IA ne touche pas aux contenus déjà validés.
      </p>
      {modeDemo && <p className="encart">Mode démo : aucune IA n’est appelée, la génération montre un contenu d’exemple.</p>}

      <form className="formulaire bloc-gestion" onSubmit={async (e) => {
        e.preventDefault(); setMessage(undefined)
        try {
          await staff.changerReglageIa({ fournisseur, modele: modele.trim() }, moi)
          await charger()
          setMessage({ type: 'ok', texte: 'Réglage enregistré.' })
        } catch (err) { setMessage({ type: 'erreur', texte: err instanceof ErreurDroits ? err.message : 'Enregistrement impossible.' }) }
      }}>
        <fieldset className="choix-fournisseur">
          <legend className="titre-m">Fournisseur</legend>
          {FOURNISSEURS.map((f) => (
            <label key={f.id} className={`carte-fournisseur${fournisseur === f.id ? ' carte-fournisseur-choisie' : ''}`}>
              <input type="radio" name="fournisseur" value={f.id} checked={fournisseur === f.id}
                onChange={() => { setFournisseur(f.id); setModele(f.id === etat.reglage.fournisseur ? etat.reglage.modele : f.modeles[0]) }} />
              <span className="carte-fournisseur-texte">
                <strong>{f.nom}</strong>
                <span className={etat.fournisseurs[f.id] ? 'pastille-ok' : 'pastille-manque'}>
                  {etat.fournisseurs[f.id] ? 'Clé enregistrée' : `Clé absente (secret ${f.secret})`}
                </span>
                <span className="aide">{f.aide}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <label className="champ-groupe"><span>Modèle</span>
          <input className="champ" list="modeles-ia" required value={modele} onChange={(e) => setModele(e.target.value)} />
          <datalist id="modeles-ia">{choisi.modeles.map((m) => <option key={m} value={m} />)}</datalist>
          <small className="aide">Les noms de modèles changent souvent : en cas d’erreur « modèle introuvable », reprenez le nom exact affiché par le fournisseur.</small>
        </label>

        {message && <p className={message.type === 'ok' ? 'message-ok' : 'erreur'} role={message.type === 'ok' ? 'status' : 'alert'}>{message.texte}</p>}
        <div className="actions-formulaire">
          <button type="button" className="bouton" disabled={modifie || test} title={modifie ? 'Enregistrez d’abord' : undefined} onClick={async () => {
            setTest(true); setMessage(undefined)
            try { const r = await staff.testerIa(moi); setMessage({ type: 'ok', texte: `Connexion réussie. Réponse : « ${r} »` }) } catch (err) {
              setMessage({ type: 'erreur', texte: err instanceof ErreurDroits ? err.message : 'Le test a échoué.' })
            } finally { setTest(false) }
          }}>{test ? 'Test en cours…' : 'Tester la connexion'}</button>
          <button className="bouton bouton-principal" disabled={!modifie}>Enregistrer</button>
        </div>
      </form>

      <details className="bloc-gestion">
        <summary><strong>Ajouter ou changer une clé</strong></summary>
        <ol>
          <li>Créez la clé chez le fournisseur (voir ci-dessus). Ne l’envoyez à personne, ni par message ni par e-mail.</li>
          <li>Dans Supabase : <strong>Edge Functions</strong> → <strong>Secrets</strong> → <strong>Add new secret</strong>.</li>
          <li>Nom : <code>{choisi.secret}</code>, valeur : la clé. Enregistrez, puis revenez ici et cliquez sur « Tester la connexion ».</li>
        </ol>
      </details>
    </section>
  )
}
