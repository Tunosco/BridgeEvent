// Formules d'abonnement : PROPOSITION à valider (prix et contenu). Tout se modifie ici.
// Prix clients en TTC (affichage obligatoire en TTC pour les consommateurs), prix prestataires en HT (clientèle professionnelle).
// `disponible: false` : avantage prévu mais pas encore en ligne, affiché « Bientôt disponible » pour ne rien promettre de faux.
// Aucune formule ne donne de meilleur classement dans la recherche : l'ordre n'est pas influencé par un paiement (art. L111-7 C. conso.).
export const SUBSCRIPTION_PLANS = {
  client: {
    taxLabel: 'TTC',
    plans: [
      {
        id: 'decouverte',
        name: 'Découverte',
        monthly: 0,
        annual: 0,
        perks: [
          { label: 'Recherche de prestataires et favoris', disponible: true },
          { label: 'Création et suivi de vos événements', disponible: true },
          { label: 'Demandes de devis et messagerie chiffrée', disponible: true },
          { label: 'Comparateur de prestataires avec score expliqué (budget, zone, disponibilités, avis)', disponible: true },
        ],
      },
      {
        id: 'essentiel',
        name: 'Essentiel',
        monthly: 4.99,
        annual: 49,
        perks: [
          { label: 'Tout le contenu de Découverte', disponible: true },
          { label: 'Plan de préparation et rétroplanning modifiables', disponible: false },
          { label: 'Tableau de bord du budget par catégorie', disponible: false },
          { label: 'Comparateur avec IA : score expliqué incluant l’accord de style', disponible: true },
          { label: 'Répartition du budget par prestation et ensembles de prestataires proposés par l’IA', disponible: true },
        ],
      },
      {
        id: 'serenite',
        name: 'Sérénité',
        monthly: 9.99,
        annual: 89,
        perks: [
          { label: 'Tout le contenu d’Essentiel', disponible: true },
          { label: 'Comparaison des devis reçus côte à côte', disponible: false },
          { label: 'Idées et style à partir de vos photos d’inspiration', disponible: false },
          { label: 'Résumé des longues conversations', disponible: false },
        ],
      },
    ],
  },
  provider: {
    taxLabel: 'HT',
    plans: [
      {
        id: 'vitrine',
        name: 'Vitrine',
        monthly: 0,
        annual: 0,
        perks: [
          { label: 'Fiche prestataire publique', disponible: true },
          { label: 'Réception des demandes et messagerie', disponible: true },
          { label: 'Calendrier et disponibilités', disponible: true },
          { label: 'Réponse aux avis clients', disponible: true },
        ],
      },
      {
        id: 'pro',
        name: 'Pro',
        monthly: 29,
        annual: 290,
        perks: [
          { label: 'Tout le contenu de Vitrine', disponible: true },
          { label: 'Aide à la rédaction de la fiche et score de complétude', disponible: false },
          { label: 'Tri des demandes par compatibilité', disponible: false },
          { label: 'Brouillons de devis et de réponses', disponible: false },
          { label: 'Statistiques : demandes, taux de réponse, conversion', disponible: false },
        ],
      },
      {
        id: 'premium',
        name: 'Premium',
        monthly: 59,
        annual: 590,
        perks: [
          { label: 'Tout le contenu de Pro', disponible: true },
          { label: 'Fourchette de prix du marché dans votre zone', disponible: false },
          { label: 'Contrôle des photos et textes alternatifs', disponible: false },
          { label: 'Brouillons de réponse aux avis', disponible: false },
        ],
      },
    ],
  },
};

// Équivalent mensuel d'un paiement annuel, arrondi au centime.
export function annualMonthlyEquivalent(plan) {
  return Math.round((plan.annual / 12) * 100) / 100;
}

// Mois commencés (blocs de 30 jours) entre aujourd'hui et la date de l'événement (dates ISO aaaa-mm-jj), 0 si la date est passée ou invalide.
export function monthsUntilEvent(eventDate, today = new Date().toISOString().slice(0, 10)) {
  const days = (Date.parse(eventDate) - Date.parse(today)) / 86400000;
  return days > 0 ? Math.ceil(days / 30) : 0;
}

// Paiement unique « jusqu'à mon événement » : chaque mois restant au tarif mensuel de l'annuel, arrondi au centime.
export function eventPassPrice(plan, months) {
  return Math.round((months * plan.annual / 12) * 100) / 100;
}

// Économie du paiement annuel par rapport à 12 mensualités, en % entier (0 si gratuit).
export function annualSavingPercent(plan) {
  if (!plan.monthly) return 0;
  return Math.round((1 - plan.annual / (plan.monthly * 12)) * 100);
}
