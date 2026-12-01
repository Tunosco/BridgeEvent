import { useEffect, useState } from 'react';
import {
  changeAccountEmail,
  changeAccountPassword,
  deleteCurrentUser,
  getAccountSettings,
  getMyDataExport,
  saveAccountSettings,
  signOutOtherSessions,
  updateNewsletterSubscription,
} from '../lib/api';

const sections = [
  { id: 'account', label: 'Compte' },
  { id: 'security', label: 'Connexion et sécurité' },
  { id: 'visibility', label: 'Visibilité' },
  { id: 'privacy', label: 'Confidentialité des données' },
  { id: 'notifications', label: 'Notifications' },
];

const initialPreferences = {
  newsletter_subscribed: false,
  notify_provider_new_requests: false,
  notify_client_provider_reply: false,
  notify_client_event_reminders: false,
  provider_contact_visible: false,
  provider_published: false,
  provider_indexable: false,
  provider_paused: false,
  provider_accepting_quotes: false,
  satisfaction_contact: false,
};

function Switch({ checked, onChange, disabled = false, label }) {
  return (
    <label className={`settings-switch${disabled ? ' is-disabled' : ''}`}>
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} />
      <span className="settings-switch-track" aria-hidden="true" />
      <span className="settings-switch-label">{label}</span>
    </label>
  );
}

function Notice({ message, error = false }) {
  if (!message) return null;
  return <p className={error ? 'settings-feedback is-error' : 'settings-feedback'} role={error ? 'alert' : 'status'}>{message}</p>;
}

