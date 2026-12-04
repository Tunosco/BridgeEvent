import { z } from 'zod';

// L'IA ne note que le style (0 à 20) : budget, zone, disponibilités et avis restent calculés par server/compatibility.js,
// pour que ces points soient exacts et identiques à ceux du comparateur gratuit.
export function createProviderStyleSchema(providerIds) {
  const ids = new Set(providerIds);
  return z.object({
    styleEvenement: z.string().trim().min(1).max(300),
    prestataires: z.array(z.object({
      id: z.number().int().refine((id) => ids.has(id)),
      points: z.number().int().min(0).max(20),
      explication: z.string().trim().min(1).max(500),
    })).max(providerIds.length),
  });
}

export const PROVIDER_STYLE_SYSTEM_PROMPT = `Tu évalues l'accord de style entre un événement et des prestataires.
Le style, c'est l'ambiance et l'esthétique : par exemple champêtre, bohème, classique, chic, moderne, festif, intimiste, traditionnel, minimaliste.
Déduis le style de l'événement de son type et de sa description. Déduis le style de chaque prestataire uniquement de sa description et de ses prestations.
Ne juge ni le prix, ni le lieu, ni les dates, ni les avis : ils sont notés ailleurs.
Pour chaque prestataire, donne points (entier de 0 à 20) :
16 à 20 : style clairement identique ou complémentaire, appuyé sur des mots précis de sa fiche ;
10 à 15 : style compatible ou polyvalent ;
4 à 9 : style plutôt différent ;
0 à 3 : style opposé.
Si la fiche du prestataire ou la description de l'événement ne permet pas de juger, donne 10 et dis que l'information manque.
explication : une ou deux phrases en français qui citent les éléments de la fiche et de l'événement sur lesquels tu t'appuies. N'invente rien.
styleEvenement : une phrase qui résume le style retenu pour l'événement et pourquoi.
Renvoie un objet JSON avec exactement ces propriétés : styleEvenement, prestataires (tableau d'objets id, points, explication), un élément par prestataire fourni.`;
