// Transforme le quiz proposé par l'IA en fiche « quiz » (brouillon), que le formateur relit dans l'éditeur de fiches.
import type { FicheEditable } from '../data/staffRepository'
import type { ContenuGenere, NoeudCarte } from '../types'
import { nouvelId } from './ids'

export function ficheDepuisQuiz(quiz: ContenuGenere['quiz'], titreCours: string, technologieId?: string): FicheEditable {
  return {
    fiche: {
      id: nouvelId(), titre_fr: `Quiz — ${titreCours}`.slice(0, 120), type: 'quiz', technologie_id: technologieId,
      mode_correction: 'ia_definitive', visibilite: 'privee', statut_validation: 'brouillon', auteur_id: '', version: 1,
    },
    questions: quiz.map((q) => {
      const id = nouvelId()
      return {
        id, type: q.multiple ? 'qcm_multiple' : 'qcm_unique', enonce_fr: q.enonce, duree_secondes: 30, points: 1,
        mode_bareme: q.multiple ? 'proportionnel' : 'tout_ou_rien', criteres_correction: q.explication,
        choix: q.choix.map((c, ordre) => ({ id: nouvelId(), question_id: id, texte_fr: c.texte, est_correct: c.correct, ordre })),
      }
    }),
  }
}

/** Contenu d'exemple (mode démo, sans IA) : montre le circuit complet sans clé d'API. */
export function contenuDemo(titre: string): ContenuGenere {
  const carte: NoeudCarte = {
    titre,
    enfants: [
      { titre: 'Dans la vie de tous les jours', enfants: [{ titre: 'À la maison' }, { titre: 'Au marché' }] },
      { titre: 'Comment ça marche', enfants: [{ titre: 'Entrée' }, { titre: 'Traitement' }, { titre: 'Sortie' }] },
      { titre: 'À essayer', enfants: [{ titre: 'Petit montage' }, { titre: 'Défi du jour' }] },
    ],
  }
  return {
    resume: `(Exemple de démonstration, sans IA.) Pense à ce que tu vois chaque jour au marché ou à la maison : ${titre} en fait déjà partie. Dans ce cours, tu découvres comment cela fonctionne, puis tu le mets en pratique avec ton kit.`,
    carte_mentale: carte,
    cartes: [
      { recto: `Où rencontres-tu « ${titre} » au quotidien ?`, verso: 'À la maison, à l’école, au marché…' },
      { recto: 'Les trois étapes d’un système', verso: 'Entrée, traitement, sortie' },
      { recto: 'Le défi du jour', verso: 'Réaliser le petit montage du cours' },
    ],
    quiz: [
      { enonce: 'Quelles sont les trois étapes d’un système ?', multiple: false, choix: [
        { texte: 'Entrée, traitement, sortie', correct: true }, { texte: 'Début, milieu, fin', correct: false },
        { texte: 'Eau, feu, air', correct: false }, { texte: 'Écran, clavier, souris', correct: false }] },
      { enonce: 'Lesquels sont des capteurs ?', multiple: true, choix: [
        { texte: 'Un capteur de lumière', correct: true }, { texte: 'Un capteur de température', correct: true },
        { texte: 'Un moteur', correct: false }, { texte: 'Une LED', correct: false }] },
    ],
  }
}
