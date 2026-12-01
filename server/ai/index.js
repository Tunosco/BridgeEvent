import { db } from '../db.js';
import { completeJson } from './provider.js';

const HOURLY_LIMIT = Number(process.env.AI_HOURLY_LIMIT || 30);
const TIMEOUT_MS = 20000;

// Appel générique au modèle. Ne lève jamais : renvoie { ok: true, data } ou { ok: false, reason }
// avec reason = 'limite' | 'invalide' | 'indisponible', et l'appelant affiche alors le formulaire classique.
// RGPD : `input` ne doit contenir que les champs utiles à la fonction (jamais nom d'invité, e-mail, téléphone, photo de personne).
export async function runAi({ userId, feature, schema, system, input }) {
  let status = 'erreur';
  let result = { ok: false, reason: 'indisponible' };
  try {
    // shortcut: deux appels simultanés peuvent dépasser la limite d'une unité ; suffisant pour un plafond de coût.
    const since = new Date(Date.now() - 3600000).toISOString();
    const { count } = await db.prepare(`SELECT COUNT(*) AS "count" FROM ai_usage
      WHERE utilisateur_id = ? AND date_creation >= ?`).get(userId, since);
    if (Number(count) >= HOURLY_LIMIT) return { ok: false, reason: 'limite' };

    const raw = await completeJson({
      system: `${system}\nRéponds uniquement par un objet JSON valide, sans texte autour.`,
      user: JSON.stringify(input),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let parsed;
    try {
      parsed = schema.safeParse(JSON.parse(raw));
    } catch {
      parsed = { success: false };
    }
    if (parsed.success) {
      status = 'ok';
      result = { ok: true, data: parsed.data };
    } else {
      status = 'invalide';
      result = { ok: false, reason: 'invalide' };
    }
  } catch (error) {
    // Message d'erreur technique seulement (réseau, HTTP, clé) : jamais le contenu échangé.
    console.error(`[ai] ${feature} : ${error.message}`);
  }
  try {
    await db.prepare(`INSERT INTO ai_usage (utilisateur_id, fonction, statut, date_creation)
      VALUES (?, ?, ?, ?)`).run(userId, feature, status, new Date().toISOString());
  } catch (error) {
    console.error(`[ai] journalisation impossible : ${error.message}`);
  }
  return result;
}

// Message affiché à l'utilisateur selon la raison de l'échec.
export const AI_FALLBACK_MESSAGES = {
  limite: 'Vous avez atteint la limite de suggestions automatiques pour cette heure. Vous pouvez continuer sans.',
  invalide: 'La suggestion automatique n’a pas abouti. Vous pouvez continuer sans.',
  indisponible: 'La suggestion automatique est indisponible pour le moment. Vous pouvez continuer sans.',
};
