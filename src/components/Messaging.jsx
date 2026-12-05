import { useEffect, useState } from 'react';
import {
  createConversation,
  createGroupConversation,
  createSupportTicket,
  getConversationMessages,
  getConversations,
  leaveGroupConversation,
  searchUsers,
  setUserBlocked,
} from '../lib/api';
import { formatDateTime } from '../lib/dateFormat';
import { ensureE2eKeys, readMessages, sendEncryptedMessage } from '../lib/e2e';
import { PROVIDER_CATEGORIES } from './ProviderFinder';

const UNREADABLE = 'Message antérieur à cet appareil : récupérez l’historique dans Paramètres > Appareils connectés pour le lire.';
// Mêmes libellés que SUPPORT_CATEGORIES.signalement dans server/index.js (le serveur refuse tout autre motif).
const REPORT_REASONS = ['Comportement inapproprié', 'Suspicion d’arnaque', 'Faux profil ou fausses informations', 'Autre signalement'];
const TYPE_FILTERS = [['', 'Tous'], ['prestataire', 'Prestataires'], ['client', 'Clients']];

// Résultat de recherche : raisonSociale / prenom + nom ; participant d'une conversation : nom déjà composé.
const displayName = (person) => person.raisonSociale || (person.prenom ? `${person.prenom} ${person.nom}` : person.nom) || 'Utilisateur';
const categoriesOf = (person) => String(person.categories || '').split(',').filter(Boolean);

function PersonMark({ person }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const isProvider = person.typeUtilisateur === 'prestataire';
  const initials = displayName(person).split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return (
    <span className={`person-mark ${isProvider ? 'is-provider' : 'is-client'}`} title={isProvider ? 'Prestataire' : 'Client'}>
      {person.photoUrl && !photoFailed
        ? <img src={person.photoUrl} alt="" loading="lazy" onError={() => setPhotoFailed(true)} />
        : <span aria-hidden="true">{initials}</span>}
      <span className="sr-only">{isProvider ? 'Prestataire' : 'Client'}</span>
    </span>
  );
}

function PersonLabel({ person }) {
  const categories = categoriesOf(person);
  return (
    <span className="person-label">
      <strong>{displayName(person)}</strong>
      {categories.length > 0 && <small>{categories.join(' · ')}</small>}
    </span>
  );
}

