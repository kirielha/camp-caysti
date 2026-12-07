// Types du domaine — mêmes noms de champs que les tables PostgreSQL
// (supabase/migrations/0001_schema.sql), pour passer du stockage local
// à Supabase sans transformation.

export type Langue = 'fr' | 'en'
export type Classe = 'CE1' | 'CE2' | 'CM1' | 'CM2' | '6e' | '5e' | '4e' | '3e' | '2nde' | '1ere' | 'Tle'
export type TypeFiche = 'pretest' | 'posttest' | 'quiz' | 'satisfaction'
export type ModeCorrection = 'ia_definitive' | 'ia_puis_formateur'
export type TypeQuestion = 'qcm_unique' | 'qcm_multiple' | 'qro_ia' | 'qro_qualitative' | 'echelle'
export type ModeBareme = 'tout_ou_rien' | 'proportionnel'
export type ModeSession = 'libre' | 'pilote'
export type StatutGroupe = 'a_venir' | 'en_cours' | 'termine'
export type StatutSession = 'brouillon' | 'ouverte' | 'fermee'
export type StatutTentative = 'en_cours' | 'soumise' | 'expiree'
export type StatutCorrection = 'en_attente' | 'ia' | 'validee' | 'modifiee' | 'auto'

export interface Camp {
  id: string
  ville_id: string
  nom: string
  date_debut: string
  date_fin: string
  lieu?: string
  statut: 'preparation' | 'en_cours' | 'termine'
  /** Fournis par le serveur pour l'affichage */
  ville?: string
  pays?: string
  pays_code?: string
}

export interface Technologie {
  id: string
  nom_fr: string
  nom_en: string
  couleur?: string
}

export interface Atelier {
  id: string
  camp_id: string
  technologie_id: string
  titre_fr: string
  titre_en?: string
  image?: string
  /** Projet de la bibliothèque suivi par cet atelier. */
  projet_id?: string
}

export type StatutValidation = 'brouillon' | 'soumise' | 'validee' | 'refusee'

/** Ce qu'un élève peut déposer comme projet de démo dans un module. */
export type TypeDepot = 'photo' | 'video' | 'lien' | 'fichier' | 'code'

/**
 * Projet (ex. « Distributeur de jus connecté ») : contenu réutilisable d'un camp à l'autre,
 * créé par un formateur et validé par un admin. Se compose de modules, eux-mêmes faits de cours.
 */
export interface Projet {
  id: string
  titre_fr: string
  titre_en?: string
  description_fr?: string
  description_en?: string
  technologie_id?: string
  statut_validation: StatutValidation
  commentaire_validation?: string
  auteur_id?: string
  validee_le?: string
}

/** Module d'un projet (ex. IoT, Programmation) : prétest, quiz, post-test, dépôt du projet de démo. */
export interface ModuleProjet {
  id: string
  projet_id: string
  ordre: number
  titre_fr: string
  titre_en?: string
  objectif_fr?: string
  objectif_en?: string
  fiche_pretest_id?: string
  fiche_quiz_id?: string
  fiche_posttest_id?: string
  depot_types: TypeDepot[]
  depot_consigne_fr?: string
  depot_consigne_en?: string
  depot_obligatoire: boolean
  depot_max: number
}

/** Nœud d'une carte mentale : un titre et ses branches. */
export interface NoeudCarte {
  titre: string
  enfants?: NoeudCarte[]
}

/** Carte d'apprentissage recto-verso. */
export interface CarteApprentissage {
  recto: string
  verso: string
}

/** Fournisseur d'IA choisi par le super-admin pour générer les contenus des cours. */
export type FournisseurIa = 'gemini' | 'anthropic' | 'openai'

export interface ReglageIa {
  fournisseur: FournisseurIa
  modele: string
}

/** Réglage courant et fournisseurs dont la clé est enregistrée dans Supabase. */
export interface EtatIa {
  reglage: ReglageIa
  fournisseurs: Record<FournisseurIa, boolean>
}

export interface QuestionGeneree {
  enonce: string
  multiple: boolean
  choix: { texte: string; correct: boolean }[]
  explication?: string
}

/** Proposition de l'IA à partir du PDF d'un cours, relue par le formateur. */
export interface ContenuGenere {
  resume: string
  carte_mentale: NoeudCarte
  cartes: CarteApprentissage[]
  quiz: QuestionGeneree[]
}

/** Cours d'un module : PDF, code à copier, quiz noté facultatif, contenus générés puis relus. */
export interface Cours {
  id: string
  module_id: string
  ordre: number
  titre_fr: string
  titre_en?: string
  resume_fr?: string
  resume_en?: string
  /** Chemin du PDF dans le stockage (absent des listes envoyées aux élèves). */
  pdf?: string
  fiche_quiz_id?: string
  carte_mentale?: NoeudCarte
  cartes?: CarteApprentissage[]
  a_pdf?: boolean
  a_carte_mentale?: boolean
  nb_cartes?: number
  ressources: Ressource[]
}

