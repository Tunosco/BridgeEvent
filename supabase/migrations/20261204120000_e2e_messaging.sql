-- Messagerie chiffrée de bout en bout.
-- Une clé publique par appareil ; une clé d'historique par compte, dont la partie privée
-- ne passe par le serveur que pendant un transfert vers un nouvel appareil (15 min),
-- chiffrée dans le navigateur par un code que le serveur ne reçoit jamais.

CREATE TABLE IF NOT EXISTS public.cle_appareil (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL REFERENCES public.utilisateur(id) ON DELETE CASCADE,
  cle_publique TEXT NOT NULL,
  date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cle_appareil_utilisateur_idx ON public.cle_appareil (utilisateur_id);

CREATE TABLE IF NOT EXISTS public.cle_historique (
  utilisateur_id INTEGER PRIMARY KEY REFERENCES public.utilisateur(id) ON DELETE CASCADE,
  cle_publique TEXT NOT NULL,
  transfert_chiffre TEXT,
  transfert_expire_le TIMESTAMPTZ,
  date_creation TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Seule l'API (rôle serveur) lit et écrit ces tables.
ALTER TABLE public.cle_appareil ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cle_historique ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cle_appareil FROM anon, authenticated;
REVOKE ALL ON public.cle_historique FROM anon, authenticated;

-- Un message chiffré (enveloppe JSON) dépasse l'ancienne limite de 4 000 caractères.
DO $$
DECLARE constraint_row record;
BEGIN
  FOR constraint_row IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.message'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%contenu%'
  LOOP
    EXECUTE format('ALTER TABLE public.message DROP CONSTRAINT %I', constraint_row.conname);
  END LOOP;
END $$;
ALTER TABLE public.message ADD CONSTRAINT message_contenu_check CHECK (length(contenu) BETWEEN 1 AND 100000);

-- L'ancienne clé publique unique (premier essai de chiffrement) n'est plus utilisée.
ALTER TABLE public.utilisateur DROP COLUMN IF EXISTS public_key;
