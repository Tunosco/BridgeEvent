// Clés de messagerie de l'appareil (IndexedDB) et envoi/lecture des messages chiffrés.
// Tout est automatique ; seul le passage de l'historique vers un nouvel appareil demande
// un code (Paramètres > Appareils connectés), généré sur un appareil qui possède déjà la clé d'historique.
import {
  createE2eTransfer, deleteE2eTransfer, getConversationKeys, getE2eState, getE2eTransfer,
  registerE2eDevice, saveE2eHistoryKey, sendConversationMessage,
} from './api';
import {
  decryptMessage, encryptMessage, exportPublicKey, generateKeyPair, generateTransferCode,
  lockPrivateKey, parseEnvelope, unlockPrivateKey,
} from './e2e-crypto';

// Enregistrement local par utilisateur : { deviceId, devicePrivateKey, historyPrivateKey? }
function withStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('bridgeevent_e2e', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('keys', mode);
      const request = run(transaction.objectStore('keys'));
      transaction.oncomplete = () => { database.close(); resolve(request.result); };
      transaction.onerror = () => { database.close(); reject(transaction.error); };
    };
  });
}
const readLocal = (userId) => withStore('readonly', (store) => store.get(String(userId)));
const writeLocal = (userId, record) => withStore('readwrite', (store) => store.put(record, String(userId)));

// Nom affiché dans Paramètres > Appareils connectés, ex. « Chrome sur Windows ».
function deviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navigateur';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} sur ${os}` : browser;
}

async function setup(userId) {
  const local = await readLocal(userId);
  // Le deviceId permet au serveur de rattacher la session courante à cet appareil.
  const server = await getE2eState(local?.deviceId);
  let record = local || {};
  if (!record.deviceId || !server.deviceIds.includes(record.deviceId)) {
    const pair = await generateKeyPair(false);
    const { id } = await registerE2eDevice(await exportPublicKey(pair.publicKey), deviceName());
    record = { ...record, deviceId: id, devicePrivateKey: pair.privateKey };
  }
  if (!server.hasHistoryKey) {
    // Premier appareil du compte : il crée la clé d'historique, qui ne quitte jamais l'appareil
    // autrement que chiffrée par un code de transfert.
    const pair = await generateKeyPair(true);
    const { created } = await saveE2eHistoryKey(await exportPublicKey(pair.publicKey));
    if (created) record = { ...record, historyPrivateKey: pair.privateKey };
  }
  await writeLocal(userId, record);
  return { canReadHistory: Boolean(record.historyPrivateKey) };
}

const setups = new Map();
// Idempotent : un seul enregistrement d'appareil même si l'App et la messagerie l'appellent ensemble.
// Une nouvelle connexion dans le même onglet relance setup, pour rattacher la nouvelle session à l'appareil.
export function ensureE2eKeys(userId) {
  const key = `${userId}:${localStorage.getItem('bridgeevent_token') || localStorage.getItem('eventbridge_token')}`;
  if (!setups.has(key)) {
    setups.set(key, setup(userId).catch((error) => { setups.delete(key); throw error; }));
  }
  return setups.get(key);
}

// Sur un appareil qui a la clé d'historique : renvoie un code à saisir sur le nouvel appareil.
export async function createTransferCode(userId) {
  const { historyPrivateKey } = (await readLocal(userId)) || {};
  if (!historyPrivateKey) throw new Error('Cet appareil n’a pas accès à vos anciens messages.');
  const code = generateTransferCode();
  await createE2eTransfer(await lockPrivateKey(historyPrivateKey, code));
  return code;
}

// Sur le nouvel appareil : récupère la clé d'historique avec le code. Le transfert n'est
// supprimé du serveur qu'une fois le code accepté, pour pouvoir corriger une faute de frappe.
export async function redeemTransferCode(userId, code) {
  const { encryptedPrivateKey } = await getE2eTransfer();
  let historyPrivateKey;
  try {
    historyPrivateKey = await unlockPrivateKey(encryptedPrivateKey, code);
  } catch {
    throw new Error('Code incorrect. Vérifiez-le ou générez-en un nouveau sur votre autre appareil.');
  }
  await writeLocal(userId, { ...(await readLocal(userId)), historyPrivateKey });
  setups.clear();
  await deleteE2eTransfer();
}

export async function sendEncryptedMessage(conversationId, text) {
  const { participantIds, devices, historyKeys } = await getConversationKeys(conversationId);
  const missing = participantIds.filter((id) => !devices.some((d) => d.userId === id) && !historyKeys.some((h) => h.userId === id));
  if (missing.length) {
    throw new Error('Votre correspondant n’a pas encore activé la messagerie chiffrée. Il pourra recevoir vos messages après sa prochaine connexion.');
  }
  const publicKeys = {};
  for (const device of devices) publicKeys[`d${device.id}`] = device.publicKey;
  for (const key of historyKeys) publicKeys[`h${key.userId}`] = key.publicKey;
  return sendConversationMessage(conversationId, await encryptMessage(text, publicKeys));
}

// Renvoie le texte clair de chaque contenu, ou null s'il n'est pas lisible sur cet appareil.
// Les anciens messages non chiffrés sont rendus tels quels.
export async function readMessages(userId, contents) {
  const record = (await readLocal(userId)) || {};
  const candidates = [[`d${record.deviceId}`, record.devicePrivateKey], [`h${userId}`, record.historyPrivateKey]];
  return Promise.all(contents.map(async (content) => {
    if (content == null) return null;
    const envelope = parseEnvelope(content);
    if (!envelope) return content;
    return decryptMessage(envelope, candidates).catch(() => null);
  }));
}