/** Code source ou texte à copier, rattaché à un cours. */
export interface Ressource {
  id: string
  cours_id: string
  ordre: number
  titre: string
  langage?: string
  contenu: string
}

export interface ModuleAvecCours {
  module: ModuleProjet
  cours: Cours[]
}

export interface ResumeProjet {
  projet: Projet
  auteur: string
  technologie?: Technologie
  nb_modules: number
  nb_cours: number
  nb_ateliers: number
}

export interface ProjetComplet extends ResumeProjet {
  modules: ModuleAvecCours[]
}

/** Titre d'un projet, tel que l'élève et le coach le voient. */
export interface TitreProjet {
  id: string
  titre_fr: string
  titre_en?: string
}

export interface CoursPourEleve {
  cours: Cours
  module: ModuleProjet
}

export interface Groupe {
  id: string
  atelier_id: string
  nom: string
  date: string
  heure_debut: string
  heure_fin: string
  salle?: string
  /** Démarré et clôturé par le formateur ; tant qu'il est « a_venir », aucune activité n'est accessible. */
  statut: StatutGroupe
}

export type Role = 'super_admin' | 'admin_camp' | 'formateur' | 'lecteur'

/** Personnel : admins et formateurs (lié au compte d'authentification). */
export interface Utilisateur {
  id: string
  nom: string
  prenom: string
  email: string
  telephone?: string
  langue_interface: Langue
  actif: boolean
}

export interface AttributionRole {
  id: string
  utilisateur_id: string
  role: Role
  /** Camp concerné ; absent = tous les camps. */
  camp_id?: string
}

export interface GroupeFormateur {
  id: string
  groupe_id: string
  utilisateur_id: string
  role: 'principal' | 'secondaire'
}

export interface Eleve {
  id: string
  code_acces: string
  nom: string
  prenom: string
  date_naissance: string
  sexe: 'F' | 'M'
  classe: Classe
  ecole_id?: string
  langue_id?: string
  langue_autre?: string
  langue_interface: Langue
}

export interface Ecole {
  id: string
  ville_id?: string
  nom: string
  type?: 'public' | 'prive'
}

export interface LangueParlee {
  id: string
  libelle_fr: string
  libelle_en: string
  est_autre: boolean
  ordre: number
}

export interface Tuteur {
  id: string
  nom: string
  prenom?: string
  telephone?: string
  whatsapp?: string
  email?: string
  lien?: string
  consentement_le?: string
  consentement_mode?: string
}

export interface EleveTuteur {
  eleve_id: string
  tuteur_id: string
  tuteur_principal: boolean
}

export interface LotImport {
  id: string
  utilisateur_id: string
  camp_id?: string
  fichier: string
  importe_le: string
  lignes_ok: number
  lignes_erreur: number
}

export interface Inscription {
  id: string
  eleve_id: string
  groupe_id: string
  inscrit_le: string
  present?: boolean
}

export interface Competence {
  id: string
  technologie_id: string
  libelle_fr: string
  libelle_en?: string
}

export interface Fiche {
  id: string
  titre_fr: string
  titre_en?: string
  type: TypeFiche
  technologie_id?: string
  mode_correction: ModeCorrection
  visibilite: 'privee' | 'partagee' | 'officielle'
  statut_validation: StatutValidation
  fiche_jumelle_id?: string
  auteur_id: string
  version: number
  validee_par?: string
  validee_le?: string
  /** Remarque de l'admin quand il refuse la fiche (ce qu'il faut corriger). */
  commentaire_validation?: string
}

export interface Question {
  id: string
  type: TypeQuestion
  enonce_fr: string
  enonce_en?: string
  image?: string
  duree_secondes: number
  points: number
  mode_bareme: ModeBareme
  reponse_attendue_fr?: string
  reponse_attendue_en?: string
  criteres_correction?: string
  competence_id?: string
  question_jumelle_id?: string
  auteur_id: string
}

export interface Choix {
  id: string
  question_id: string
  texte_fr: string
  texte_en?: string
  image?: string
  est_correct: boolean
  ordre: number
}

export interface FicheQuestion {
  fiche_id: string
  question_id: string
  ordre: number
}

export interface SessionEvaluation {
  id: string
  fiche_id: string
  groupe_id: string
  /** Module du projet auquel appartient l'activité (aucun : activité générale). */
  module_id?: string
  /** Cours dont c'est le quiz (aucun : activité du module). */
  cours_id?: string
  mode: ModeSession
  mode_correction: ModeCorrection
  statut: StatutSession
  classement_affiche: boolean
  etape: 'attente' | 'question' | 'revelation' | 'classement' | 'terminee'
  question_courante_id?: string
  question_lancee_le?: string
  ouverte_le?: string
  fermee_le?: string
  lancee_par?: string
}

