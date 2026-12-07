import { useState } from 'react'
import type { NoeudCarte } from '../types'

/** Carte mentale interactive : on touche une idée pour faire apparaître (ou cacher) ses branches. */
export function CarteMentale({ carte, libelles }: { carte: NoeudCarte; libelles: { toutDeplier: string; toutReplier: string } }) {
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set(['0']))
  const tous = (n: NoeudCarte, chemin: string): string[] => [chemin, ...(n.enfants ?? []).flatMap((e, i) => tous(e, `${chemin}.${i}`))]
  const basculer = (chemin: string) => setOuverts((o) => {
    const x = new Set(o)
    if (x.has(chemin)) x.delete(chemin); else x.add(chemin)
    return x
  })

  return (
    <div className="carte-mentale">
      <div className="carte-mentale-commandes">
        <button type="button" className="lien" onClick={() => setOuverts(new Set(tous(carte, '0')))}>{libelles.toutDeplier}</button>
        <button type="button" className="lien" onClick={() => setOuverts(new Set(['0']))}>{libelles.toutReplier}</button>
      </div>
      <ul className="carte-mentale-arbre">
        <Noeud n={carte} chemin="0" niveau={0} ouverts={ouverts} basculer={basculer} />
      </ul>
    </div>
  )
}

function Noeud({ n, chemin, niveau, ouverts, basculer }: {
  n: NoeudCarte; chemin: string; niveau: number; ouverts: Set<string>; basculer: (c: string) => void
}) {
  const enfants = n.enfants ?? []
  const ouvert = ouverts.has(chemin)
  const couleur = niveau === 1 ? `carte-branche-${Number(chemin.split('.')[1]) % 6}` : ''
  return (
    <li className={`carte-noeud carte-niveau-${Math.min(niveau, 3)} ${couleur}`}>
      {enfants.length ? (
        <button type="button" className="carte-bulle" aria-expanded={ouvert} onClick={() => basculer(chemin)}>
          {n.titre}<span className="carte-compte" aria-hidden="true">{ouvert ? '−' : `+${enfants.length}`}</span>
        </button>
      ) : (
        <span className="carte-bulle carte-feuille">{n.titre}</span>
      )}
      {enfants.length > 0 && ouvert && (
        <ul>
          {enfants.map((e, i) => <Noeud key={i} n={e} chemin={`${chemin}.${i}`} niveau={niveau + 1} ouverts={ouverts} basculer={basculer} />)}
        </ul>
      )}
    </li>
  )
}
