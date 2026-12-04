import { test } from 'node:test';
import assert from 'node:assert/strict';
import { providerSearchSchema } from './provider-search.js';

const valid = { motCle: 'vegan', categorie: 'Traiteur', ville: 'Nice', budgetMax: 1500, date: '2027-06-12' };

test('accepte des filtres complets et des filtres vides', () => {
  assert.equal(providerSearchSchema.safeParse(valid).success, true);
  assert.equal(providerSearchSchema.safeParse({ motCle: '', categorie: '', ville: '', budgetMax: null, date: '' }).success, true);
});

test('rejette une catégorie inconnue, un budget négatif et une date impossible', () => {
  assert.equal(providerSearchSchema.safeParse({ ...valid, categorie: 'Fleuriste' }).success, false);
  assert.equal(providerSearchSchema.safeParse({ ...valid, budgetMax: -10 }).success, false);
  assert.equal(providerSearchSchema.safeParse({ ...valid, date: '2027-02-30' }).success, false);
});
