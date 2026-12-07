import { describe, expect, it } from 'vitest'
import { consigne, enBase64, erreurFournisseur, extraireJson, normaliser, requete } from '../../supabase/functions/generer-cours/index'

const reponseIa = '```json\n' + JSON.stringify({
  resume: 'Au marché, ta maman pèse les tomates…',
  carte_mentale: { titre: 'Capteurs', enfants: [{ titre: 'Lumière', enfants: [{ titre: 'LDR', enfants: [{ titre: 'trop profond', enfants: [{ titre: 'x' }] }] }] }, { titre: '' }] },
  cartes: [{ recto: 'Qu’est-ce qu’un capteur ?', verso: 'Un « sens » du robot' }, { recto: 'vide' }],
  quiz: [
    { enonce: 'Quel capteur mesure la lumière ?', multiple: true, choix: [{ texte: 'LDR', correct: true }, { texte: 'Moteur', correct: false }] },
    { enonce: 'Sans bonne réponse', choix: [{ texte: 'a', correct: false }, { texte: 'b', correct: false }] },
    { enonce: 'Deux bonnes réponses', choix: [{ texte: 'a', correct: true }, { texte: 'b', correct: true }, { texte: 'c' }] },
  ],
}) + '\n```'

describe('génération de contenus de cours', () => {
  it('lit le JSON même entouré de texte et ne garde que ce qui est bien formé', () => {
    const c = normaliser(extraireJson(`Voici :\n${reponseIa}\nBonne journée`))
    expect(c.resume).toMatch(/^Au marché/)
    expect(c.carte_mentale.enfants).toHaveLength(1) // branche sans titre retirée
    expect(c.carte_mentale.enfants?.[0].enfants?.[0].enfants?.[0].enfants).toBeUndefined() // 3 niveaux au plus
    expect(c.cartes).toHaveLength(1)
    expect(c.quiz.map((q) => [q.enonce, q.multiple])).toEqual([['Quel capteur mesure la lumière ?', false], ['Deux bonnes réponses', true]])
  })

  it('refuse une réponse vide ou sans JSON', () => {
    expect(() => extraireJson('Désolé, je ne peux pas.')).toThrow('JSON')
    expect(() => normaliser({})).toThrow('rien proposé')
  })

  it('la consigne impose le point de départ familier avant la définition', () => {
    expect(consigne('Les capteurs', 'fr')).toContain('ne commence jamais par une définition')
    expect(consigne('Sensors', 'en')).toContain('en anglais')
  })

  it('construit la requête de chaque fournisseur avec le PDF', () => {
    const g = requete('gemini', 'gemini-3.5-flash', 'cle-g', 'UERG', 'consigne')
    expect(g.url).toContain('/models/gemini-3.5-flash:generateContent')
    expect((g.init.headers as Record<string, string>)['x-goog-api-key']).toBe('cle-g')
    expect(JSON.parse(g.init.body as string).contents[0].parts[0].inline_data.mime_type).toBe('application/pdf')
    expect(g.lire({ candidates: [{ content: { parts: [{ text: '{"a"' }, { text: ':1}' }] } }] })).toBe('{"a":1}')

    const a = requete('anthropic', 'claude-sonnet-5-5', 'cle-a', 'UERG', 'consigne')
    const corpsA = JSON.parse(a.init.body as string)
    expect([a.url, corpsA.model, corpsA.messages[0].content[0].type]).toEqual(['https://api.anthropic.com/v1/messages', 'claude-sonnet-5-5', 'document'])
    expect(a.lire({ content: [{ type: 'text', text: 'ok' }] })).toBe('ok')

    const o = requete('openai', 'gpt-5.5', 'cle-o', 'UERG', 'consigne')
    expect(JSON.parse(o.init.body as string).input[0].content[0].file_data).toBe('data:application/pdf;base64,UERG')
    expect(o.lire({ output: [{ content: [{ type: 'output_text', text: 'ok' }] }] })).toBe('ok')

    expect(JSON.parse(requete('gemini', 'm', 'k', undefined, 'test').init.body as string).contents[0].parts).toEqual([{ text: 'test' }])
  })

  it('encode un gros PDF en base64 et explique les erreurs des fournisseurs', () => {
    const octets = new Uint8Array(100_000).map((_, i) => i % 256)
    expect(atob(enBase64(octets)).length).toBe(100_000)
    expect(erreurFournisseur('gemini', 401, '{}')).toContain('Clé gemini refusée')
    expect(erreurFournisseur('openai', 404, '{}')).toContain('Modèle introuvable')
    expect(erreurFournisseur('anthropic', 500, '{"error":{"message":"surchargé"}}')).toBe('Erreur anthropic (500) : surchargé')
  })
})
