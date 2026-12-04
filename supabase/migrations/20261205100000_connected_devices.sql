-- Appareils connectés (Paramètres) : nom lisible de l'appareil et session qui l'utilise,
-- pour pouvoir le déconnecter à distance.
ALTER TABLE public.cle_appareil
  ADD COLUMN IF NOT EXISTS nom TEXT,
  ADD COLUMN IF NOT EXISTS session_token TEXT;
