import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import Header from './components/Header';
import WorkspaceShell from './components/WorkspaceShell';
import HomePage from './components/HomePage';
import IntroOverlay from './components/IntroOverlay';
import ContactModal from './components/ContactModal';
const ContactPage = lazy(() => import('./components/ContactPage'));
const SupportAdmin = lazy(() => import('./components/SupportAdmin'));
const StoryPage = lazy(() => import('./components/StoryPage'));
const Profile = lazy(() => import('./components/Profile'));
const ProfileEdit = lazy(() => import('./components/ProfileEdit'));
const Settings = lazy(() => import('./components/Settings'));
const MyEvents = lazy(() => import('./components/MyEvents'));
const ProviderDirectory = lazy(() => import('./components/ProviderDirectory'));
const ProviderSpace = lazy(() => import('./components/ProviderSpace'));
const Messaging = lazy(() => import('./components/Messaging'));
const SubscriptionPlans = lazy(() => import('./components/SubscriptionPlans'));
import { completeEmailChange, completeEmailConfirmation, completeGoogleAuth, getCurrentUser, getMyEvents } from './lib/api';
import { ensureE2eKeys } from './lib/e2e';
import ClientEmptyState from './components/ClientEmptyState';
import { LanguageProvider, translate } from './lib/i18n';
import CookieConsent, { STORAGE_KEY as COOKIE_PREFERENCES_KEY } from './components/CookieConsent';
import NewsletterPrompt from './components/NewsletterPrompt';

