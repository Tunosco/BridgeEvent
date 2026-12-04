import { useEffect, useState } from 'react';
import { createConversation, favoriteProvider, searchProviders, suggestProviderFilters, unfavoriteProvider } from '../lib/api';
import { sendEncryptedMessage } from '../lib/e2e';
import { formatDate } from '../lib/dateFormat';
import { useTranslation } from '../lib/i18n';
import DateInput from './DateInput';

// Même liste que PROVIDER_CATEGORIES dans server/ai/provider-search.js : les deux doivent rester alignées.
export const PROVIDER_CATEGORIES = ['Traiteur', 'Photographie', 'Décoration', 'Musique', 'Lieu de réception', 'Animateur', 'Organisation', 'Location de mobilier'];

export function providerInitials(provider) {
  return provider.raisonSociale
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export default function ProviderFinder({
  initialQuery = '',
  initialFilters = {},
  initialFavoritesOnly = false,
  isAuthenticated,
  onRequireAuth,
  selectionMode = false,
  featured = false,
  limit = 50,
  selectedIds = [],
  onSelectionChange,
  hideToolbar = false,
}) {
  const { locale, translateText } = useTranslation();
  const [filters, setFilters] = useState({ query: initialQuery, category: '', city: '', maxBudget: '', date: '', ...initialFilters });
  const [activeFilters, setActiveFilters] = useState({ query: initialQuery, category: '', city: '', maxBudget: '', date: '', ...initialFilters });
  const [favoritesOnly, setFavoritesOnly] = useState(initialFavoritesOnly);
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingFavoriteId, setPendingFavoriteId] = useState(null);
  const [expandedProviderId, setExpandedProviderId] = useState(null);
  const [quoteDate, setQuoteDate] = useState('');
  const [quoteMessage, setQuoteMessage] = useState('');
  const [quoteStatus, setQuoteStatus] = useState('');
  const [sendingQuote, setSendingQuote] = useState(false);
  const [aiRequest, setAiRequest] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiApplied, setAiApplied] = useState(false);

  useEffect(() => {
    const nextFilters = {
      query: initialQuery || '',
      category: initialFilters?.category || '',
      city: initialFilters?.city || '',
      maxBudget: initialFilters?.maxBudget || '',
      date: initialFilters?.date || '',
    };
    setFilters(nextFilters);
    setActiveFilters(nextFilters);
  }, [initialQuery, initialFilters?.category, initialFilters?.city, initialFilters?.maxBudget, initialFilters?.date]);

  useEffect(() => {
    setFavoritesOnly(initialFavoritesOnly);
  }, [initialFavoritesOnly]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    searchProviders(activeFilters.query, favoritesOnly, activeFilters)
      .then((result) => { if (active) setProviders(result); })
      .catch((searchError) => { if (active) setError(searchError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeFilters, favoritesOnly]);

  const submitSearch = (event) => {
    event.preventDefault();
    setActiveFilters({ ...filters, query: filters.query.trim(), city: filters.city.trim() });
  };

  // L'IA propose des filtres ; ils restent visibles et modifiables dans la barre de recherche classique.
  const submitAiSearch = async (event) => {
    event.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    setAiLoading(true);
    setAiError('');
    setAiApplied(false);
    try {
      const { filtres } = await suggestProviderFilters(aiRequest.trim());
      const nextFilters = {
        query: filtres.motCle,
        category: filtres.categorie,
        city: filtres.ville,
        maxBudget: filtres.budgetMax === null ? '' : String(filtres.budgetMax),
        date: filtres.date,
      };
      setFilters(nextFilters);
      setActiveFilters(nextFilters);
      setFavoritesOnly(false);
      setAiApplied(true);
    } catch (aiSearchError) {
      setAiError(aiSearchError.message);
    } finally {
      setAiLoading(false);
    }
  };

  const toggleDetails = (provider) => {
    const nextId = expandedProviderId === provider.id ? null : provider.id;
    setExpandedProviderId(nextId);
    setQuoteDate(activeFilters.date || '');
    setQuoteMessage('');
    setQuoteStatus('');
  };

  const submitQuote = async (event, provider) => {
    event.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    setSendingQuote(true);
    setError('');
    setQuoteStatus('');
    try {
      const conversation = await createConversation(provider.id);
      const message = [
        translateText('Demande de devis BridgeEvent'),
        `${translateText('Date souhaitée')} : ${quoteDate || translateText('à préciser')}${quoteDate ? ` (${formatDate(quoteDate, locale)})` : ''}`,
        `${translateText('Prestation')} : ${activeFilters.category || translateText('à préciser')}`,
        `${translateText('Ville')} : ${activeFilters.city || translateText('à préciser')}`,
        activeFilters.maxBudget ? `${translateText('Budget maximum')} : ${Number(activeFilters.maxBudget).toLocaleString(locale)} €` : '',
        quoteMessage.trim(),
      ].filter(Boolean).join('\n');
      await sendEncryptedMessage(conversation.id, message);
      setQuoteStatus('Votre demande a été envoyée dans la messagerie. La date choisie y figure.');
      setQuoteMessage('');
    } catch (quoteError) {
      setError(quoteError.message);
    } finally {
      setSendingQuote(false);
    }
  };

  const toggleFavorite = async (provider) => {
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    setPendingFavoriteId(provider.id);
    setError('');
    try {
      if (provider.estFavori) await unfavoriteProvider(provider.id);
      else await favoriteProvider(provider.id);
      setProviders((current) => current
        .map((item) => item.id === provider.id ? { ...item, estFavori: !item.estFavori } : item)
        .filter((item) => !favoritesOnly || item.estFavori));
    } catch (favoriteError) {
      setError(favoriteError.message);
    } finally {
      setPendingFavoriteId(null);
    }
  };

  const toggleSelection = (providerId) => {
    const nextIds = selectedIds.includes(providerId)
      ? selectedIds.filter((id) => id !== providerId)
      : [...selectedIds, providerId];
    onSelectionChange?.(nextIds);
  };

  return (
    <div className={`provider-finder${selectionMode ? ' is-selection-mode' : ''}${featured ? ' is-featured' : ''}`}>
      {!featured && !hideToolbar && <form className="provider-ai-search" onSubmit={submitAiSearch}>
        <label htmlFor="provider-ai-request">{translateText('Décrivez votre besoin, l’IA remplit les filtres')}</label>
        <div className="provider-ai-search-row">
          <input
            id="provider-ai-request"
            type="text"
            maxLength="500"
            value={aiRequest}
            onChange={(event) => setAiRequest(event.target.value)}
            placeholder={translateText('Ex. Un traiteur vegan à Nice pour le 12 juin, 1 500 € maximum')}
          />
          <button className="button button-primary" type="submit" disabled={aiLoading || aiRequest.trim().length < 5}>
            {translateText(aiLoading ? 'Analyse…' : 'Rechercher avec l’IA')}
          </button>
        </div>
        {aiError
          ? <p className="provider-ai-note is-error" role="alert">{translateText(aiError)}</p>
          : <p className="provider-ai-note" role="status">{translateText(aiApplied
            ? 'Filtres proposés par l’IA à partir de votre demande. Vérifiez-les ci-dessous.'
            : 'Votre demande est envoyée au fournisseur IA. N’y mettez ni nom, ni e-mail, ni numéro de téléphone.')}</p>}
      </form>}
      {!featured && !hideToolbar && <div className="provider-finder-toolbar searchbox">
        <form className="provider-finder-search-controls" onSubmit={submitSearch}>
          <label>{translateText('Nom ou mot-clé')}<input type="search" value={filters.query} onChange={(event) => setFilters({ ...filters, query: event.target.value })} placeholder={translateText('Ex. fleurs, sonorisation…')} /></label>
          <label>{translateText('Prestation')}<select value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}>
            <option value="">{translateText('Toutes les catégories')}</option>
            {PROVIDER_CATEGORIES.map((category) => (
              <option key={category} value={category}>{translateText(category)}</option>
            ))}
          </select></label>
          <label>{translateText('Ville')}<input type="search" autoComplete="address-level2" value={filters.city} onChange={(event) => setFilters({ ...filters, city: event.target.value })} placeholder={translateText('Paris, Lyon…')} /></label>
          <label>{translateText('Budget max. (€)')}<input type="number" min="0" step="50" value={filters.maxBudget} onChange={(event) => setFilters({ ...filters, maxBudget: event.target.value })} placeholder={translateText('Sans limite')} /></label>
          <label>{translateText('Date')}<DateInput aria-label={translateText('Date')} min={new Date().toISOString().slice(0, 10)} value={filters.date} onChange={(date) => setFilters({ ...filters, date })} /></label>
          <button className="button button-primary" type="submit">{translateText('Rechercher')}</button>
        </form>
        <div className="provider-finder-filters chips" aria-label={translateText('Filtrer les prestataires')}>
          <button type="button" className={!favoritesOnly ? 'is-active' : ''} aria-pressed={!favoritesOnly} onClick={() => setFavoritesOnly(false)}>{translateText('Tous')}</button>
          <button type="button" className={favoritesOnly ? 'is-active' : ''} aria-pressed={favoritesOnly} onClick={() => {
            if (!isAuthenticated) {
              onRequireAuth?.();
              return;
            }
            setFavoritesOnly(true);
          }}>{translateText('Mes favoris')}</button>
        </div>
      </div>}
      {error && <p className="provider-finder-error" role="alert">{translateText(error)}</p>}
      {loading ? <p className="provider-finder-status">{translateText('Recherche des prestataires…')}</p> : providers.length ? (
        <div className="provider-results grid eb-uniform-cards" aria-live="polite">
          {providers.slice(0, limit).map((provider) => {
            const isSelected = selectedIds.includes(provider.id);
            const categories = provider.categories ? provider.categories.split(',').map((category) => translateText(category.trim())) : [];
            return (
              <article className="card" key={provider.id}>
                <img className="provider-photo" src={provider.photoUrl || '/images/photo-profil-neutre.webp'} alt="" loading="lazy" />
                <div className="banner">
                  <span className="pill">{categories[0] || translateText('Prestataire')}</span>
                  <button
                    className={`provider-favorite-button${provider.estFavori ? ' is-favorite' : ''}`}
                    type="button"
                    aria-label={provider.estFavori ? `${translateText('Retirer des favoris')} : ${provider.raisonSociale}` : `${translateText('Ajouter aux favoris')} : ${provider.raisonSociale}`}
                    title={provider.estFavori ? translateText('Retirer des favoris') : translateText('Ajouter aux favoris')}
                    disabled={pendingFavoriteId === provider.id}
                    onClick={() => toggleFavorite(provider)}
                  >{provider.estFavori ? '♥' : '♡'}</button>
                </div>
                <div className="cardbody">
                  <span className="muted">
                    {[provider.adressePostale, categories.slice(1).join(' · ')].filter(Boolean).join(' · ')}
                  </span>
                  <h3>{provider.raisonSociale}</h3>
                  {provider.description && <p className="eb-card-description">{provider.description}</p>}
                  <p className="eb-card-price">
                    <strong>
                      {provider.prixMinimum !== null && provider.prixMinimum !== undefined
                        ? `${translateText('À partir de')} ${Number(provider.prixMinimum).toLocaleString(locale)} €`
                        : translateText('Tarif sur demande')}
                    </strong>
                  </p>
                  <div className="actions">
                    {selectionMode && (
                      <button className={`provider-select-button${isSelected ? ' is-selected' : ''}`} type="button" aria-pressed={isSelected} onClick={() => toggleSelection(provider.id)}>
                        {isSelected ? translateText('Retirer du projet') : translateText('Ajouter au projet')}
                      </button>
                    )}
                    <button className="provider-detail-button" type="button" aria-expanded={expandedProviderId === provider.id} aria-controls={`provider-details-${provider.id}`} onClick={() => toggleDetails(provider)}>
                      {expandedProviderId === provider.id ? translateText('Fermer') : translateText('Voir le profil')}
                    </button>
                  </div>
                  {expandedProviderId === provider.id && <div className="provider-result-details" id={`provider-details-${provider.id}`}>
                    <h4>{provider.raisonSociale}</h4>
                    {provider.description && <p>{provider.description}</p>}
                    {provider.siteWeb && <p>{translateText('Site internet :')} {provider.siteWeb}</p>}
                    {!selectionMode && <form className="provider-quote-form" onSubmit={(event) => submitQuote(event, provider)}>
                      <h5>{translateText('Demander un devis')}</h5>
                      <label>{translateText('Date de l’événement')}<DateInput aria-label={translateText('Date de l’événement')} min={new Date().toISOString().slice(0, 10)} value={quoteDate} onChange={setQuoteDate} /></label>
                      <label>{translateText('Votre demande')}<textarea rows="3" maxLength="3000" value={quoteMessage} onChange={(event) => setQuoteMessage(event.target.value)} placeholder={translateText('Décrivez votre événement et vos besoins.')} /></label>
                      <button className="button button-primary" type="submit" disabled={sendingQuote}>{sendingQuote ? translateText('Envoi…') : translateText('Envoyer la demande')}</button>
                    </form>}
                    {quoteStatus && <p className="provider-quote-status" role="status">{translateText(quoteStatus)}</p>}
                    <small>{translateText('La demande est transmise via la messagerie; il ne s’agit pas encore d’un devis structuré.')}</small>
                  </div>}
                </div>
              </article>
            );
          })}
        </div>
      ) : favoritesOnly ? (
        <div className="ux-onboarding provider-empty-state">
          <h2>{translateText('Mettez des prestataires en favoris pour les voir apparaitre ici !')}</h2>
        </div>
      ) : <p className="provider-finder-status">{translateText('Aucun prestataire ne correspond à votre recherche.')}</p>}
    </div>
  );
}