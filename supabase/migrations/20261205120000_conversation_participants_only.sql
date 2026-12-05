-- Les conversations passent par conversation_participant (n'importe quels deux comptes).
-- client_id/prestataire_id NOT NULL faisaient échouer toute création de conversation (erreur 500).
ALTER TABLE public.conversation ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE public.conversation ALTER COLUMN prestataire_id DROP NOT NULL;