export default function Settings({ user, onDeleted, onUserUpdated, onManageCookies }) {
  const [activeSection, setActiveSection] = useState('account');
  const [profile, setProfile] = useState({ prenom: '', nom: '', ville: '' });
  const [provider, setProvider] = useState({ zones: '', categoriePrincipaleId: '' });
  const [preferences, setPreferences] = useState(initialPreferences);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({});
  const [emailForm, setEmailForm] = useState({ email: '', currentPassword: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [otherSessionsPassword, setOtherSessionsPassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const isProvider = user?.typeUtilisateur === 'prestataire';

  useEffect(() => {
    let active = true;
    getAccountSettings()
      .then((result) => {
        if (!active) return;
        setProfile({
          prenom: result.user.prenom || '',
          nom: result.user.nom || '',
          ville: result.user.ville || '',
        });
        setEmailForm((current) => ({ ...current, email: result.user.email || '' }));
        setProvider({
          zones: result.provider?.zonesIntervention || '',
          categoriePrincipaleId: result.provider?.categoriePrincipaleId ? String(result.provider.categoriePrincipaleId) : '',
        });
        setCategories(result.categories || []);
        setPreferences(Object.fromEntries(
          Object.keys(initialPreferences).map((key) => [key, Boolean(result.preferences?.[key])]),
        ));
      })
      .catch((error) => {
        if (active) setFeedback({ load: { error: true, message: error.message } });
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateForm = (setter) => (event) => {
    const { name, value } = event.target;
    setter((current) => ({ ...current, [name]: value }));
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFeedback({});
    try {
      const editablePreferences = isProvider
        ? {
            provider_published: preferences.provider_published,
            provider_paused: preferences.provider_paused,
          }
        : { satisfaction_contact: preferences.satisfaction_contact };
      const result = await saveAccountSettings({
        profile,
        preferences: editablePreferences,
        provider: isProvider
          ? {
              zones: provider.zones.split(',').map((zone) => zone.trim()).filter(Boolean),
              categoriePrincipaleId: provider.categoriePrincipaleId || null,
            }
          : {},
      });
      onUserUpdated?.(result.user);
      setFeedback({ account: { message: 'Modifications enregistrées.' } });
    } catch (error) {
      setFeedback({ account: { error: true, message: error.message } });
    } finally {
      setSaving(false);
    }
  };

  const handleNewsletterChange = async (event) => {
    const subscribed = event.target.checked;
    setNewsletterBusy(true);
    setFeedback({});
    try {
      await updateNewsletterSubscription(subscribed);
      setPreferences((current) => ({ ...current, newsletter_subscribed: subscribed }));
      setFeedback({ newsletter: { message: subscribed ? 'Inscription à la newsletter enregistrée.' : 'Désinscription enregistrée.' } });
    } catch (error) {
      setFeedback({ newsletter: { error: true, message: error.message } });
    } finally {
      setNewsletterBusy(false);
    }
  };

  const handleEmailSubmit = async (event) => {
    event.preventDefault();
    setFeedback({});
    try {
      const result = await changeAccountEmail(emailForm.email, emailForm.currentPassword);
      setEmailForm((current) => ({ ...current, currentPassword: '' }));
      if (result.confirmationRequired) {
        setFeedback({ email: { message: 'Un lien de confirmation a été envoyé. La nouvelle adresse sera utilisée après confirmation.' } });
      } else {
        onUserUpdated?.(result.user);
        setFeedback({ email: { message: 'Adresse e-mail modifiée.' } });
      }
    } catch (error) {
      setFeedback({ email: { error: true, message: error.message } });
    }
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setFeedback({ password: { error: true, message: 'Les nouveaux mots de passe ne correspondent pas.' } });
      return;
    }
    setFeedback({});
    try {
      await changeAccountPassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setFeedback({ password: { message: 'Mot de passe modifié.' } });
    } catch (error) {
      setFeedback({ password: { error: true, message: error.message } });
    }
  };

  const handleOtherSessions = async (event) => {
    event.preventDefault();
    setFeedback({});
    try {
      await signOutOtherSessions(otherSessionsPassword);
      setOtherSessionsPassword('');
      setFeedback({ sessions: { message: 'Les autres sessions ont été fermées.' } });
    } catch (error) {
      setFeedback({ sessions: { error: true, message: error.message } });
    }
  };

  const downloadData = async () => {
    setFeedback({});
    try {
      const data = await getMyDataExport();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bridgeevent-mes-donnees.json';
      link.click();
      URL.revokeObjectURL(url);
      setFeedback({ export: { message: 'Export téléchargé.' } });
    } catch (error) {
      setFeedback({ export: { error: true, message: error.message } });
    }
  };

  const handleDelete = async () => {
    setFeedback({});
    try {
      await deleteCurrentUser('SUPPRIMER');
      localStorage.removeItem('bridgeevent_token');
      localStorage.removeItem('eventbridge_token');
      onDeleted?.();
    } catch (error) {
      setFeedback({ deletion: { error: true, message: error.message } });
    }
  };

  const updatePreference = (key) => (event) => {
    setPreferences((current) => ({ ...current, [key]: event.target.checked }));
    setFeedback({});
  };

  if (loading) return <main className="settings-page" aria-busy="true"><h1>Paramètres</h1><p>Chargement…</p></main>;

  return (
    <main className="settings-page">
      <header className="settings-heading">
        <p className="settings-eyebrow">Mon compte</p>
        <h1>Paramètres</h1>
      </header>
      <div className="settings-layout">
        <nav className="settings-sidebar" aria-label="Sections des paramètres">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              className={activeSection === section.id ? 'is-active' : ''}
              aria-current={activeSection === section.id ? 'page' : undefined}
              onClick={() => { setActiveSection(section.id); setFeedback({}); }}
            >
              {section.label}
            </button>
          ))}
        </nav>
        <label className="settings-mobile-picker">
          <span>Choisir une section</span>
          <select value={activeSection} onChange={(event) => { setActiveSection(event.target.value); setFeedback({}); }}>
            {sections.map((section) => <option key={section.id} value={section.id}>{section.label}</option>)}
          </select>
        </label>

        <section className="settings-content" aria-live="polite">
          {activeSection === 'account' && (
            <form onSubmit={saveSettings}>
              <h2>Compte</h2>
              <p className="settings-intro">Modifiez les informations associées à votre profil.</p>
              <div className="settings-fields">
                <label>Prénom<input name="prenom" autoComplete="given-name" value={profile.prenom} onChange={updateForm(setProfile)} required maxLength={100} /></label>
                <label>Nom<input name="nom" autoComplete="family-name" value={profile.nom} onChange={updateForm(setProfile)} required maxLength={100} /></label>
                <label>Ville<input name="ville" autoComplete="address-level2" value={profile.ville} onChange={updateForm(setProfile)} maxLength={100} /></label>
                {isProvider && (
                  <>
                    <label>Zone d’intervention<input value={provider.zones} onChange={updateForm(setProvider)} name="zones" placeholder="Villes ou départements, séparés par des virgules" maxLength={600} /></label>
                    <label>Catégorie principale
                      <select name="categoriePrincipaleId" value={provider.categoriePrincipaleId} onChange={updateForm(setProvider)}>
                        <option value="">Aucune catégorie principale</option>
                        {categories.map((category) => <option key={category.id} value={category.id}>{category.libelle}</option>)}
                      </select>
                    </label>
                  </>
                )}
              </div>
              <Notice {...feedback.account} />
              <button className="settings-button" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
            </form>
          )}

          {activeSection === 'security' && (
            <div className="settings-section">
              <h2>Connexion et sécurité</h2>
              <p className="settings-intro">Les changements sensibles nécessitent votre mot de passe actuel.</p>
              <form className="settings-form-block" onSubmit={handleEmailSubmit}>
                <h3>Adresse e-mail</h3>
                <p>La nouvelle adresse ne sera utilisée qu’après confirmation par e-mail.</p>
                <label>Adresse actuelle<input value={user?.email || ''} readOnly /></label>
                <label>Nouvelle adresse<input type="email" name="email" autoComplete="email" value={emailForm.email} onChange={updateForm(setEmailForm)} required /></label>
                <label>Mot de passe actuel<input type="password" autoComplete="current-password" value={emailForm.currentPassword} onChange={(event) => setEmailForm((current) => ({ ...current, currentPassword: event.target.value }))} required /></label>
                <Notice {...feedback.email} />
                <button className="settings-button" type="submit">Demander le changement</button>
              </form>
              <form className="settings-form-block" onSubmit={handlePasswordSubmit}>
                <h3>Mot de passe</h3>
                <label>Mot de passe actuel<input type="password" autoComplete="current-password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))} required /></label>
                <label>Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={passwordForm.newPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))} required /></label>
                <label>Confirmer le nouveau mot de passe<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, confirmPassword: event.target.value }))} required /></label>
                <Notice {...feedback.password} />
                <button className="settings-button" type="submit">Modifier le mot de passe</button>
              </form>
              <form className="settings-form-block" onSubmit={handleOtherSessions}>
                <h3>Autres appareils</h3>
                <p>Ferme les autres sessions BridgeEvent et Supabase. Votre session actuelle reste ouverte.</p>
                <label>Mot de passe actuel<input type="password" autoComplete="current-password" value={otherSessionsPassword} onChange={(event) => setOtherSessionsPassword(event.target.value)} required /></label>
                <Notice {...feedback.sessions} />
                <button className="settings-button settings-button-secondary" type="submit">Se déconnecter de tous les autres appareils</button>
              </form>
            </div>
          )}

          {activeSection === 'visibility' && (
            <div className="settings-section">
              <h2>Visibilité</h2>
              {isProvider ? (
                <>
                  <div className="settings-setting">
                    <Switch checked={preferences.provider_published} onChange={updatePreference('provider_published')} label="Publier ma fiche" />
                    <p>Quand cette option est désactivée, votre fiche n’apparaît pas dans l’annuaire.</p>
                  </div>
                  <div className="settings-setting">
                    <Switch checked={preferences.provider_paused} onChange={updatePreference('provider_paused')} label="Mettre ma fiche en pause" />
                    <p>Masque votre fiche des résultats. Les demandes de devis ne sont pas gérées par le site actuel.</p>
                  </div>
                  {preferences.provider_paused && <p className="settings-pause-notice" role="status">Votre fiche est en pause et n’apparaît pas dans les résultats.</p>}
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Indexer ma fiche dans les moteurs de recherche" />
                    <p>Il n’existe pas encore de page publique dédiée à chaque prestataire; l’annuaire est actuellement en noindex.</p>
                  </div>
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Afficher mon e-mail et mon téléphone" />
                    <p>Ces coordonnées ne sont pas renvoyées dans l’annuaire. Le modèle actuel ne permet pas de vérifier une demande de devis envoyée.</p>
                  </div>
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Accepter de nouvelles demandes de devis" />
                    <p>Le site ne possède pas encore de données ou de flux de demandes de devis à contrôler.</p>
                  </div>
                </>
              ) : (
                <div className="settings-setting">
                  <h3>Nom transmis aux prestataires</h3>
                  <p>L’application ne suit pas l’état d’acceptation d’un devis. Elle ne peut donc pas appliquer la règle « Prénom N. » jusqu’à l’acceptation.</p>
                </div>
              )}
              <Notice {...feedback.account} />
              {isProvider && <button className="settings-button" type="button" onClick={saveSettings} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>}
            </div>
          )}

          {activeSection === 'privacy' && (
            <div className="settings-section">
              <h2>Confidentialité des données</h2>
              <div className="settings-setting">
                <h3>Cookies</h3>
                <p>Rouvrez la bannière pour modifier ou retirer votre consentement aux cookies non essentiels.</p>
                <button className="settings-text-button" type="button" onClick={onManageCookies}>Gérer mes cookies</button>
              </div>
              <div className="settings-setting">
                <h3>Copie de mes données</h3>
                <p>Télécharge un fichier JSON des données rattachées à votre compte.</p>
                <Notice {...feedback.export} />
                <button className="settings-button settings-button-secondary" type="button" onClick={downloadData}>Télécharger mes données</button>
              </div>
              <div className="settings-setting">
                <Switch checked={preferences.satisfaction_contact} onChange={updatePreference('satisfaction_contact')} label="Être contacté pour une enquête de satisfaction" />
                <p>Autorise BridgeEvent à vous solliciter pour un retour d’expérience.</p>
                <Notice {...feedback.account} />
                <button className="settings-button" type="button" onClick={saveSettings} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer ce choix'}</button>
              </div>
              <div className="settings-danger-zone">
                <h3>Supprimer mon compte</h3>
                <p>Cette action supprime le compte et les données associées. Aucune durée légale de conservation n’est affirmée ici.</p>
                <button className="settings-danger-button" type="button" onClick={() => { setDeleteConfirmation(''); setDeleteOpen(true); }}>Continuer vers la suppression</button>
              </div>
            </div>
          )}

          {activeSection === 'notifications' && (
            <div className="settings-section">
              <h2>Notifications</h2>
              <p className="settings-intro">Les e-mails nécessaires à la sécurité et à la confirmation du compte restent obligatoires.</p>
              <div className="settings-setting">
                <Switch checked={true} onChange={() => {}} disabled label="Sécurité et confirmation du compte" />
                <p>Les confirmations d’adresse et les alertes de sécurité ne peuvent pas être désactivées ici.</p>
              </div>
              {isProvider ? (
                <div className="settings-setting">
                  <Switch checked={false} onChange={() => {}} disabled label="Nouvelle demande de devis" />
                  <p>Non disponible : le modèle ne contient pas de demande de devis.</p>
                </div>
              ) : (
                <>
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Réponse d’un prestataire" />
                    <p>Les conversations existent, mais aucun envoi d’e-mail de notification n’est configuré.</p>
                  </div>
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Rappel avant l’événement" />
                    <p>Aucun service de rappel planifié n’est en place.</p>
                  </div>
                </>
              )}
              <div className="settings-setting">
                <Switch checked={preferences.newsletter_subscribed} onChange={handleNewsletterChange} disabled={newsletterBusy} label="Recevoir la newsletter BridgeEvent" />
                <p>Cette option concerne uniquement la newsletter, pas les e-mails de compte.</p>
                <Notice {...feedback.newsletter} />
              </div>
            </div>
          )}

          <Notice {...feedback.load} />
        </section>
      </div>

      {deleteOpen && (
        <div className="settings-dialog-backdrop">
          <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-account-heading">
            <h2 id="delete-account-heading">Supprimer mon compte</h2>
            <p>Cette action est définitive. Saisissez SUPPRIMER pour confirmer.</p>
            <label htmlFor="delete-account-confirmation">Confirmation</label>
            <input id="delete-account-confirmation" autoComplete="off" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} />
            <Notice {...feedback.deletion} />
            <div className="settings-dialog-actions">
              <button className="settings-button settings-button-secondary" type="button" onClick={() => setDeleteOpen(false)}>Annuler</button>
              <button className="settings-danger-button" type="button" disabled={deleteConfirmation !== 'SUPPRIMER'} onClick={handleDelete}>Supprimer mon compte</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