export default function Messaging({ user }) {
  const [conversations, setConversations] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [groupMode, setGroupMode] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [e2e, setE2e] = useState(null);

  const loadConversations = async () => {
    const result = await getConversations();
    const previews = await readMessages(user.id, result.map((conversation) => conversation.dernierMessage));
    setConversations(result.map((conversation, index) => ({
      ...conversation,
      dernierMessage: conversation.dernierMessage == null ? null : previews[index] ?? 'Message chiffré',
    })));
    setActiveId((current) => current || result[0]?.id || null);
  };

  useEffect(() => {
    ensureE2eKeys(user.id)
      .then((state) => { setE2e(state); return loadConversations(); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [user.id]);

  const loadDecryptedMessages = async (conversationId) => {
    const result = await getConversationMessages(conversationId);
    const texts = await readMessages(user.id, result.map((message) => message.contenu));
    return result.map((message, index) => ({ ...message, contenu: texts[index] ?? UNREADABLE }));
  };

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let active = true;
    const loadMessages = async () => {
      try {
        const result = await loadDecryptedMessages(activeId);
        if (active) setMessages(result);
      } catch (err) {
        if (active) setError(err.message);
      }
    };

    loadMessages();
    const timer = window.setInterval(loadMessages, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeId]);

  // Recherche à chaque frappe ou effacement, avec un court délai pour ne pas envoyer une requête par caractère.
  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setSearchResults([]);
      return undefined;
    }
    let current = true;
    const timer = window.setTimeout(() => {
      searchUsers(query, typeFilter)
        .then((results) => { if (current) setSearchResults(results); })
        .catch((err) => { if (current) setError(err.message); });
    }, 250);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery, typeFilter]);

  const matchesFilters = (person) => (!typeFilter || person.typeUtilisateur === typeFilter)
    && (!selectedCategories.length || selectedCategories.some((category) => categoriesOf(person).includes(category)));

  const chooseType = (value) => {
    setTypeFilter(value);
    if (value !== 'prestataire') setSelectedCategories([]);
  };

  const startConversation = async (person) => {
    setError('');
    try {
      const conversation = await createConversation(person.id);
      await loadConversations();
      setActiveId(conversation.id);
      setSearchQuery('');
    } catch (startError) {
      setError(startError.message);
    }
  };

  const toggleGroupMember = (person) => setGroupMembers((current) => (current.some((member) => member.id === person.id)
    ? current.filter((member) => member.id !== person.id)
    : [...current, person]));

  const closeGroupForm = () => {
    setGroupMode(false);
    setGroupName('');
    setGroupMembers([]);
  };

  const createGroup = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const conversation = await createGroupConversation(groupName.trim(), groupMembers.map((member) => member.id));
      closeGroupForm();
      setSearchQuery('');
      await loadConversations();
      setActiveId(conversation.id);
    } catch (groupError) {
      setError(groupError.message);
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    if (!activeId || !draft.trim()) return;
    setError('');
    try {
      await sendEncryptedMessage(activeId, draft.trim());
      setDraft('');
      setMessages(await loadDecryptedMessages(activeId));
      await loadConversations();
    } catch (sendError) {
      setError(sendError.message);
    }
  };

  const activeConversation = conversations.find((conversation) => conversation.id === activeId);

  const toggleBlock = async (person) => {
    if (!person.estBloque && !window.confirm(`Bloquer ${displayName(person)} ? Vous ne pourrez plus échanger en privé et ses messages seront masqués dans les groupes.`)) return;
    setError('');
    try {
      await setUserBlocked(person.id, !person.estBloque);
      await loadConversations();
    } catch (blockError) {
      setError(blockError.message);
    }
  };

  const leaveGroup = async () => {
    if (!window.confirm(`Quitter le groupe « ${activeConversation.correspondant} » ? Vous ne verrez plus ses messages.`)) return;
    setError('');
    try {
      await leaveGroupConversation(activeId);
      setActiveId(null);
      await loadConversations();
    } catch (leaveError) {
      setError(leaveError.message);
    }
  };

  const sendReport = async (event) => {
    event.preventDefault();
    const person = activeConversation.participants.find((participant) => participant.id === Number(report.personId));
    if (!person) return;
    setError('');
    try {
      const result = await createSupportTicket({
        category: 'signalement',
        subcategory: report.reason,
        message: `Utilisateur signalé : ${displayName(person)} (compte n° ${person.id}), depuis la conversation n° ${activeId}.\n\n${report.details.trim() || 'Aucun détail fourni.'}`,
      });
      if (report.block && !person.estBloque) await setUserBlocked(person.id, true);
      setReport(null);
      setNotice(`Signalement transmis à l’équipe BridgeEvent (ticket ${result.ticket.ticketNumber}).`);
      await loadConversations();
    } catch (reportError) {
      setError(reportError.message);
    }
  };

  const filtering = Boolean(typeFilter || selectedCategories.length);
  const visibleConversations = filtering
    ? conversations.filter((conversation) => conversation.participants.some(matchesFilters))
    : conversations;
  const visibleResults = searchResults.filter(matchesFilters);
  const peer = activeConversation && !activeConversation.estGroupe ? activeConversation.participants[0] : null;
  const participantsById = new Map((activeConversation?.participants || []).map((participant) => [participant.id, participant]));

  return (
    <div className="messaging-page">
      <div className="ux-pagehead messaging-heading">
        <div>
          <h1>Messagerie</h1>
          <p className="ux-muted">Vos messages sont chiffrés de bout en bout : BridgeEvent ne peut pas les lire.</p>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-success" role="status">{notice}</p>}

      {e2e && !e2e.canReadHistory && (
        <p className="ux-panel messaging-recovery">
          Vos anciens messages ne sont pas encore lisibles sur cet appareil. Récupérez l’historique dans Paramètres &gt; Appareils connectés.
        </p>
      )}

      <section className="message-start-form ux-panel" aria-label="Rechercher un utilisateur">
        <div className="message-search-head">
          <label htmlFor="message-search">{groupMode ? 'Ajouter des participants au groupe' : 'Rechercher un utilisateur'}</label>
          {!groupMode && <button className="button filter-button" type="button" onClick={() => setGroupMode(true)}>Nouveau groupe</button>}
        </div>
        <input
          id="message-search"
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Nom, prénom ou entreprise (2 caractères minimum)"
          autoComplete="off"
        />

        <div className="message-filters">
          <div className="message-type-filter" role="radiogroup" aria-label="Type de compte">
            {TYPE_FILTERS.map(([value, label]) => (
              <button key={label} type="button" role="radio" aria-checked={typeFilter === value}
                className={typeFilter === value ? 'is-active' : ''} onClick={() => chooseType(value)}>
                {label}
              </button>
            ))}
          </div>
          <p className="message-legend" aria-hidden="true">
            <span className="person-mark is-provider" /> Prestataire
            <span className="person-mark is-client" /> Client
          </p>
        </div>
        {typeFilter === 'prestataire' && (
          <fieldset className="message-category-filter">
            <legend>Type de prestataire</legend>
            {PROVIDER_CATEGORIES.map((category) => (
              <label key={category}>
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(category)}
                  onChange={() => setSelectedCategories((current) => current.includes(category)
                    ? current.filter((item) => item !== category)
                    : [...current, category])}
                />
                {category}
              </label>
            ))}
          </fieldset>
        )}

        {searchQuery.trim().length >= 2 && (
          visibleResults.length ? (
            <ul className="search-results-list">
              {visibleResults.map((person) => {
                const inGroup = groupMembers.some((member) => member.id === person.id);
                return (
                  <li key={person.id} className="person-row">
                    <PersonMark person={person} />
                    <PersonLabel person={person} />
                    {groupMode ? (
                      <button className="button filter-button" type="button" aria-pressed={inGroup} onClick={() => toggleGroupMember(person)}>
                        {inGroup ? 'Retirer' : 'Ajouter'}
                      </button>
                    ) : (
                      <button className="button button-primary" type="button" onClick={() => startConversation(person)}>
                        Démarrer la conversation
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <p className="ux-muted">Aucun utilisateur ne correspond à cette recherche et à ces filtres.</p>
        )}

        {groupMode && (
          <form className="message-group-form" onSubmit={createGroup}>
            <label htmlFor="group-name">Nom du groupe</label>
            <input id="group-name" value={groupName} maxLength="80" required onChange={(e) => setGroupName(e.target.value)}
              placeholder="Mariage Claire et Hugo, 14 juin" />
            <ul className="message-group-members" aria-label="Participants sélectionnés">
              {groupMembers.length ? groupMembers.map((member) => (
                <li key={member.id}>
                  <PersonMark person={member} /> {displayName(member)}
                  <button type="button" onClick={() => toggleGroupMember(member)} aria-label={`Retirer ${displayName(member)}`}>Retirer</button>
                </li>
              )) : <li className="ux-muted">Recherchez puis ajoutez au moins deux personnes.</li>}
            </ul>
            <div className="message-group-actions">
              <button className="button filter-button" type="button" onClick={closeGroupForm}>Annuler</button>
              <button className="button button-primary" type="submit" disabled={!groupName.trim() || groupMembers.length < 2}>Créer le groupe</button>
            </div>
          </form>
        )}
      </section>

      <div className="messaging-layout ux-panel">
        <aside className="conversation-list" aria-label="Conversations">
          {loading ? <p>Chargement…</p> : visibleConversations.length ? visibleConversations.map((conversation) => (
            <button className={activeId === conversation.id ? 'is-active' : ''} type="button" key={conversation.id} onClick={() => setActiveId(conversation.id)}>
              {conversation.estGroupe
                ? <span className="person-mark is-group" title="Groupe"><span aria-hidden="true">{conversation.participants.length + 1}</span><span className="sr-only">Groupe</span></span>
                : conversation.participants[0] && <PersonMark person={conversation.participants[0]} />}
              <span className="conversation-summary">
                <strong>{conversation.correspondant}</strong>
                <span>{conversation.dernierMessage || 'Aucun message'}</span>
              </span>
            </button>
          )) : <p>{conversations.length ? 'Aucune conversation ne correspond à ces filtres.' : 'Aucune conversation pour le moment.'}</p>}
        </aside>
        <section className="conversation-panel" aria-label={activeConversation ? `Conversation avec ${activeConversation.correspondant}` : 'Conversation'}>
          {activeConversation ? <>
            <header className="conversation-head">
              <div>
                <h2>{activeConversation.correspondant}</h2>
                {activeConversation.estGroupe ? (
                  <p className="conversation-members">
                    {activeConversation.participants.map((participant) => (
                      <span key={participant.id}><PersonMark person={participant} /> {displayName(participant)}</span>
                    ))}
                  </p>
                ) : peer && categoriesOf(peer).length > 0 && <p className="ux-muted">{categoriesOf(peer).join(' · ')}</p>}
              </div>
              <div className="conversation-actions">
                {activeConversation.participants.length > 0 && (
                  <button className="button filter-button" type="button"
                    onClick={() => setReport({ personId: activeConversation.participants[0].id, reason: REPORT_REASONS[0], details: '', block: false })}>
                    Signaler
                  </button>
                )}
                {peer && <button className="button filter-button" type="button" onClick={() => toggleBlock(peer)}>{peer.estBloque ? 'Débloquer' : 'Bloquer'}</button>}
                {activeConversation.estGroupe && <button className="button filter-button" type="button" onClick={leaveGroup}>Quitter le groupe</button>}
              </div>
            </header>

            {report && (
              <form className="message-report-form" onSubmit={sendReport}>
                {activeConversation.estGroupe && (
                  <label>Personne à signaler
                    <select value={report.personId} onChange={(e) => setReport({ ...report, personId: e.target.value })}>
                      {activeConversation.participants.map((participant) => <option key={participant.id} value={participant.id}>{displayName(participant)}</option>)}
                    </select>
                  </label>
                )}
                <label>Motif
                  <select value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })}>
                    {REPORT_REASONS.map((reason) => <option key={reason}>{reason}</option>)}
                  </select>
                </label>
                <label>Que s’est-il passé ?
                  <textarea rows="3" maxLength="4000" value={report.details} onChange={(e) => setReport({ ...report, details: e.target.value })} />
                </label>
                <p className="ux-muted">Vos messages étant chiffrés, l’équipe ne peut pas les lire : décrivez les faits ou recopiez un extrait.</p>
                <label className="message-report-block">
                  <input type="checkbox" checked={report.block} onChange={(e) => setReport({ ...report, block: e.target.checked })} />
                  Bloquer aussi cette personne
                </label>
                <div className="message-group-actions">
                  <button className="button filter-button" type="button" onClick={() => setReport(null)}>Annuler</button>
                  <button className="button button-primary" type="submit">Envoyer le signalement</button>
                </div>
              </form>
            )}

            <div className="conversation-messages" aria-live="polite">
              {messages.map((message) => {
                const mine = Number(message.expediteurId) === Number(user.id);
                const sender = participantsById.get(Number(message.expediteurId));
                return (
                  <p className={mine ? 'is-mine' : ''} key={message.id}>
                    {activeConversation.estGroupe && !mine && sender && <b className="message-sender">{displayName(sender)}</b>}
                    <span>{sender?.estBloque ? 'Message masqué : vous avez bloqué cette personne.' : message.contenu}</span>
                    <time>{formatDateTime(message.dateCreation)}</time>
                  </p>
                );
              })}
            </div>
            {peer?.estBloque ? (
              <p className="conversation-blocked">Vous avez bloqué cette personne. Débloquez-la pour lui écrire à nouveau.</p>
            ) : (
              <form className="conversation-compose" onSubmit={sendMessage}>
                <textarea aria-label="Votre message" rows="2" maxLength="4000" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Écrire un message…" required />
                <button className="button button-primary" type="submit" disabled={!draft.trim()}>Envoyer</button>
              </form>
            )}
          </> : <p className="provider-dashboard-empty">{loading ? 'Chargement des conversations…' : 'Sélectionnez une conversation pour afficher les messages.'}</p>}
        </section>
      </div>
    </div>
  );
}
