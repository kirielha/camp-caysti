import { useState } from 'react'
import type { CarteApprentissage } from '../types'

export interface LibellesCartes {
  toucherPourRetourner: string
  toucherPourQuestion: string
  carteN: (n: number, total: number) => string
  cartePrecedente: string
  carteSuivante: string
  melanger: string
}

/** Cartes d'apprentissage recto-verso : on touche la carte pour la retourner. */
export function CartesApprentissage({ cartes, libelles }: { cartes: CarteApprentissage[]; libelles: LibellesCartes }) {
  const [ordre, setOrdre] = useState(() => cartes.map((_, i) => i))
  const [i, setI] = useState(0)
  const [retournee, setRetournee] = useState(false)
  if (!cartes.length) return null
  const c = cartes[ordre[i]] ?? cartes[0]
  const aller = (n: number) => { setI((n + cartes.length) % cartes.length); setRetournee(false) }

  return (
    <div className="cartes-apprentissage">
      <button type="button" className={`carte-recto-verso${retournee ? ' carte-retournee' : ''}`} onClick={() => setRetournee((r) => !r)}
        aria-label={retournee ? libelles.toucherPourQuestion : libelles.toucherPourRetourner}>
        <span className="carte-face carte-face-recto" aria-hidden={retournee}>{c.recto}</span>
        <span className="carte-face carte-face-verso" aria-hidden={!retournee}>{c.verso}</span>
      </button>
      <p className="aide cartes-astuce" aria-live="polite">{retournee ? libelles.toucherPourQuestion : libelles.toucherPourRetourner}</p>
      <div className="lecteur-pdf-commandes">
        <button type="button" className="bouton" onClick={() => aller(i - 1)} aria-label={libelles.cartePrecedente}>‹</button>
        <span className="lecteur-pdf-numero">{libelles.carteN(i + 1, cartes.length)}</span>
        <button type="button" className="bouton" onClick={() => aller(i + 1)} aria-label={libelles.carteSuivante}>›</button>
        <button type="button" className="lien" onClick={() => {
          setOrdre((o) => [...o].sort(() => Math.random() - 0.5)); setI(0); setRetournee(false)
        }}>{libelles.melanger}</button>
      </div>
    </div>
  )
}
