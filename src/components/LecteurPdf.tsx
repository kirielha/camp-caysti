// Lecture d'un PDF page par page, sans téléchargement complet préalable ni lecteur externe.
// pdf.js n'est chargé que sur la page d'un cours (import dynamique) : l'accueil reste léger.
import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

export interface LibellesLecteur {
  page: (n: number, total: number) => string
  pagePrecedente: string
  pageSuivante: string
  zoomPlus: string
  zoomMoins: string
  ouvrirPdf: string
  pdfIndisponible: string
  chargementPdf: string
}

async function chargerPdfJs() {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

const ZOOMS = [0.75, 1, 1.25, 1.5, 2]

export function LecteurPdf({ url, libelles, cleMemoire }: { url: string; libelles: LibellesLecteur; cleMemoire?: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [erreur, setErreur] = useState(false)
  const [page, setPage] = useState(() => {
    try { return Number(cleMemoire && localStorage.getItem(cleMemoire)) || 1 } catch { return 1 }
  })
  const [zoom, setZoom] = useState(1)
  const cadre = useRef<HTMLDivElement>(null)
  const toile = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let annule = false
    let tache: { destroy(): Promise<void> } | undefined
    setDoc(undefined)
    setErreur(false)
    chargerPdfJs()
      .then((pdfjs) => {
        if (annule) throw new Error('annulé')
        const t = pdfjs.getDocument({ url, disableAutoFetch: true })
        tache = t
        return t.promise
      })
      .then((d) => { if (!annule) setDoc(d) })
      .catch(() => { if (!annule) setErreur(true) })
    return () => { annule = true; void tache?.destroy() }
  }, [url])

  const total = doc?.numPages ?? 0
  const courante = total ? Math.min(Math.max(page, 1), total) : page

  // on retient la page lue, pour reprendre au même endroit
  useEffect(() => {
    try { if (cleMemoire && total) localStorage.setItem(cleMemoire, String(courante)) } catch { /* stockage indisponible */ }
  }, [cleMemoire, courante, total])

  useEffect(() => {
    if (!doc || !toile.current || !cadre.current) return
    let tache: RenderTask | undefined
    let annule = false
    void doc.getPage(courante).then((p) => {
      if (annule || !toile.current || !cadre.current) return
      // la page occupe la largeur disponible, multipliée par le zoom ; nette sur les écrans haute densité
      const largeur = Math.max(cadre.current.clientWidth - 2, 200)
      const base = p.getViewport({ scale: 1 })
      const echelle = (largeur / base.width) * zoom
      const densite = Math.min(window.devicePixelRatio || 1, 2)
      const vue = p.getViewport({ scale: echelle * densite })
      const c = toile.current
      c.width = Math.floor(vue.width)
      c.height = Math.floor(vue.height)
      c.style.width = `${Math.floor(vue.width / densite)}px`
      c.style.height = `${Math.floor(vue.height / densite)}px`
      tache = p.render({ canvas: c, viewport: vue })
      tache.promise.catch(() => { /* rendu remplacé par le suivant */ })
    }).catch(() => setErreur(true))
    return () => { annule = true; tache?.cancel() }
  }, [doc, courante, zoom])

  const aller = (n: number) => { setPage(Math.min(Math.max(n, 1), total || 1)); cadre.current?.scrollTo({ top: 0 }) }
  const iZoom = ZOOMS.indexOf(zoom)

  if (erreur) {
    return (
      <div className="lecteur-pdf">
        <p className="erreur" role="alert">{libelles.pdfIndisponible}</p>
        <a className="bouton" href={url} target="_blank" rel="noreferrer">{libelles.ouvrirPdf}</a>
      </div>
    )
  }

  return (
    <div className="lecteur-pdf">
      <div ref={cadre} className="lecteur-pdf-page" aria-busy={!doc}>
        {!doc && <p className="aide">{libelles.chargementPdf}</p>}
        <canvas ref={toile} hidden={!doc} aria-label={total ? libelles.page(courante, total) : undefined} role="img" />
      </div>
      {doc && (
        <div className="lecteur-pdf-commandes">
          <button type="button" className="bouton" onClick={() => aller(courante - 1)} disabled={courante <= 1} aria-label={libelles.pagePrecedente}>‹</button>
          <span className="lecteur-pdf-numero" aria-live="polite">{libelles.page(courante, total)}</span>
          <button type="button" className="bouton" onClick={() => aller(courante + 1)} disabled={courante >= total} aria-label={libelles.pageSuivante}>›</button>
          <span className="lecteur-pdf-zoom">
            <button type="button" className="bouton" onClick={() => setZoom(ZOOMS[iZoom - 1])} disabled={iZoom <= 0} aria-label={libelles.zoomMoins}>−</button>
            <button type="button" className="bouton" onClick={() => setZoom(ZOOMS[iZoom + 1])} disabled={iZoom >= ZOOMS.length - 1} aria-label={libelles.zoomPlus}>+</button>
          </span>
        </div>
      )}
    </div>
  )
}
