import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEventDraftSchema } from './event-draft.js';

const schema = createEventDraftSchema([
  { id: 2, libelle: 'Mariage' },
  { id: 3, libelle: 'Anniversaire' },
]);

const validDraft = {
  titre: 'Anniversaire à Nice',
  typeEvenementId: 3,
  dateDebut: '2027-05-15',
  dateFin: '2027-05-15',
  lieu: 'Nice',
  lieuxSecondaires: [],
  description: 'Un anniversaire en extérieur.',
  nombreInvites: 40,
  budget: 2500,
};

test('accepte un brouillon complet lié à un type existant', () => {
  assert.equal(schema.safeParse(validDraft).success, true);
});

test('accepte les informations inconnues sans les inventer', () => {
  assert.equal(schema.safeParse({
    ...validDraft,
    dateDebut: '',
    dateFin: '',
    lieu: '',
    nombreInvites: null,
    budget: null,
  }).success, true);
});

test('rejette un type inconnu, une date impossible et un intervalle inversé', () => {
  assert.equal(schema.safeParse({ ...validDraft, typeEvenementId: 999 }).success, false);
  assert.equal(schema.safeParse({ ...validDraft, dateDebut: '2027-02-30' }).success, false);
  assert.equal(schema.safeParse({ ...validDraft, dateFin: '2027-05-14' }).success, false);
});
