import { z } from 'zod';

export function isValidDate(value) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function createEventDraftSchema(eventTypes) {
  const eventTypeIds = new Set(eventTypes.map((type) => Number(type.id)));
  return z.object({
    titre: z.string().trim().min(1).max(120),
    typeEvenementId: z.number().int().positive().refine((id) => eventTypeIds.has(id)),
    dateDebut: z.string().refine(isValidDate),
    dateFin: z.string().refine(isValidDate),
    lieu: z.string().max(180),
    lieuxSecondaires: z.array(z.string().trim().min(1).max(180)).max(8),
    description: z.string().max(2000),
    nombreInvites: z.number().int().positive().nullable(),
    budget: z.number().nonnegative().nullable(),
  }).superRefine((draft, context) => {
    if (draft.dateDebut && draft.dateFin && draft.dateFin < draft.dateDebut) {
      context.addIssue({
        code: 'custom',
        path: ['dateFin'],
        message: 'La date de fin doit être égale ou postérieure à la date de début.',
      });
    }
  });
}

export const EVENT_DRAFT_SYSTEM_PROMPT = `Tu aides un utilisateur à préparer un brouillon d'événement.
Réponds dans la langue utilisée par l'utilisateur. Utilise uniquement les informations explicitement données.
N'invente aucune date, adresse, nombre d'invités ou budget : utilise une chaîne vide pour une date ou un lieu absent, et null pour un nombre ou un budget absent.
Choisis le type d'événement le plus proche dans la liste fournie et renvoie son identifiant numérique exact.
Rédige un titre court et une description fidèle au projet. N'ajoute aucun prestataire.
Renvoie un objet JSON avec exactement ces propriétés : titre, typeEvenementId, dateDebut, dateFin, lieu, lieuxSecondaires, description, nombreInvites, budget.
Les dates doivent être au format AAAA-MM-JJ ou être une chaîne vide. lieuxSecondaires doit être un tableau de chaînes.`;