/** Élève connecté à une session en mode piloté (salle d'attente et suivi en direct). */
export interface ParticipantSession {
  session_id: string
  eleve_id: string
  arrive_le: string
  connecte: boolean
}

export interface Tentative {
  id: string
  session_id: string
  eleve_id: string
  langue: Langue
  debut: string
  fin?: string
  score?: number
  score_max?: number
  temps_total_ms?: number
  statut: StatutTentative
  synchronisee_le?: string
}

export interface Reponse {
  id: string
  tentative_id: string
  question_id: string
  choix_coches: string[]
  texte?: string
  score_ia?: number
  justification_ia?: string
  score_final?: number
  statut_correction: StatutCorrection
  temps_ms?: number
}

// Vues composées utilisées par l'interface
export interface QuestionAvecChoix extends Question {
  choix: Choix[]
  ordre: number
}

export interface SessionPourEleve {
  session: SessionEvaluation
  fiche: Fiche
  atelier: Atelier
  groupe: Groupe
  technologie: Technologie
  tentative?: Tentative
  /** Nombre de questions de la fiche (fourni par le serveur pour éviter un aller-retour par activité). */
  nb_questions?: number
}

/** Un atelier de l'élève (via son groupe), avec ses activités ouvertes dans l'ordre du déroulé. */
export interface AtelierPourEleve {
  atelier: Atelier
  groupe: Groupe
  technologie: Technologie
  projet?: TitreProjet
  /** Structure du projet ; le contenu des cours se charge à part, une fois l'atelier démarré. */
  modules?: ModuleAvecCours[]
  activites: SessionPourEleve[]
}

/** Comparaison prétest / post-test d'un même atelier pour un élève. */
export interface Progression {
  pretest?: { score: number; score_max: number }
  posttest?: { score: number; score_max: number }
}

export interface LigneClassement {
  rang: number
  eleve_id: string
  nom_affiche: string
  score: number
  temps_total_ms: number
}

// ---------------------------------------------------------------- Espace formateur

/** Utilisateur connecté avec ses rôles. */
export interface Personnel extends Utilisateur {
  roles: AttributionRole[]
}

export interface GroupePourFormateur {
  groupe: Groupe
  atelier: Atelier
  technologie: Technologie
  camp: Camp
  /** Rôle du formateur dans ce groupe ; absent quand un admin consulte un groupe qui n'est pas le sien. */
  role?: 'principal' | 'secondaire'
  nb_eleves: number
}

export interface ActiviteDuGroupe {
  session: SessionEvaluation
  fiche: Fiche
  nb_questions: number
  nb_soumises: number
  nb_en_cours: number
}

export interface DetailGroupe extends GroupePourFormateur {
  formateurs: { utilisateur: Utilisateur; role: 'principal' | 'secondaire' }[]
  eleves: Eleve[]
  projet?: TitreProjet
  modules?: ModuleAvecCours[]
  activites: ActiviteDuGroupe[]
}

export interface LigneResultat {
  eleve: Eleve
  tentative?: Tentative
  /** Réponses écrites encore à corriger. */
  en_attente: number
}

// ---------------------------------------------------------------- Gestion du camp

export interface EleveDuCamp {
  eleve: Eleve
  ecole?: Ecole
  tuteur?: Tuteur
  groupes: { groupe: Groupe; atelier: Atelier }[]
}

export interface AtelierDuCamp {
  atelier: Atelier
  technologie: Technologie
  projet?: ResumeProjet
  groupes: { groupe: Groupe; formateurs: { utilisateur: Utilisateur; role: 'principal' | 'secondaire' }[]; nb_eleves: number }[]
}

/** Ligne d'export : un élève inscrit, une activité notée de son groupe, son résultat s'il l'a passée. */
export interface LigneExport {
  eleve: Eleve
  ecole?: string
  atelier: string
  groupe: string
  date: string
  module?: string
  module_ordre?: number
  /** Quiz d'un cours : titre du cours. */
  cours?: string
  type: 'pretest' | 'quiz' | 'posttest'
  fiche: string
  score?: number
  score_max?: number
  temps_total_ms?: number
  statut?: StatutTentative
}

// ---------------------------------------------------------------- Mode piloté

/** État d'une partie pilotée, vu par le formateur comme par l'élève. */
export interface EtatPilote {
  detail: SessionPourEleve
  questions: QuestionAvecChoix[]
  /** Index de la question courante (-1 avant la première). */
  index: number
  participants: { eleve: Eleve; arrive_le: string }[]
  /** Réponses déjà reçues pour la question courante. */
  reponsesQuestion: Reponse[]
  /** Écart entre l'horloge du serveur et celle de l'appareil (ms), pour un chrono identique sur toutes les tablettes. */
  decalage_ms?: number
}
