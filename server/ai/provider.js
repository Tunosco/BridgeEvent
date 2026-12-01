// Seul fichier qui connaît le fournisseur du modèle (Mistral AI, hébergé dans l'UE).
// Pour changer de fournisseur, on ne réécrit que cette fonction : même entrée, même sortie (texte JSON brut).
const API_URL = 'https://api.mistral.ai/v1/chat/completions';

export async function completeJson({ system, user, signal }) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) throw new Error('AI_API_KEY non configurée');
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.AI_MODEL || 'mistral-small-latest',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal,
  });
  if (!response.ok) throw new Error(`Fournisseur IA : HTTP ${response.status}`);
  const data = await response.json();
  return data.choices?.[0]?.message?.content ?? '';
}
