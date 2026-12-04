-- Formule d'abonnement du client (identifiants de src/config/subscription-plans.js).
-- Aucun paiement n'est encore branché : la valeur se change à la main tant que la facturation n'existe pas.
ALTER TABLE public.client
  ADD COLUMN IF NOT EXISTS formule_abonnement TEXT NOT NULL DEFAULT 'decouverte'
  CHECK (formule_abonnement IN ('decouverte', 'essentiel', 'serenite'));
