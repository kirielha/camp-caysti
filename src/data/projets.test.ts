import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { nouvelId } from '../lib/ids'
import type { Personnel } from '../types'
import { BaseCamp } from './db'
import { creerRepositoryLocal } from './localRepository'
import { creerStaffRepositoryLocal } from './localStaffRepository'
import { reinitialiserDemo } from './seed'
import { ErreurMetier } from './repository'
import { ErreurDroits, type SaisieProjet } from './staffRepository'

let db: BaseCamp
let staff: ReturnType<typeof creerStaffRepositoryLocal>
let eleves: ReturnType<typeof creerRepositoryLocal>
let edem: Personnel
let komla: Personnel

beforeEach(async () => {
  db = new BaseCamp(`projets-${Math.random()}`)
  await reinitialiserDemo(db)
  staff = creerStaffRepositoryLocal(db)
  eleves = creerRepositoryLocal(db)
  const liste = await staff.comptesDemo()
  edem = liste.find((p) => p.prenom === 'Edem')!
  komla = liste.find((p) => p.prenom === 'Komla')!
})

async function fichesValidees() {
  const f = await db.fiche.toArray()
  const de = (type: string) => f.find((x) => x.type === type && x.statut_validation === 'validee')!
  return { pre: de('pretest'), quiz: de('quiz'), post: de('posttest') }
}

async function saisie(): Promise<SaisieProjet> {
  const { pre, quiz, post } = await fichesValidees()
  return {
    projet: { id: nouvelId(), titre_fr: 'Distributeur de jus connecté' },
    modules: [
      {
        id: nouvelId(), titre_fr: 'IoT', fiche_pretest_id: pre.id, fiche_quiz_id: quiz.id, fiche_posttest_id: post.id,
        depot_types: ['photo'], depot_obligatoire: false, depot_max: 3,
        cours: [
          { id: nouvelId(), titre_fr: 'Les capteurs', pdf: 'capteurs.pdf', fiche_quiz_id: quiz.id,
            ressources: [{ titre: 'LED', langage: 'arduino', contenu: 'void setup() {}' }, { titre: '', contenu: '  ' }] },
          { id: nouvelId(), titre_fr: 'La pompe', ressources: [] },
        ],
      },
      { id: nouvelId(), titre_fr: 'Programmation', depot_types: [], depot_obligatoire: false, depot_max: 3, cours: [] },
    ],
  }
}

