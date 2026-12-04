// Score de compatibilité prestataire / événement, sans IA : chaque critère renvoie ses points et une phrase qui les justifie.
// Barème sur 100 (comparateur gratuit). Le comparateur IA réutilise ces critères sur 80 et ajoute le style sur 20.
export const STANDARD_WEIGHTS = { budget: 30, zone: 25, disponibilite: 25, avis: 20 };
export const AI_WEIGHTS = { budget: 25, zone: 20, disponibilite: 20, avis: 15, style: 20 };

// Les fiches avec peu d'avis sont ramenées vers une note neutre (moyenne bayésienne).
const REVIEW_PRIOR = 3.5;
const REVIEW_PRIOR_WEIGHT = 3;
// Au-delà de 25 % de dépassement du budget, le critère budget vaut 0.
const BUDGET_TOLERANCE = 0.25;

const euros = (value) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} €`;
const oneDecimal = (value) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
const round1 = (value) => Math.round(value * 10) / 10;
const normalize = (text) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function scoreBudget(price, budget, max) {
  if (price === null || price === undefined) {
    return { points: max / 2, max, explication: `Aucun tarif publié : note neutre (${max / 2}/${max}). Demandez un devis pour comparer.` };
  }
  if (price <= budget) {
    return { points: max, max, explication: `Tarif de départ ${euros(price)} pour un budget de ${euros(budget)} : dans le budget.` };
  }
  const overrun = budget > 0 ? (price - budget) / budget : Infinity;
  const points = round1(Math.max(0, max * (1 - overrun / BUDGET_TOLERANCE)));
  const detail = budget > 0 ? ` (+${Math.round(overrun * 100)} %)` : '';
  return {
    points,
    max,
    explication: `Tarif de départ ${euros(price)} pour un budget de ${euros(budget)} : dépassement de ${euros(price - budget)}${detail}. `
      + `Le critère perd tous ses points à partir de ${Math.round(BUDGET_TOLERANCE * 100)} % de dépassement.`,
  };
}

// shortcut: comparaison de textes (ville, département) sans géocodage ; passer à des coordonnées GPS si les zones deviennent des rayons en km.
export function scoreZone(eventLocations, providerZones, max) {
  const locations = eventLocations.map((label) => String(label || '').trim()).filter(Boolean);
  const zones = providerZones.map(normalize).filter((zone) => zone.length >= 2);
  if (!locations.length) return { points: max / 2, max, explication: 'Aucun lieu renseigné pour l’événement : note neutre.' };
  if (!zones.length) return { points: 0, max, explication: 'Le prestataire n’a indiqué ni zone d’intervention ni ville.' };
  const covered = locations.filter((location) => {
    const place = ` ${normalize(location)} `;
    // Une zone « 06 » couvre un lieu dont le code postal commence par 06.
    return zones.some((zone) => place.includes(` ${zone} `) || ` ${zone} `.includes(place)
      || (/^\d{2}$/.test(zone) && new RegExp(` ${zone}\\d{3} `).test(place)));
  });
  const points = round1(max * covered.length / locations.length);
  const missing = locations.filter((location) => !covered.includes(location));
  return {
    points,
    max,
    explication: `${covered.length} lieu(x) sur ${locations.length} dans sa zone`
      + (covered.length ? ` (${covered.join(', ')})` : '')
      + (missing.length ? ` ; hors zone déclarée : ${missing.join(', ')}` : '')
      + `. Zones déclarées : ${providerZones.filter(Boolean).join(', ')}.`,
  };
}

function eachDay(start, end) {
  const days = [];
  for (let day = new Date(`${start}T00:00:00Z`); day <= new Date(`${end}T00:00:00Z`) && days.length < 366; day.setUTCDate(day.getUTCDate() + 1)) {
    days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

// periods : [{ dateDebut, dateFin, statut: 'disponible' | 'indisponible' }] saisies par le prestataire.
export function scoreAvailability(start, end, periods, max) {
  if (!start) return { points: max / 2, max, explication: 'Date de l’événement non renseignée : note neutre.' };
  const days = eachDay(start, end || start);
  const status = (day, value) => periods.some((period) => period.statut === value && period.dateDebut <= day && period.dateFin >= day);
  const blocked = days.filter((day) => status(day, 'indisponible'));
  if (blocked.length) {
    return { points: 0, max, explication: `Indisponible ${blocked.length === days.length ? 'sur toute la période' : `${blocked.length} jour(s) sur ${days.length}`} (à partir du ${blocked[0].split('-').reverse().join('/')}).` };
  }
  const confirmed = days.filter((day) => status(day, 'disponible')).length;
  // Un jour non renseigné vaut la moitié d'un jour confirmé : le prestataire peut être libre sans l'avoir saisi.
  const points = round1(max * (confirmed + (days.length - confirmed) / 2) / days.length);
  if (confirmed === days.length) return { points, max, explication: `Disponibilité confirmée dans son calendrier pour ${days.length > 1 ? `les ${days.length} jours` : 'la date'}.` };
  return {
    points,
    max,
    explication: confirmed
      ? `Disponible confirmé ${confirmed} jour(s) sur ${days.length} ; les autres jours ne sont pas renseignés (moitié des points).`
      : 'Aucune disponibilité saisie à cette date : à confirmer avec le prestataire (moitié des points).',
  };
}

export function scoreReviews(count, average, max) {
  const adjusted = (count * (average || 0) + REVIEW_PRIOR_WEIGHT * REVIEW_PRIOR) / (count + REVIEW_PRIOR_WEIGHT);
  const points = round1(max * (adjusted - 1) / 4);
  if (!count) return { points, max, explication: `Aucun avis : note neutre de ${oneDecimal(REVIEW_PRIOR)}/5.` };
  return {
    points,
    max,
    explication: `${oneDecimal(average)}/5 sur ${count} avis, soit ${oneDecimal(adjusted)}/5 après pondération `
      + `(les fiches avec peu d’avis sont ramenées vers ${oneDecimal(REVIEW_PRIOR)}/5 pour qu’un seul avis ne suffise pas).`,
  };
}

// Répartition proposée par l'IA → montants entiers en euros dont la somme vaut exactement le budget (règle de trois, reste d'arrondi au plus gros poste).
export function normalizeAllocation(items, budget) {
  const target = Math.round(budget);
  const total = items.reduce((sum, item) => sum + item.montant, 0);
  const scaled = items.map((item) => ({ ...item, montant: Math.floor(total > 0 ? item.montant * target / total : target / items.length) }));
  const largest = scaled.reduce((best, item, index) => (item.montant > scaled[best].montant ? index : best), 0);
  scaled[largest].montant += target - scaled.reduce((sum, item) => sum + item.montant, 0);
  return { items: scaled, ajustee: Math.abs(total - target) > 1 };
}

// Barème d'un ensemble : chaque critère est la moyenne des points de ses membres, avec le détail par membre.
// slots : [{ membre: 'Traiteur · Nom', criteres }] calculés par scoreProvider avec le budget alloué à la prestation.
export function scoreSet(slots) {
  return Object.fromEntries(Object.keys(slots[0].criteres).map((key) => [key, {
    points: round1(slots.reduce((sum, slot) => sum + slot.criteres[key].points, 0) / slots.length),
    max: slots[0].criteres[key].max,
    explication: slots.length > 1 ? `Moyenne des ${slots.length} prestataires de l’ensemble.` : 'Un seul prestataire dans l’ensemble.',
    details: slots.map((slot) => ({ membre: slot.membre, points: slot.criteres[key].points, explication: slot.criteres[key].explication })),
  }]));
}

// event : { dateDebut, dateFin, lieux: string[], budget } ; provider : { prix, zones, disponibilites, nombreAvis, noteMoyenne }.
export function scoreProvider(event, provider, weights = STANDARD_WEIGHTS) {
  const criteres = {
    budget: scoreBudget(provider.prix, event.budget, weights.budget),
    zone: scoreZone(event.lieux, provider.zones, weights.zone),
    disponibilite: scoreAvailability(event.dateDebut, event.dateFin, provider.disponibilites, weights.disponibilite),
    avis: scoreReviews(provider.nombreAvis, provider.noteMoyenne, weights.avis),
  };
  return { score: Math.round(Object.values(criteres).reduce((sum, item) => sum + item.points, 0)), criteres };
}
