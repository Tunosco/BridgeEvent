// Vérifie les calculs affichés (équivalent mensuel, économie annuelle) sur les prix de la configuration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUBSCRIPTION_PLANS, annualMonthlyEquivalent, annualSavingPercent } from './subscription-plans.js';

const byId = Object.fromEntries(
  [...SUBSCRIPTION_PLANS.client.plans, ...SUBSCRIPTION_PLANS.provider.plans].map((plan) => [plan.id, plan]),
);

test('équivalent mensuel arrondi au centime', () => {
  assert.equal(annualMonthlyEquivalent(byId.essentiel), 4.08);
  assert.equal(annualMonthlyEquivalent(byId.serenite), 7.42);
  assert.equal(annualMonthlyEquivalent(byId.pro), 24.17);
  assert.equal(annualMonthlyEquivalent(byId.premium), 49.17);
  assert.equal(annualMonthlyEquivalent(byId.decouverte), 0);
});

test('économie annuelle par rapport à 12 mensualités', () => {
  assert.equal(annualSavingPercent(byId.essentiel), 18);
  assert.equal(annualSavingPercent(byId.serenite), 26);
  assert.equal(annualSavingPercent(byId.pro), 17);
  assert.equal(annualSavingPercent(byId.vitrine), 0);
});

test('chaque formule payante coûte moins cher à l’année qu’en 12 mensualités', () => {
  for (const plan of Object.values(byId).filter((item) => item.monthly > 0)) {
    assert.ok(plan.annual < plan.monthly * 12, plan.id);
  }
});
