// Vérifie les calculs affichés (équivalent mensuel, économie annuelle) sur les prix de la configuration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUBSCRIPTION_PLANS, annualMonthlyEquivalent, annualSavingPercent, monthsUntilEvent, eventPassPrice } from './subscription-plans.js';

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

test('mois restants avant l’événement : tout mois commencé compte', () => {
  assert.equal(monthsUntilEvent('2027-06-27', '2027-06-26'), 1);
  assert.equal(monthsUntilEvent('2027-03-31', '2027-01-01'), 3);
  assert.equal(monthsUntilEvent('2027-04-02', '2027-01-01'), 4);
  assert.equal(monthsUntilEvent('2027-01-01', '2027-01-01'), 0);
  assert.equal(monthsUntilEvent('2026-12-01', '2027-01-01'), 0);
  assert.equal(monthsUntilEvent('', '2027-01-01'), 0);
});

test('prix jusqu’à l’événement : proportionnel aux mois restants, moins cher que les mensualités', () => {
  assert.equal(eventPassPrice(byId.essentiel, 3), 12.25);
  assert.equal(eventPassPrice(byId.serenite, 3), 22.25);
  assert.equal(eventPassPrice(byId.essentiel, 12), byId.essentiel.annual);
  for (const months of [1, 6, 18]) assert.ok(eventPassPrice(byId.serenite, months) < months * byId.serenite.monthly);
});
