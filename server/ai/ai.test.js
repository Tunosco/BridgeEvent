// Tests du socle IA, sur une base SQLite jetable et un fournisseur simulé (aucun appel réseau réel).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

delete process.env.DATABASE_URL;
process.env.DB_PATH = path.join(os.tmpdir(), `bridgeevent-ai-test-${process.pid}.sqlite`);
process.env.AI_API_KEY = 'cle-de-test';
process.env.AI_HOURLY_LIMIT = '4';

const { db, initializeDatabase } = await import('../db.js');
const { runAi } = await import('./index.js');

await initializeDatabase();
const { id: userId } = await db.prepare(`INSERT INTO utilisateur (prenom, nom, email, mot_de_passe_hash)
  VALUES ('Test', 'IA', 'test@example.invalid', 'x') RETURNING id`).get();

const schema = z.object({ ville: z.string(), invites: z.number().int().positive() });
const call = { userId, feature: 'test', schema, system: 'Extrais la ville et le nombre d’invités.', input: { texte: '120 personnes à Grasse' } };

function mockProvider(content, status = 200) {
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
}
const statuses = async () => (await db.prepare('SELECT statut FROM ai_usage WHERE utilisateur_id = ? ORDER BY id').all(userId)).map((row) => row.statut);

test('réponse conforme au schéma : données validées', async () => {
  mockProvider('{"ville":"Grasse","invites":120}');
  assert.deepEqual(await runAi(call), { ok: true, data: { ville: 'Grasse', invites: 120 } });
});

test('réponse hors schéma ou non JSON : repli, sans erreur levée', async () => {
  mockProvider('{"ville":"Grasse","invites":"beaucoup"}');
  assert.deepEqual(await runAi(call), { ok: false, reason: 'invalide' });
  mockProvider('Voici votre événement !');
  assert.deepEqual(await runAi(call), { ok: false, reason: 'invalide' });
});

test('fournisseur en erreur : repli « indisponible »', async () => {
  mockProvider('', 500);
  assert.deepEqual(await runAi(call), { ok: false, reason: 'indisponible' });
});

test('limite par heure atteinte : aucun appel au fournisseur', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; };
  assert.deepEqual(await runAi(call), { ok: false, reason: 'limite' });
  assert.equal(called, false);
});

test('journal : un statut par appel, sans contenu', async () => {
  assert.deepEqual(await statuses(), ['ok', 'invalide', 'invalide', 'erreur']);
  const columns = (await db.prepare('PRAGMA table_info(ai_usage)').all()).map((column) => column.name);
  assert.deepEqual(columns, ['id', 'utilisateur_id', 'fonction', 'statut', 'date_creation']);
});