const WORKSPACE_PAGES = new Set(['provider', 'events', 'messages', 'profile', 'settings']);
import './styles/global.css';
import './styles/auth-confirmation.css';
import './styles/responsive-menu.css';
import './styles/nav-link.css';
import './styles/provider-space.css';
import './styles/provider-reviews.css';
import './styles/provider-profile-editor.css';
import './styles/provider-space-controls.css';
import './styles/provider-portal.css';
import './styles/my-events.css';
import './styles/provider-directory.css';
import './styles/prototype-theme.css';
import './styles/prototype-polish.css';
import './styles/visuel-reference.css';
import './styles/visuel-final.css';
import './styles/cookie-consent.css';
import './styles/newsletter-prompt.css';
import './styles/support.css';
import './styles/settings.css';

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [contactType, setContactType] = useState(null);
  const [user, setUser] = useState(null);
  const [page, setPage] = useState(() => window.location.pathname === '/parametres' ? 'settings' : 'home');
  const [cookieManagerRequest, setCookieManagerRequest] = useState(0);
  const [openCreateEventOnEvents, setOpenCreateEventOnEvents] = useState(false);
  const [createEventRequestId, setCreateEventRequestId] = useState(0);
  const [eventDraftDate, setEventDraftDate] = useState('');
  const language = 'fr';
  const [providerSearchFilters, setProviderSearchFilters] = useState({ query: '', category: '', city: '', maxBudget: '', date: '' });
  const [providerSection, setProviderSection] = useState('home');
  const [clientSection, setClientSection] = useState('overview');
  const [clientEventCount, setClientEventCount] = useState(null);
  const [profileEditDirty, setProfileEditDirty] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const [providerDirectoryFavoritesOnly, setProviderDirectoryFavoritesOnly] = useState(false);
  const [providerSearchQuery, setProviderSearchQuery] = useState('');
  const [authNotice, setAuthNotice] = useState(null);
  const [analyticsConsent, setAnalyticsConsent] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(COOKIE_PREFERENCES_KEY));
      return stored?.version === 1 && stored.preferences?.analytics === true;
    } catch {
      return false;
    }
  });
  const [cookieChoiceMade, setCookieChoiceMade] = useState(() => {
    try {
      return Boolean(localStorage.getItem(COOKIE_PREFERENCES_KEY));
    } catch {
      return false;
    }
  });
  const confirmationHandled = useRef(false);
  const authRequestVersion = useRef(0);
  // sessionStorage : survit à la redirection de la connexion Google.
  const PENDING_EVENT_CREATE_KEY = 'bridgeevent_pending_event_create';
  useEffect(() => {
    const expectedPath = page === 'settings' ? '/parametres' : '/';
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState(window.history.state, '', expectedPath);
    }
  }, [page]);

  useEffect(() => {
    document.body.classList.toggle('homeheader', page === 'home');
    document.body.classList.toggle('ux-workspace', WORKSPACE_PAGES.has(page));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return () => {
      document.body.classList.remove('homeheader');
      document.body.classList.remove('ux-workspace');
    };
  }, [page]);
  const handleProjectClick = (type) => {
    if (type === 'prestataire') {
      setProviderSection('home');
      setPage('provider');
    } else {
      setContactType(type);
    }
  };
  const handleProviderSpaceClick = () => {
    if (user?.typeUtilisateur === 'prestataire') {
      setProviderSection('home');
      setPage('provider');
      return;
    }
    // Un compte créé depuis « Espace prestataire » est toujours un compte prestataire.
    setContactType('prestataire-inscription');
  };
  const handleCreateEventClick = (date = '') => {
    setEventDraftDate(date);
    setCreateEventRequestId((requestId) => requestId + 1);
    if (!user) {
      sessionStorage.setItem(PENDING_EVENT_CREATE_KEY, '1');
      setContactType('connexion');
      return;
    }
    setOpenCreateEventOnEvents(true);
  };
  const acknowledgeInitialEventCreate = useCallback(() => {
    setOpenCreateEventOnEvents(false);
    setEventDraftDate('');
  }, []);

  useEffect(() => {
    if (!user || user.typeUtilisateur === 'prestataire') {
      setClientEventCount(null);
      return undefined;
    }
    let active = true;
    getMyEvents()
      .then((events) => { if (active) setClientEventCount(Array.isArray(events) ? events.length : 0); })
      .catch(() => { if (active) setClientEventCount(0); });
    return () => { active = false; };
  }, [user]);
  const handleProviderSearch = (search) => {
    const filters = typeof search === 'string'
      ? { query: search, category: '', city: '', maxBudget: '', date: '' }
      : { query: '', category: '', city: '', maxBudget: '', date: '', ...search };
    setProviderSearchQuery(filters.query || '');
    setProviderSearchFilters(filters);
    setProviderDirectoryFavoritesOnly(false);
    setPage('providers');
  };
  const navigateToAccountHome = (accountUser = user) => {
    setOpenCreateEventOnEvents(false);
    if (accountUser?.typeUtilisateur === 'prestataire') {
      setProviderSection('home');
      setPage('provider');
    } else {
      setClientSection('overview');
      setPage('events');
    }
  };
  const navigateAfterAuthentication = (accountUser) => {
    if (sessionStorage.getItem(PENDING_EVENT_CREATE_KEY)) {
      sessionStorage.removeItem(PENDING_EVENT_CREATE_KEY);
      setContactType(null);
      if (accountUser?.typeUtilisateur !== 'prestataire') {
        setClientSection('overview');
        setPage('events');
        setOpenCreateEventOnEvents(true);
        return;
      }
    }
    navigateToAccountHome(accountUser);
  };
  const handleAuthenticated = (authenticatedUser) => {
    authRequestVersion.current += 1;
    setUser(authenticatedUser);
    navigateAfterAuthentication(authenticatedUser);
    setContactType(null);
  };
  const handleLoggedOut = () => {
    authRequestVersion.current += 1;
    sessionStorage.removeItem(PENDING_EVENT_CREATE_KEY);
    setOpenCreateEventOnEvents(false);
    setUser(null);
    setPage('home');
  };
  const navigateOrWarn = (navigation) => {
    if (profileEditDirty && page === 'profile-edit') {
      setPendingNavigation(() => navigation);
      return;
    }
    navigation();
  };
  const handleAccountSection = (section) => {
    navigateOrWarn(() => {
      if (user?.typeUtilisateur === 'prestataire') {
        setProviderSection(section);
        setPage('provider');
        return;
      }
      const clientPages = {
        home: 'events',
        overview: 'events',
        events: 'events',
        budget: 'events',
        calendar: 'events',
        quotes: 'events',
        reservations: 'events',
        favorites: 'providers',
        providers: 'providers',
        messages: 'messages',
        profile: 'profile',
        'profile-edit': 'profile-edit',
        settings: 'settings',
      };
      setClientSection(section === 'home' ? 'overview' : section);
      setProviderDirectoryFavoritesOnly(section === 'favorites');
      setPage(clientPages[section] || 'events');
    });
  };

  useEffect(() => {
    const requestVersion = authRequestVersion.current;
    getCurrentUser().then((currentUser) => {
      if (authRequestVersion.current !== requestVersion) return;
      setUser(currentUser);
      if (currentUser && window.location.pathname !== '/parametres') navigateToAccountHome(currentUser);
      if (!currentUser && window.location.pathname === '/parametres') setPage('home');
    });
  }, []);

  // Crée les clés de messagerie de l'appareil dès la connexion, pour pouvoir recevoir des messages chiffrés.
  useEffect(() => {
    if (user?.id) ensureE2eKeys(user.id).catch((error) => console.warn('[e2e]', error.message));
  }, [user?.id]);

  useEffect(() => {
    ['token', 'theme', 'text_size', 'bank_details', 'notifications'].forEach((suffix) => {
      const currentKey = `bridgeevent_${suffix}`;
      const legacyKey = `eventbridge_${suffix}`;
      if (localStorage.getItem(currentKey) === null) {
        const legacyValue = localStorage.getItem(legacyKey);
        if (legacyValue !== null) localStorage.setItem(currentKey, legacyValue);
      }
    });
  }, []);

  useEffect(() => {
    const confirmationParams = new URLSearchParams(window.location.hash.slice(1));
    const queryParams = new URLSearchParams(window.location.search);
    const googleAuth = queryParams.get('google_auth');
    const googleError = queryParams.get('google_auth_error');
    if (googleAuth || googleError) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
      setShowIntro(false);
      if (googleError) {
        setAuthNotice({ message: googleError, type: 'error' });
      } else {
        completeGoogleAuth()
          .then(({ token, user: googleUser }) => {
            authRequestVersion.current += 1;
            localStorage.setItem('bridgeevent_token', token);
            setUser(googleUser);
            navigateAfterAuthentication(googleUser);
            setAuthNotice({ message: 'Connexion Google réussie.', type: 'success' });
          })
          .catch((googleAuthError) => setAuthNotice({ message: googleAuthError.message, type: 'error' }));
      }
    }
    const accessToken = confirmationParams.get('access_token');
    const confirmationType = confirmationParams.get('type');
    const authError = confirmationParams.get('error') || queryParams.get('error');
    if (confirmationHandled.current || (!accessToken && !authError)) return;
    confirmationHandled.current = true;
    const search = queryParams.has('error') ? '' : window.location.search;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}`);
    setShowIntro(false);

    if (!accessToken || !['signup', 'email_change'].includes(confirmationType)) {
      setAuthNotice({ message: 'Le lien de confirmation est invalide ou a expiré. Demandez un nouveau lien.', type: 'error' });
      return;
    }

    if (confirmationType === 'email_change') {
      setAuthNotice({ message: 'Vérification de la nouvelle adresse…', type: 'pending' });
      completeEmailChange(accessToken)
        .then(({ token, user: updatedUser }) => {
          authRequestVersion.current += 1;
          localStorage.setItem('bridgeevent_token', token);
          setUser(updatedUser);
          setAuthNotice({ message: 'Votre nouvelle adresse e-mail est confirmée.', type: 'success' });
        })
        .catch((confirmationError) => setAuthNotice({ message: confirmationError.message, type: 'error' }));
      return;
    }

    setAuthNotice({ message: 'Adresse confirmée, connexion en cours…', type: 'pending' });
    completeEmailConfirmation(accessToken)
      .then(({ token, user: confirmedUser }) => {
        authRequestVersion.current += 1;
        localStorage.setItem('bridgeevent_token', token);
        setUser(confirmedUser);
        navigateAfterAuthentication(confirmedUser);
        setAuthNotice({ message: 'Votre adresse est confirmée. Vous êtes connecté à votre compte.', type: 'success' });
      })
      .catch((confirmationError) => {
        setAuthNotice({ message: confirmationError.message, type: 'error' });
      });
  }, []);

  useEffect(() => {
    const theme = localStorage.getItem('bridgeevent_theme') || localStorage.getItem('eventbridge_theme') || 'default';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.textSize = localStorage.getItem('bridgeevent_text_size') || 'normal';
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    const publicPage = page === 'home';
    const pageNames = {
      home: 'Accueil',
      history: 'Notre histoire',
      contact: 'Contact',
      provider: 'Espace prestataire',
      providers: 'Prestataires',
      events: 'Mes événements',
      messages: 'Messages',
      profile: 'Profil',
      'profile-edit': 'Modifier mon profil',
      settings: 'Paramètres',
      'support-admin': 'Assistance',
    };
    const metadata = publicPage
      ? {
          title: 'Accueil | BridgeEvent',
          description: "BridgeEvent vous aide à imaginer, organiser et réussir votre mariage, anniversaire ou événement professionnel avec les bons prestataires.",
          robots: 'index, follow, max-image-preview:large',
        }
      : {
          title: `${pageNames[page] || 'Page'} | BridgeEvent`,
          description: 'BridgeEvent, la plateforme pour imaginer et organiser des événements avec les bons prestataires.',
          robots: 'noindex, nofollow',
        };

    document.title = metadata.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', metadata.description);
    document.querySelector('meta[name="robots"]')?.setAttribute('content', metadata.robots);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', 'https://app.bridgeevent.fr/');
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', metadata.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', metadata.description);
  }, [page]);

  useEffect(() => {
    if (!showIntro) document.getElementById('app')?.focus();
  }, [showIntro]);

  return (
    <LanguageProvider language={language}>
    <>
      <div className="app-content" id="app" tabIndex={-1} inert={showIntro} aria-hidden={showIntro ? 'true' : undefined}>
      {authNotice && <div className={`auth-confirmation-notice is-${authNotice.type}`} role={authNotice.type === 'error' ? 'alert' : 'status'}>
        <span>{translate(authNotice.message, language)}</span>
        <button type="button" aria-label={translate('Fermer', language)} onClick={() => setAuthNotice(null)}>×</button>
      </div>}
      <Header language={language} activePage={page} onNavigate={(nextPage) => {
        navigateOrWarn(() => {
          if (nextPage === 'provider') handleProviderSpaceClick();
          else setPage(nextPage);
        });
      }} onProjectClick={handleProjectClick} onProviderSearch={(search) => navigateOrWarn(() => handleProviderSearch(search))} onLoggedOut={handleLoggedOut} onProfileClick={() => {
        if (user?.typeUtilisateur === 'prestataire') handleAccountSection('profile');
        else navigateOrWarn(() => setPage('profile'));
      }} onSettingsClick={() => navigateOrWarn(() => setPage('settings'))} onAccountSection={handleAccountSection} onMessagesClick={() => handleAccountSection('messages')} onCreateEvent={() => navigateOrWarn(() => handleCreateEventClick())} user={user} isAuthenticated={Boolean(user)} />
      <Suspense fallback={<main aria-busy="true">{translate('Chargement…', language)}</main>}>
        {page === 'history' ? (
          <StoryPage language={language} onFindProviders={() => handleProviderSearch('')} />
        ) : page === 'contact' ? (
          <ContactPage language={language} user={user} />
        ) : page === 'support-admin' && user?.isAdmin ? (
          <SupportAdmin user={user} />
        ) : page === 'provider' ? (
          <ProviderSpace user={user} section={providerSection} onNavigateSection={handleAccountSection} isAuthenticated={Boolean(user)} onAuth={(type) => setContactType(type)} onBack={() => navigateToAccountHome()} onFindProviders={() => handleProviderSearch('')} />
        ) : page === 'providers' ? (
          <ProviderDirectory searchQuery={providerSearchQuery} initialFilters={providerSearchFilters} favoritesOnly={providerDirectoryFavoritesOnly} isAuthenticated={Boolean(user)} onRequireAuth={() => setContactType('connexion')} onNavigateSection={handleAccountSection} onBack={() => navigateToAccountHome()} />
        ) : page === 'events' && user ? (
          <MyEvents
            onBack={() => navigateToAccountHome()}
            onFindProviders={() => handleProviderSearch('')}
            user={user}
            language={language}
            section={clientSection}
            onNavigateSection={handleAccountSection}
            openCreateInitially={openCreateEventOnEvents}
            initialDate={eventDraftDate}
            onCreateInitiallyHandled={acknowledgeInitialEventCreate}
          />
        ) : page === 'messages' && user ? (
          <main className="my-events-page">
            <WorkspaceShell role="client" active="messages" showEvents={clientEventCount !== null && clientEventCount > 1} onNavigate={handleAccountSection} onFindProviders={() => handleProviderSearch('')} onHome={() => navigateToAccountHome()} language={language}>
              <Messaging user={user} />
            </WorkspaceShell>
          </main>
        ) : page === 'subscriptions' ? (
          <main>
            <SubscriptionPlans showAudienceSwitch={!user} withEvents={Boolean(user) && user.typeUtilisateur !== 'prestataire'} initialAudience={user?.typeUtilisateur === 'prestataire' ? 'provider' : 'client'} onContact={() => setPage('contact')} />
          </main>
        ) : page === 'profile' && user ? (
          <Profile user={user} onBack={() => navigateToAccountHome()} onEdit={() => handleAccountSection('profile-edit')} />
        ) : page === 'profile-edit' && user ? (
          <ProfileEdit user={user} onUserUpdated={setUser} onDirtyChange={setProfileEditDirty} />
        ) : page === 'settings' && user ? (
          <Settings
            user={user}
            onUserUpdated={setUser}
            onDeleted={handleLoggedOut}
            onManageCookies={() => setCookieManagerRequest((request) => request + 1)}
          />
        ) : (
          <HomePage
            language={language}
            onCreateEvent={handleCreateEventClick}
            onProviderSearch={handleProviderSearch}
          />
        )}
        {openCreateEventOnEvents && user?.typeUtilisateur !== 'prestataire' && page !== 'events' && (
          <MyEvents
            key={createEventRequestId}
            modalOnly
            onBack={() => navigateToAccountHome()}
            onFindProviders={() => handleProviderSearch('')}
            user={user}
            language={language}
            section={clientSection}
            openCreateInitially
            onNavigateSection={handleAccountSection}
            initialDate={eventDraftDate}
            onCreateInitiallyHandled={() => {}}
            onEventFormClosed={acknowledgeInitialEventCreate}
          />
        )}
      </Suspense>
      <footer><div><a className="brand" href="#accueil" onClick={() => setPage('home')}>BRIDGE<small>EVENT</small></a><small>{translate('Le lien entre vos idées et les bonnes personnes.', language)}</small>        {pendingNavigation && (
          <div className="settings-delete-dialog-backdrop" role="presentation">
            <section className="settings-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="unsaved-profile-title">
              <h2 id="unsaved-profile-title">Etes-vous sûr ?</h2>
              <p>Cette action entrainera la perte des dernières modifications</p>
              <div className="settings-delete-dialog-actions">
                <button type="button" className="button button-primary" onClick={() => setPendingNavigation(null)}>Non</button>
                <button type="button" className="button" onClick={() => {
                  const navigation = pendingNavigation;
                  setPendingNavigation(null);
                  setProfileEditDirty(false);
                  navigation();
                }}>Oui</button>
              </div>
            </section>
          </div>
        )}
      </div><nav><button onClick={() => setPage('history')}>{translate('Notre histoire', language)}</button><button onClick={() => setPage('contact')}>{translate('Contact', language)}</button><button onClick={() => setPage('subscriptions')}>{translate('Abonnements', language)}</button><button onClick={handleProviderSpaceClick}>{translate('Espace prestataire', language)}</button><button onClick={() => setContactType('connexion')}>{translate('Connexion', language)}</button></nav><small>{translate('Vos événements, simplement', language)}</small><CookieConsent onAnalyticsChange={(allowed) => { setAnalyticsConsent(allowed); setCookieChoiceMade(true); }} openRequest={cookieManagerRequest} /></footer>
      {page === 'home' && <div className="home-bottom-stripe" aria-hidden="true" />}
      {contactType && <ContactModal type={contactType} user={user} onAuthenticated={handleAuthenticated} onLoggedOut={handleLoggedOut} onClose={() => {
        sessionStorage.removeItem(PENDING_EVENT_CREATE_KEY);
        setContactType(null);
      }} />}
      </div>
      {showIntro && <IntroOverlay onFinish={() => setShowIntro(false)} />}
      <NewsletterPrompt enabled={!showIntro && !user && cookieChoiceMade} />
      {analyticsConsent && <Analytics />}
    </>
    </LanguageProvider>
  );
}
