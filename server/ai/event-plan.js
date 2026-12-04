import { z } from 'zod';

// L'IA choisit la répartition du budget et compose les ensembles ; le serveur vérifie ses choix
// et calcule lui-même budget, zone, disponibilités et avis de chaque ensemble (server/compatibility.js). L'IA ne note que le style.
export function createEventPlanSchema(categories) {
  const category = z.enum(categories);
  return z.object({
    repartition: z.array(z.object({
      categorie: category,
      montant: z.number().nonnegative(),
      explication: z.string().trim().min(1).max(400),
    })).length(categories.length).refine((items) => new Set(items.map((item) => item.categorie)).size === items.length),
    explicationRepartition: z.string().trim().min(1).max(600),
    ensembles: z.array(z.object({
      nom: z.string().trim().min(1).max(80),
      membres: z.array(z.object({ categorie: category, prestataireId: z.number().int() })).min(1).max(categories.length),
      stylePoints: z.number().int().min(0).max(20),
      explicationStyle: z.string().trim().min(1).max(600),
    })).max(3),
  });
}

// Garde les ensembles qui couvrent chaque prestation pourvue exactement une fois, avec un candidat envoyé pour cette prestation.
// candidatesByCategory : Map(categorie → Set des identifiants envoyés à l'IA).
export function keepValidSets(sets, candidatesByCategory) {
  const required = [...candidatesByCategory.keys()];
  return sets.filter((set) => set.membres.length === required.length
    && required.every((category) => {
      const members = set.membres.filter((member) => member.categorie === category);
      return members.length === 1 && candidatesByCategory.get(category).has(members[0].prestataireId);
    }));
}

export const EVENT_PLAN_SYSTEM_PROMPT = `Tu aides un client à organiser son événement avec plusieurs prestataires.
Tu reçois l'événement (type, description, nombre d'invités, budget total), les prestations qu'il veut, et pour chaque prestation des candidats
avec leur fiche, leur tarif de départ (null s'il n'est pas publié) et un score sur 55 déjà calculé pour la zone, les disponibilités et les avis.

1. repartition : un élément par prestation demandée, avec categorie, montant en euros et explication.
La somme des montants doit être exactement égale au budget total. Appuie-toi sur le nombre d'invités, les priorités exprimées dans la description
et les tarifs de départ des candidats. explication : une ou deux phrases qui justifient le montant avec ces éléments. explicationRepartition : la logique d'ensemble.

2. ensembles : jusqu'à 3 ensembles de prestataires qui prennent en charge tout l'événement.
Chaque ensemble contient exactement un membre par prestation qui a des candidats (categorie et prestataireId pris dans les candidats de cette prestation),
et ignore les prestations sans candidat. Un même prestataire peut figurer pour deux prestations s'il est candidat pour les deux.
Privilégie des ensembles dont les tarifs tiennent dans les montants alloués, avec un bon score sur 55 et un style cohérent. Propose des ensembles différents
(par exemple le plus fidèle au style, le plus économique). nom : un nom court et descriptif, sans superlatif publicitaire.
stylePoints (entier de 0 à 20) : cohérence de style entre les membres et avec l'événement, d'après leurs fiches uniquement
(16 à 20 : même style affirmé ; 10 à 15 : compatibles ; 4 à 9 : disparates ; 0 à 3 : contradictoires ; 10 si les fiches ne permettent pas de juger, en le disant).
explicationStyle : deux ou trois phrases qui citent les éléments des fiches et de l'événement. N'invente rien.

Renvoie un objet JSON avec exactement ces propriétés : repartition, explicationRepartition, ensembles.
Si aucune prestation n'a de candidat, renvoie ensembles : [].`;
