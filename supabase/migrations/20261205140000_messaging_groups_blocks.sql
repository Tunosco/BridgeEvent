-- Messagerie : groupes (une conversation nommée = un groupe) et blocage entre utilisateurs.
-- Les signalements passent par support_ticket (catégorie « signalement »), déjà traité par l'équipe.
ALTER TABLE public.conversation ADD COLUMN IF NOT EXISTS nom TEXT;

CREATE TABLE IF NOT EXISTS public.blocage_utilisateur (
  bloqueur_id INTEGER NOT NULL REFERENCES public.utilisateur(id) ON DELETE CASCADE,
  bloque_id INTEGER NOT NULL REFERENCES public.utilisateur(id) ON DELETE CASCADE,
  date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (bloqueur_id, bloque_id),
  CHECK (bloqueur_id <> bloque_id)
);
CREATE INDEX IF NOT EXISTS blocage_utilisateur_bloque_idx ON public.blocage_utilisateur (bloque_id);
ALTER TABLE public.blocage_utilisateur ENABLE ROW LEVEL SECURITY;
