// Chiffrement de bout en bout de la messagerie (Web Crypto, aussi disponible sous Node).
// Chaque message est chiffré en AES-GCM avec une clé à usage unique ; cette clé est
// enveloppée en RSA-OAEP pour chaque appareil des participants et pour leur clé
// d'historique. Le serveur ne voit que l'enveloppe JSON.
const { subtle } = globalThis.crypto;
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
// Base32 de Crockford : sans I, L, O ni U pour éviter les confusions à la saisie.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const random = (length) => globalThis.crypto.getRandomValues(new Uint8Array(length));
const toBase64 = (buffer) => {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export function generateKeyPair(extractable) {
  return subtle.generateKey(
    { ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    extractable,
    ['encrypt', 'decrypt'],
  );
}

export async function exportPublicKey(publicKey) {
  return toBase64(await subtle.exportKey('spki', publicKey));
}

// publicKeys : { identifiant de destinataire: clé publique SPKI en base64 }
export async function encryptMessage(text, publicKeys) {
  const messageKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = random(12);
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv }, messageKey, new TextEncoder().encode(text));
  const rawKey = await subtle.exportKey('raw', messageKey);
  const keys = {};
  for (const [recipient, publicKey] of Object.entries(publicKeys)) {
    const key = await subtle.importKey('spki', fromBase64(publicKey), RSA, false, ['encrypt']);
    keys[recipient] = toBase64(await subtle.encrypt(RSA, key, rawKey));
  }
  return JSON.stringify({ v: 1, iv: toBase64(iv), ct: toBase64(ciphertext), keys });
}

export function parseEnvelope(content) {
  try {
    const envelope = JSON.parse(content);
    return envelope?.v === 1 && envelope.keys && typeof envelope.ct === 'string' ? envelope : null;
  } catch {
    return null;
  }
}

// candidates : [[identifiant de destinataire, clé privée], ...] essayés dans l'ordre.
export async function decryptMessage(envelope, candidates) {
  for (const [recipient, privateKey] of candidates) {
    if (!privateKey || !envelope.keys[recipient]) continue;
    const rawKey = await subtle.decrypt(RSA, privateKey, fromBase64(envelope.keys[recipient]));
    const messageKey = await subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv) }, messageKey, fromBase64(envelope.ct));
    return new TextDecoder().decode(plain);
  }
  throw new Error('Aucune clé de cet appareil ne permet de lire ce message.');
}

// Code de transfert vers un nouvel appareil. 20 caractères aléatoires = 100 bits :
// le serveur, qui garde la clé chiffrée par ce code, ne peut pas le deviner.
export function generateTransferCode() {
  return Array.from(random(20), (byte) => CODE_ALPHABET[byte & 31]).join('').match(/.{4}/g).join('-');
}

export function normalizeTransferCode(code) {
  return String(code).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}

async function keyFromCode(code, salt) {
  const material = await subtle.importKey('raw', new TextEncoder().encode(normalizeTransferCode(code)), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function lockPrivateKey(privateKey, code) {
  const salt = random(16);
  const iv = random(12);
  const pkcs8 = await subtle.exportKey('pkcs8', privateKey);
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, await keyFromCode(code, salt), pkcs8);
  return JSON.stringify({ salt: toBase64(salt), iv: toBase64(iv), data: toBase64(data) });
}

// Lève une erreur si le code est faux (l'authentification AES-GCM échoue).
// Clé exportable : le nouvel appareil pourra à son tour la transférer.
export async function unlockPrivateKey(locked, code) {
  const { salt, iv, data } = JSON.parse(locked);
  const pkcs8 = await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await keyFromCode(code, fromBase64(salt)), fromBase64(data));
  return subtle.importKey('pkcs8', pkcs8, RSA, true, ['decrypt']);
}
