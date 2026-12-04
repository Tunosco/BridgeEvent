import { z } from 'zod';
import { isValidDate } from './event-draft.js';

// Même liste que le menu « Prestation » de ProviderFinder.jsx : les deux doivent rester alignées.
export const PROVIDER_CATEGORIES = ['Traiteur', 'Photographie', 'Décoration', 'Musique', 'Lieu de réception', 'Animateur', 'Organisation', 'Location de mobilier'];

// L'IA ne choisit pas de prestataires : elle traduit la demande en filtres, appliqués ensuite par la recherche classique.
export const providerSearchSchema = z.object({
  motCle: z.string().trim().max(80),
  categorie: z.enum(['', ...PROVIDER_CATEGORIES]),
  ville: z.string().trim().max(80),
  budgetMax: z.number().nonnegative().nullable(),
  date: z.string().refine(isValidDate),
});

export const PROVIDER_SEARCH_SYSTEM_PROMPT = `Tu aides un client à chercher un prestataire d'événement.
Transforme sa demande en filtres de recherche. Utilise uniquement les informations explicitement données, n'invente rien.
categorie : la catégorie la plus proche dans la liste fournie, ou une chaîne vide si aucune ne correspond.
motCle : un ou deux mots utiles absents de la catégorie (ex. « vegan », « jazz »), sinon une chaîne vide.
ville : la ville mentionnée, sinon une chaîne vide.
budgetMax : le budget maximum en euros pour ce prestataire, sinon null.
date : la date de l'événement au format AAAA-MM-JJ, déduite de la date du jour fournie si l'année manque, sinon une chaîne vide.
Renvoie un objet JSON avec exactement ces propriétés : motCle, categorie, ville, budgetMax, date.`;
