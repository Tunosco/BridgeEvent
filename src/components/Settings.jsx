import { useEffect, useState } from 'react';
import {
  changeAccountEmail,
  changeAccountPassword,
  deleteCurrentUser,
  disconnectDevice,
  getAccountSettings,
  getConnectedDevices,
  getMyDataExport,
  saveAccountSettings,
  signOutOtherSessions,
  updateNewsletterSubscription,
  verifyAccountPassword,
} from '../lib/api';
import { formatDate } from '../lib/dateFormat';
import { createTransferCode, ensureE2eKeys, redeemTransferCode } from '../lib/e2e';

const sections = [
  { id: 'security', label: 'Connexion et sécurité' },
  { id: 'devices', label: 'Appareils connectés' },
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

// Doit rester aligné sur DELETION_REASONS dans server/index.js.
const DELETION_REASONS = [
  { value: 'evenement_termine', label: 'Mon événement est passé', role: 'client' },
  { value: 'pas_trouve', label: 'Je n’ai pas trouvé le prestataire qu’il me fallait', role: 'client' },
  { value: 'pas_assez_demandes', label: 'Je reçois trop peu de demandes', role: 'prestataire' },
  { value: 'trop_cher', label: 'C’est trop cher', role: 'prestataire' },
  { value: 'site_difficile', label: 'Le site est difficile à utiliser' },
  { value: 'autre_plateforme', label: 'J’utilise une autre plateforme' },
  { value: 'trop_emails', label: 'Je reçois trop d’e-mails' },
  { value: 'donnees', label: 'Je préfère ne pas laisser mes données en ligne' },
  { value: 'autre', label: 'Autre raison' },
];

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
  const [activeSection, setActiveSection] = useState('security');
  const [profile, setProfile] = useState({ prenom: '', nom: '', ville: '' });
  const [provider, setProvider] = useState({ zones: '', categoriePrincipaleId: '' });
  const [preferences, setPreferences] = useState(initialPreferences);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({});
  const [emailForm, setEmailForm] = useState({ email: '', currentPassword: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [otherSessionsPassword, setOtherSessionsPassword] = useState('');
  const [otherSessionsOpen, setOtherSessionsOpen] = useState(false);
  const [otherSessionsBusy, setOtherSessionsBusy] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteStep, setDeleteStep] = useState('password');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteComment, setDeleteComment] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [devices, setDevices] = useState(null);
  const [canReadHistory, setCanReadHistory] = useState(false);
  const [transferCode, setTransferCode] = useState('');
  const [transferInput, setTransferInput] = useState('');
  const isProvider = user?.typeUtilisateur === 'prestataire';

  const loadDevices = async () => {
    try {
      const [state, list] = await Promise.all([ensureE2eKeys(user.id), getConnectedDevices()]);
      setCanReadHistory(state.canReadHistory);
      setDevices(list);
    } catch (error) {
      setDevices([]);
      setFeedback({ devices: { error: true, message: error.message } });
    }
  };

  useEffect(() => {
    if (activeSection === 'devices' && user?.id) loadDevices();
  }, [activeSection, user?.id]);

  const handleDisconnectDevice = async (device) => {
    if (!window.confirm(`Déconnecter « ${device.nom || 'Appareil sans nom'} » ? Il ne recevra plus vos nouveaux messages.`)) return;
    setFeedback({});
    try {
      await disconnectDevice(device.id);
      setDevices((current) => current.filter((item) => item.id !== device.id));
      setFeedback({ devices: { message: 'Appareil déconnecté.' } });
    } catch (error) {
      setFeedback({ devices: { error: true, message: error.message } });
    }
  };

  const handleShareHistory = async () => {
    setFeedback({});
    try {
      setTransferCode(await createTransferCode(user.id));
    } catch (error) {
      setFeedback({ share: { error: true, message: error.message } });
    }
  };

  const handleRecoverHistory = async (event) => {
    event.preventDefault();
    setFeedback({});
    try {
      await redeemTransferCode(user.id, transferInput);
      setTransferInput('');
      setCanReadHistory(true);
      // Le formulaire disparaît une fois l'historique récupéré : le message s'affiche dans le bloc « Partager ».
      setFeedback({ share: { message: 'Historique récupéré : vos anciens messages sont lisibles dans la messagerie.' } });
    } catch (error) {
      setFeedback({ recover: { error: true, message: error.message } });
    }
  };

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
        setProvider({
          zones: result.provider?.zonesIntervention || '',
          categoriePrincipaleId: result.provider?.categoriePrincipaleId ? String(result.provider.categoriePrincipaleId) : '',
        });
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
      setEmailForm({ email: '', currentPassword: '' });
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
    setOtherSessionsBusy(true);
    try {
      await signOutOtherSessions(otherSessionsPassword);
      setOtherSessionsPassword('');
      setOtherSessionsOpen(false);
      setFeedback({ sessions: { message: 'Les autres sessions ont été fermées.' } });
      loadDevices();
    } catch (error) {
      setFeedback({ sessions: { error: true, message: error.message } });
    } finally {
      setOtherSessionsBusy(false);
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

  const handleDeletePasswordSubmit = async (event) => {
    event.preventDefault();
    setFeedback({});
    try {
      setDeleteBusy(true);
      await verifyAccountPassword(deletePassword);
      setDeleteStep('confirm');
    } catch (error) {
      setFeedback({ deletion: { error: true, message: error.message } });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDelete = async (event) => {
    event.preventDefault();
    setFeedback({});
    try {
      setDeleteBusy(true);
      await deleteCurrentUser(deletePassword, deleteReason ? { reason: deleteReason, comment: deleteComment } : {});
      setDeletePassword('');
      setDeleteOpen(false);
      localStorage.removeItem('bridgeevent_token');
      localStorage.removeItem('eventbridge_token');
      onDeleted?.();
    } catch (error) {
      setFeedback({ deletion: { error: true, message: error.message } });
    } finally {
      setDeleteBusy(false);
    }
  };

  const updatePreference = (key) => (event) => {
    setPreferences((current) => ({ ...current, [key]: event.target.checked }));
    setFeedback({});
  };

  if (loading) return <main className="settings-page" aria-busy="true"><h1>Paramètres</h1><p>Chargement…</p></main>;

  return (
    <main className="settings-page">
      <div className="settings-layout">
        <div className="settings-navigation">
          <h1 className="settings-title">Paramètres</h1>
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
        </div>
        <section className="settings-content" aria-live="polite">
          {activeSection === 'security' && (
            <div className="settings-section">
              <h2>Connexion et sécurité</h2>
              <form className="settings-form-block" autoComplete="off" onSubmit={handleEmailSubmit}>
                <h3>Adresse e-mail</h3>
                <p>La nouvelle adresse ne sera utilisée qu’après confirmation par e-mail.</p>
                <label>Adresse actuelle<input value={user?.email || ''} readOnly /></label>
                <label>Nouvelle adresse<input type="email" autoComplete="off" value={emailForm.email} onChange={(event) => setEmailForm((current) => ({ ...current, email: event.target.value }))} required /></label>
                <label>Mot de passe actuel<input type="password" autoComplete="off" value={emailForm.currentPassword} onChange={(event) => setEmailForm((current) => ({ ...current, currentPassword: event.target.value }))} required /></label>
                <Notice {...feedback.email} />
                <button className="settings-button" type="submit">Demander le changement</button>
              </form>
              <form className="settings-form-block" autoComplete="off" onSubmit={handlePasswordSubmit}>
                <h3>Mot de passe</h3>
                <label>Mot de passe actuel<input type="password" autoComplete="off" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))} required /></label>
                <label>Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={passwordForm.newPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))} required /></label>
                <label>Confirmer le nouveau mot de passe<input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, confirmPassword: event.target.value }))} required /></label>
                <Notice {...feedback.password} />
                <button className="settings-button" type="submit">Modifier le mot de passe</button>
              </form>
            </div>
          )}

          {activeSection === 'devices' && (
            <div className="settings-section">
              <h2>Appareils connectés</h2>
              <div className="settings-form-block">
                <h3>Vos appareils</h3>
                <p>Un appareil déconnecté ne reçoit plus vos nouveaux messages et doit se reconnecter avec votre mot de passe.</p>
                {devices === null ? <p>Chargement…</p> : devices.length === 0 ? <p>Aucun appareil enregistré.</p> : (
                  <ul className="settings-device-list">
                    {devices.map((device) => (
                      <li key={device.id}>
                        <div>
                          <strong>{device.nom || 'Appareil sans nom'}</strong>
                          <span>{device.current ? 'Cet appareil · ' : ''}Ajouté le {formatDate(device.dateCreation)}</span>
                        </div>
                        {!device.current && (
                          <button className="settings-button settings-button-secondary" type="button" onClick={() => handleDisconnectDevice(device)}>Déconnecter</button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <Notice {...feedback.devices} />
              </div>
              {canReadHistory ? (
                <div className="settings-form-block">
                  <h3>Partager l’historique des messages</h3>
                  <p>Générez un code ici, puis saisissez-le sur votre autre appareil, dans « Récupérer l’historique des messages ». Il est valable 15 minutes et ne sert qu’une fois.</p>
                  {transferCode && <p className="settings-transfer-code">{transferCode}</p>}
                  <Notice {...feedback.share} />
                  <button className="settings-button" type="button" onClick={handleShareHistory}>
                    {transferCode ? 'Générer un nouveau code' : 'Générer un code'}
                  </button>
                </div>
              ) : devices !== null && (
                <form className="settings-form-block" autoComplete="off" onSubmit={handleRecoverHistory}>
                  <h3>Récupérer l’historique des messages</h3>
                  <p>Vos anciens messages ne sont pas encore lisibles sur cet appareil. Sur un appareil où vous les lisez déjà, ouvrez Paramètres &gt; Appareils connectés, générez un code, puis saisissez-le ici.</p>
                  <label>Code de transfert
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck="false"
                      value={transferInput}
                      onChange={(event) => setTransferInput(event.target.value)}
                      placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                      required
                    />
                  </label>
                  <Notice {...feedback.recover} />
                  <button className="settings-button" type="submit">Récupérer l’historique</button>
                </form>
              )}
              <div className="settings-form-block">
                <h3>Tous les autres appareils</h3>
                <p>Ferme les autres sessions BridgeEvent et Supabase. Votre session actuelle reste ouverte.</p>
                <Notice {...feedback.sessions} />
                <button
                  className="settings-button settings-button-secondary settings-sign-out-button"
                  type="button"
                  onClick={() => {
                    setOtherSessionsPassword('');
                    setFeedback({});
                    setOtherSessionsOpen(true);
                  }}
                >
                  Se déconnecter de tous les autres appareils
                </button>
              </div>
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
                <button className="settings-danger-button" type="button" onClick={() => {
                  setDeletePassword('');
                  setDeleteStep('password');
                  setDeleteReason('');
                  setDeleteComment('');
                  setFeedback({});
                  setDeleteOpen(true);
                }}>
                  Continuer vers la suppression
                </button>
              </div>
            </div>
          )}

          {activeSection === 'notifications' && (
            <div className="settings-section">
              <h2>Notifications</h2>
              {isProvider ? (
                <div className="settings-setting">
                  <Switch checked={false} onChange={() => {}} disabled label="Nouvelle demande de devis" />
                </div>
              ) : (
                <>
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Réponse d’un prestataire" />
                  </div>
                  <div className="settings-setting">
                    <Switch checked={false} onChange={() => {}} disabled label="Rappel avant l’événement" />
                  </div>
                </>
              )}
              <div className="settings-setting">
                <Switch checked={preferences.newsletter_subscribed} onChange={handleNewsletterChange} disabled={newsletterBusy} label="Recevoir la newsletter BridgeEvent" />
                <Notice {...feedback.newsletter} />
              </div>
            </div>
          )}

          <Notice {...feedback.load} />
        </section>
      </div>

      {deleteOpen && (
        <div className="settings-dialog-backdrop">
          <form
            className="settings-dialog"
            onSubmit={deleteStep === 'password' ? handleDeletePasswordSubmit : handleDelete}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-heading"
          >
            <h2 id="delete-account-heading">{deleteStep === 'password' ? 'Confirmer votre identité' : 'Supprimer mon compte ?'}</h2>
            <p>
              {deleteStep === 'password'
                ? 'Saisissez votre mot de passe pour continuer.'
                : 'Êtes-vous sûr de vouloir supprimer votre compte ? Cette action est définitive.'}
            </p>
            {deleteStep === 'password' && (
              <>
                <label htmlFor="delete-account-password">Mot de passe actuel</label>
                <input
                  id="delete-account-password"
                  type="password"
                  autoComplete="off"
                  autoFocus
                  value={deletePassword}
                  onChange={(event) => setDeletePassword(event.target.value)}
                  required
                />
              </>
            )}
            {deleteStep === 'confirm' && (
              <>
                <fieldset className="settings-deletion-reasons">
                  <legend>Pourquoi partez-vous ? (facultatif)</legend>
                  {DELETION_REASONS
                    .filter((reason) => !reason.role || reason.role === (isProvider ? 'prestataire' : 'client'))
                    .map((reason) => (
                      <label key={reason.value}>
                        <input
                          type="radio"
                          name="delete-reason"
                          value={reason.value}
                          checked={deleteReason === reason.value}
                          onChange={() => setDeleteReason(reason.value)}
                        />
                        {reason.label}
                      </label>
                    ))}
                </fieldset>
                {deleteReason && (
                  <label htmlFor="delete-account-comment" className="settings-deletion-comment">
                    Un mot de plus ? N’indiquez pas de données personnelles.
                    <textarea
                      id="delete-account-comment"
                      rows={3}
                      maxLength={1000}
                      value={deleteComment}
                      onChange={(event) => setDeleteComment(event.target.value)}
                    />
                  </label>
                )}
              </>
            )}
            <Notice {...feedback.deletion} />
            <div className="settings-dialog-actions">
              <button
                className="settings-button settings-button-secondary"
                type="button"
                disabled={deleteBusy}
                onClick={() => {
                  setDeletePassword('');
                  setDeleteOpen(false);
                  setFeedback({});
                }}
              >
                Annuler
              </button>
              <button
                className={deleteStep === 'password' ? 'settings-button' : 'settings-danger-button'}
                type="submit"
                disabled={deleteBusy}
              >
                {deleteBusy
                  ? (deleteStep === 'password' ? 'Vérification…' : 'Suppression…')
                  : (deleteStep === 'password' ? 'Continuer' : 'Supprimer mon compte')}
              </button>
            </div>
          </form>
        </div>
      )}

      {otherSessionsOpen && (
        <div className="settings-dialog-backdrop">
          <form className="settings-dialog" autoComplete="off" onSubmit={handleOtherSessions} role="dialog" aria-modal="true" aria-labelledby="other-sessions-heading">
            <h2 id="other-sessions-heading">Déconnexion des autres appareils</h2>
            <p>Saisissez votre mot de passe pour fermer toutes les autres sessions.</p>
            <label htmlFor="other-sessions-password">Mot de passe actuel</label>
            <input
              id="other-sessions-password"
              type="password"
              autoComplete="off"
              autoFocus
              value={otherSessionsPassword}
              onChange={(event) => setOtherSessionsPassword(event.target.value)}
              required
            />
            <Notice {...feedback.sessions} />
            <div className="settings-dialog-actions">
              <button
                className="settings-button settings-button-secondary"
                type="button"
                disabled={otherSessionsBusy}
                onClick={() => {
                  setOtherSessionsPassword('');
                  setOtherSessionsOpen(false);
                  setFeedback({});
                }}
              >
                Annuler
              </button>
              <button className="settings-button" type="submit" disabled={otherSessionsBusy}>
                {otherSessionsBusy ? 'Déconnexion…' : 'Confirmer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