describe('bibliothèque de projets', () => {
  it('un formateur crée, soumet ; un admin valide et rattache ; les groupes reçoivent le déroulé', async () => {
    const s = await saisie()
    const id = await staff.enregistrerProjet(s, komla)
    let p = await staff.chargerProjet(id, komla)
    expect([p.projet.statut_validation, p.nb_modules, p.nb_cours, p.projet.auteur_id]).toEqual(['brouillon', 2, 2, komla.id])
    expect(p.modules[0].cours[0].ressources.map((r) => r.contenu)).toEqual(['void setup() {}'])

    const [groupe] = await staff.groupesPour(komla)
    await expect(staff.rattacherProjet(groupe.atelier.id, id, edem)).rejects.toThrow('validé')
    await staff.soumettreProjet(id, komla)
    await expect(staff.validerProjet(id, komla)).rejects.toBeInstanceOf(ErreurDroits)
    await staff.validerProjet(id, edem)
    await expect(staff.enregistrerProjet(s, komla)).rejects.toBeInstanceOf(ErreurDroits) // validé : l'auteur ne modifie plus

    const avant = (await staff.detailGroupe(groupe.groupe.id, komla)).activites.length
    await staff.rattacherProjet(groupe.atelier.id, id, edem)
    const d = await staff.detailGroupe(groupe.groupe.id, komla)
    const du = d.activites.filter((a) => a.session.module_id === s.modules[0].id)
    expect(d.activites.length).toBe(avant + 4)
    expect(du.map((a) => `${a.fiche.type}${a.session.cours_id ? '/cours' : ''}`)).toEqual(['pretest', 'quiz/cours', 'quiz', 'posttest'])
    expect(d.projet?.titre_fr).toBe('Distributeur de jus connecté')

    // un nouveau groupe de l'atelier reçoit le même déroulé
    await staff.enregistrerGroupe({ id: 'jour2', atelier_id: groupe.atelier.id, nom: 'Jour 2', date: '2026-12-02', heure_debut: '09:00', heure_fin: '12:00' }, [], edem)
    expect((await staff.detailGroupe('jour2', edem)).activites).toHaveLength(4)

    // l'admin retire un cours : son quiz disparaît des groupes (personne ne l'a commencé)
    p = await staff.chargerProjet(id, edem)
    await staff.enregistrerProjet({ ...s, modules: [{ ...s.modules[0], cours: [s.modules[0].cours[1]] }, s.modules[1]] }, edem)
    expect((await staff.detailGroupe('jour2', edem)).activites).toHaveLength(3)
    expect((await staff.chargerProjet(id, edem)).projet.statut_validation).toBe('validee')

    await expect(staff.supprimerProjet(id, edem)).rejects.toThrow('utilisé')
    await staff.rattacherProjet(groupe.atelier.id, undefined, edem)
  })

  it('l’élève voit les modules ; le contenu d’un cours seulement une fois l’atelier démarré', async () => {
    const s = await saisie()
    const id = await staff.enregistrerProjet(s, edem)
    await staff.soumettreProjet(id, edem)
    await staff.validerProjet(id, edem)
    const ateliers = await staff.structureCamp((await staff.camps())[0].id)
    const robot = ateliers.find((a) => a.groupes[0]?.groupe.statut === 'en_cours')!
    const avenir = ateliers.find((a) => a.groupes[0]?.groupe.statut === 'a_venir')!
    await staff.rattacherProjet(robot.atelier.id, id, edem)

    const eleve = (await staff.detailGroupe(robot.groupes[0].groupe.id, edem)).eleves[0]
    const vue = (await eleves.ateliersPourEleve(eleve.id)).find((a) => a.atelier.id === robot.atelier.id)!
    expect(vue.projet?.titre_fr).toBe('Distributeur de jus connecté')
    expect(vue.modules?.map((m) => m.module.titre_fr)).toEqual(['IoT', 'Programmation'])
    expect(vue.modules?.[0].cours[0]).toMatchObject({ a_pdf: true, ressources: [] })
    expect(vue.modules?.[0].cours[0].pdf).toBeUndefined()

    const c = await eleves.coursPourEleve(eleve.id, s.modules[0].cours[0].id)
    expect([c.cours.pdf, c.cours.ressources.length, c.module.titre_fr]).toEqual(['capteurs.pdf', 1, 'IoT'])

    // atelier à venir : le cours reste fermé
    await staff.rattacherProjet(robot.atelier.id, undefined, edem)
    await staff.rattacherProjet(avenir.atelier.id, id, edem)
    const eleveAvenir = (await staff.detailGroupe(avenir.groupes[0].groupe.id, edem)).eleves[0]
    await expect(eleves.coursPourEleve(eleveAvenir.id, s.modules[0].cours[0].id)).rejects.toBeInstanceOf(ErreurMetier)
  })

  it('une fiche validée après le projet arrive d’elle-même dans les groupes', async () => {
    const s = await saisie()
    const brouillon = await staff.enregistrerFiche({
      fiche: { id: nouvelId(), titre_fr: 'Quiz IA', type: 'quiz', mode_correction: 'ia_definitive', visibilite: 'privee', statut_validation: 'brouillon', auteur_id: '', version: 1 },
      questions: [{ id: 'q1', type: 'qcm_unique', enonce_fr: 'Q ?', duree_secondes: 30, points: 1, mode_bareme: 'tout_ou_rien',
        choix: [{ id: 'c1', question_id: 'q1', texte_fr: 'a', est_correct: true, ordre: 0 }, { id: 'c2', question_id: 'q1', texte_fr: 'b', est_correct: false, ordre: 1 }] }],
    }, edem)
    s.modules[0].cours[1].fiche_quiz_id = brouillon
    const id = await staff.enregistrerProjet(s, edem)
    await staff.soumettreProjet(id, edem)
    await staff.validerProjet(id, edem)
    const [groupe] = await staff.groupesPour(komla)
    await staff.rattacherProjet(groupe.atelier.id, id, edem)
    const compter = async () => (await staff.detailGroupe(groupe.groupe.id, komla)).activites.filter((a) => a.session.cours_id === s.modules[0].cours[1].id).length
    expect(await compter()).toBe(0)
    await staff.validerFiche(brouillon, edem)
    expect(await compter()).toBe(1)
  })

  it('refuse une fiche du mauvais type et garde les fichiers déposés en mode démo', async () => {
    const s = await saisie()
    const { pre } = await fichesValidees()
    s.modules[0].fiche_quiz_id = pre.id
    await expect(staff.enregistrerProjet(s, edem)).rejects.toThrow('n’a pas le bon type')
    const chemin = await staff.deposerFichierCours('c1', new File(['%PDF-1.4'], 'Cours été.pdf', { type: 'application/pdf' }), edem)
    expect(chemin).toMatch(/^c1\/\d+-cours-ete\.pdf$/)
    expect((await db.fichier.get(chemin))?.type).toBe('application/pdf')
  })
})
