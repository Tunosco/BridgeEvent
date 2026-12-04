import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptMessage, encryptMessage, exportPublicKey, generateKeyPair, generateTransferCode,
  lockPrivateKey, normalizeTransferCode, parseEnvelope, unlockPrivateKey,
} from './e2e-crypto.js';

test('chaque destinataire lit le message, un tiers non, et le serveur ne voit pas le texte', async () => {
  const alice = await generateKeyPair(false);
  const bob = await generateKeyPair(false);
  const eve = await generateKeyPair(false);
  const text = 'Devis : 1 200 € pour le 12 juin.\n'.repeat(150); // > 4 000 caractères
  const content = await encryptMessage(text, { d1: await exportPublicKey(alice.publicKey), d2: await exportPublicKey(bob.publicKey) });

  assert.ok(!content.includes('Devis'));
  const envelope = parseEnvelope(content);
  assert.equal(await decryptMessage(envelope, [['d1', alice.privateKey]]), text);
  assert.equal(await decryptMessage(envelope, [['d9', eve.privateKey], ['d2', bob.privateKey]]), text);
  await assert.rejects(decryptMessage(envelope, [['d3', eve.privateKey]]));
  await assert.rejects(decryptMessage(envelope, [['d1', eve.privateKey]]));
});

test('la clé d’historique passe d’un appareil à l’autre avec le code, même mal tapé, et pas avec un autre', async () => {
  const history = await generateKeyPair(true);
  const code = generateTransferCode();
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
  const locked = await lockPrivateKey(history.privateKey, code);

  const content = await encryptMessage('Bonjour', { h7: await exportPublicKey(history.publicKey) });
  const unlocked = await unlockPrivateKey(locked, ` ${code.toLowerCase().replace(/-/g, ' ')} `);
  assert.equal(await decryptMessage(parseEnvelope(content), [['h7', unlocked]]), 'Bonjour');
  await assert.rejects(unlockPrivateKey(locked, generateTransferCode()));

  // Le nouvel appareil peut à son tour transférer la clé.
  const secondCode = generateTransferCode();
  const relayed = await unlockPrivateKey(await lockPrivateKey(unlocked, secondCode), secondCode);
  assert.equal(await decryptMessage(parseEnvelope(content), [['h7', relayed]]), 'Bonjour');
});

test('les messages non chiffrés ne sont pas pris pour des enveloppes', () => {
  assert.equal(parseEnvelope('Demande de devis'), null);
  assert.equal(parseEnvelope('{"v":2}'), null);
  assert.equal(normalizeTransferCode('o1l-i'), '0111');
});
