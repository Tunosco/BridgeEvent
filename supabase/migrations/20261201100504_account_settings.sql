ALTER TABLE public.utilisateur
  ADD COLUMN IF NOT EXISTS ville TEXT;

ALTER TABLE public.prestataire
  ADD COLUMN IF NOT EXISTS categorie_principale_id INTEGER
    REFERENCES public.categorie_prestation(id) ON DELETE SET NULL;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  newsletter_subscribed BOOLEAN NOT NULL DEFAULT FALSE,
  notify_provider_new_requests BOOLEAN NOT NULL DEFAULT FALSE,
  notify_client_provider_reply BOOLEAN NOT NULL DEFAULT FALSE,
  notify_client_event_reminders BOOLEAN NOT NULL DEFAULT FALSE,
  provider_contact_visible BOOLEAN NOT NULL DEFAULT FALSE,
  provider_published BOOLEAN NOT NULL DEFAULT FALSE,
  provider_indexable BOOLEAN NOT NULL DEFAULT FALSE,
  provider_paused BOOLEAN NOT NULL DEFAULT FALSE,
  provider_accepting_quotes BOOLEAN NOT NULL DEFAULT FALSE,
  satisfaction_contact BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_preferences FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_preferences TO authenticated;

CREATE POLICY "Users manage their own preferences"
  ON public.user_preferences
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION private.create_user_preferences()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS NULL THEN
    RAISE EXCEPTION 'Cannot initialize preferences without an auth user id.';
  END IF;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.create_user_preferences() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER create_preferences_for_new_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.create_user_preferences();

CREATE OR REPLACE FUNCTION private.update_user_preferences_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.update_user_preferences_timestamp() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER set_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW
  EXECUTE FUNCTION private.update_user_preferences_timestamp();

INSERT INTO public.user_preferences (user_id)
SELECT u.supabase_auth_id::UUID
FROM public.utilisateur AS u
WHERE u.supabase_auth_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.user_preferences AS prefs
SET provider_published = TRUE
FROM public.utilisateur AS u
JOIN public.prestataire AS p ON p.utilisateur_id = u.id
WHERE u.supabase_auth_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND prefs.user_id = u.supabase_auth_id::UUID;

-- TODO: the team must provide the approved retention and legal-notice text before launch.