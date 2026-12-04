import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreBudget, scoreZone, scoreAvailability, scoreReviews, scoreProvider, STANDARD_WEIGHTS, AI_WEIGHTS } from './compatibility.js';
import { createProviderStyleSchema } from './ai/provider-style.js';

test('barèmes : 100 points dans les deux comparateurs', () => {
  const sum = (weights) => Object.values(weights).reduce((total, value) => total + value, 0);
  assert.equal(sum(STANDARD_WEIGHTS), 100);
  assert.equal(sum(AI_WEIGHTS), 100);
});

test('budget : plein, dégressif jusqu’à +25 %, neutre sans tarif', () => {
  assert.equal(scoreBudget(1200, 1500, 30).points, 30);
  assert.equal(scoreBudget(1650, 1500, 30).points, 18); // +10 % → 30 × (1 − 0,10/0,25) = 18
  assert.equal(scoreBudget(2000, 1500, 30).points, 0);
  assert.equal(scoreBudget(null, 1500, 30).points, 15);
  assert.equal(scoreBudget(100, 0, 30).points, 0);
});

test('zone : ville, accents, code postal de département, proportion des lieux couverts', () => {
  assert.equal(scoreZone(['Château de Crémat, Nice'], ['nice'], 25).points, 25);
  assert.equal(scoreZone(['Grasse'], ['Grâsse'], 25).points, 25);
  assert.equal(scoreZone(['06130 Grasse'], ['06'], 25).points, 25);
  assert.equal(scoreZone(['Nice', 'Marseille'], ['Nice'], 25).points, 12.5);
  assert.equal(scoreZone(['Nice'], ['Nîmes'], 25).points, 0);
  assert.equal(scoreZone(['Nice'], [], 25).points, 0);
});

test('disponibilités : confirmée, inconnue, bloquée, partielle', () => {
  const event = ['2027-06-12', '2027-06-13'];
  assert.equal(scoreAvailability(...event, [{ dateDebut: '2027-06-01', dateFin: '2027-06-30', statut: 'disponible' }], 25).points, 25);
  assert.equal(scoreAvailability(...event, [], 25).points, 12.5);
  assert.equal(scoreAvailability(...event, [{ dateDebut: '2027-06-13', dateFin: '2027-06-13', statut: 'indisponible' }], 25).points, 0);
  assert.equal(scoreAvailability(...event, [{ dateDebut: '2027-06-12', dateFin: '2027-06-12', statut: 'disponible' }], 25).points, 18.8);
});

test('avis : un seul 5/5 pèse moins que vingt 4,8/5', () => {
  assert.equal(scoreReviews(0, null, 20).points, 12.5);
  assert.ok(scoreReviews(1, 5, 20).points < scoreReviews(20, 4.8, 20).points);
  assert.equal(scoreReviews(1000, 1, 20).points < 0.2, true);
});

test('score total = somme arrondie des critères, chacun expliqué', () => {
  const result = scoreProvider(
    { dateDebut: '2027-06-12', dateFin: '2027-06-12', lieux: ['Nice'], budget: 2000 },
    { prix: 1800, zones: ['Nice'], disponibilites: [], nombreAvis: 0, noteMoyenne: null },
  );
  assert.equal(result.score, Math.round(30 + 25 + 12.5 + 12.5));
  for (const critere of Object.values(result.criteres)) assert.ok(critere.explication.length > 10);
});

test('schéma IA : refuse un prestataire non envoyé ou des points hors barème', () => {
  const schema = createProviderStyleSchema([4, 7]);
  const valid = { styleEvenement: 'Champêtre', prestataires: [{ id: 4, points: 15, explication: 'Fiche « mariage bohème en plein air ».' }] };
  assert.equal(schema.safeParse(valid).success, true);
  assert.equal(schema.safeParse({ ...valid, prestataires: [{ ...valid.prestataires[0], id: 99 }] }).success, false);
  assert.equal(schema.safeParse({ ...valid, prestataires: [{ ...valid.prestataires[0], points: 25 }] }).success, false);
});

test('répartition : somme exacte du budget, ajustement signalé', async () => {
  const { normalizeAllocation } = await import('./compatibility.js');
  const exact = normalizeAllocation([{ categorie: 'Traiteur', montant: 6000 }, { categorie: 'Musique', montant: 2000 }], 8000);
  assert.deepEqual(exact.items.map((item) => item.montant), [6000, 2000]);
  assert.equal(exact.ajustee, false);
  const off = normalizeAllocation([{ categorie: 'Traiteur', montant: 1 }, { categorie: 'Musique', montant: 1 }, { categorie: 'Décoration', montant: 1 }], 1000);
  assert.equal(off.items.reduce((sum, item) => sum + item.montant, 0), 1000);
  assert.equal(off.ajustee, true);
});

test('ensemble : moyenne des membres par critère, détail conservé', async () => {
  const { scoreSet } = await import('./compatibility.js');
  const set = scoreSet([
    { membre: 'Traiteur · A', criteres: { budget: { points: 25, max: 25, explication: 'a' } } },
    { membre: 'Musique · B', criteres: { budget: { points: 10, max: 25, explication: 'b' } } },
  ]);
  assert.equal(set.budget.points, 17.5);
  assert.equal(set.budget.details.length, 2);
});

test('ensembles IA : un membre valide par prestation pourvue, sinon écarté', async () => {
  const { keepValidSets, createEventPlanSchema } = await import('./ai/event-plan.js');
  const candidates = new Map([['Traiteur', new Set([1, 2])], ['Musique', new Set([3])]]);
  const set = (membres) => ({ nom: 'x', membres, stylePoints: 12, explicationStyle: 'y' });
  const valid = set([{ categorie: 'Traiteur', prestataireId: 1 }, { categorie: 'Musique', prestataireId: 3 }]);
  const kept = keepValidSets([
    valid,
    set([{ categorie: 'Traiteur', prestataireId: 1 }]), // prestation manquante
    set([{ categorie: 'Traiteur', prestataireId: 3 }, { categorie: 'Musique', prestataireId: 3 }]), // 3 n'est pas candidat traiteur
    set([{ categorie: 'Traiteur', prestataireId: 1 }, { categorie: 'Traiteur', prestataireId: 2 }]), // doublon
  ], candidates);
  assert.deepEqual(kept, [valid]);
  const schema = createEventPlanSchema(['Traiteur', 'Musique']);
  const plan = { repartition: [{ categorie: 'Traiteur', montant: 6000, explication: 'a' }, { categorie: 'Musique', montant: 2000, explication: 'b' }], explicationRepartition: 'c', ensembles: [valid] };
  assert.equal(schema.safeParse(plan).success, true);
  assert.equal(schema.safeParse({ ...plan, repartition: [plan.repartition[0], plan.repartition[0]] }).success, false);
  assert.equal(schema.safeParse({ ...plan, repartition: [plan.repartition[0]] }).success, false);
});
