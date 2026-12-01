-- Socle IA : journal des appels au modèle de langage, qui sert aussi de limite de débit.
-- On ne stocke JAMAIS le contenu des messages envoyés ou reçus : seulement qui, quelle fonction, quand, et le résultat.

CREATE TABLE IF NOT EXISTS public.ai_usage (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL REFERENCES public.utilisateur(id) ON DELETE CASCADE,
  fonction TEXT NOT NULL CHECK (length(fonction) BETWEEN 1 AND 60),
  statut TEXT NOT NULL CHECK (statut IN ('ok', 'invalide', 'erreur')),
  date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ai_usage_user_date_idx
  ON public.ai_usage (utilisateur_id, date_creation DESC);

-- Convention du projet : les utilisateurs ne sont pas des comptes Supabase Auth, donc une politique
-- fondée sur auth.uid() ne protégerait rien. Seule l'API (rôle serveur) lit et écrit cette table ;
-- RLS activé sans politique = aucun accès pour les rôles anon et authenticated.
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM anon, authenticated;

-- Catégories utilisées par la vitrine des 8 catégories (CategoryShowcase) mais absentes de la base.
INSERT INTO public.categorie_prestation (libelle) VALUES
  ('Animateur'), ('Organisation'), ('Location de mobilier')
ON CONFLICT (libelle) DO NOTHING;
