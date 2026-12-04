-- Motifs de suppression de compte, collectés dans la fenêtre de suppression.
-- Anonymes : aucune colonne ne relie la réponse au compte supprimé.

CREATE TABLE IF NOT EXISTS public.account_deletion_feedback (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  motif TEXT NOT NULL CHECK (length(motif) BETWEEN 1 AND 60),
  commentaire TEXT CHECK (commentaire IS NULL OR length(commentaire) <= 1000),
  type_utilisateur TEXT,
  date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Seule l'API (rôle serveur) écrit et lit cette table.
ALTER TABLE public.account_deletion_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_feedback FROM anon, authenticated;
