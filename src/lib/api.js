// L'API est servie sur la même origine (/api) :
// - en production, par le serveur Express qui sert aussi le frontend compilé ;
// - en développement, par le proxy Vite vers http://localhost:3001.
// En production, l'API est servie par le même déploiement que l'application.
// Une URL externe reste possible pour les environnements qui en ont besoin,
// mais l'URL publique historique ne doit pas détourner app.bridgeevent.fr.
const configuredApiUrl = import.meta.env.VITE_API_URL;
const API_URL = configuredApiUrl && configuredApiUrl !== 'https://bridgeevent.fr/api'
  ? configuredApiUrl.replace(/\/+$/, '')
  : '/api';
const TOKEN_KEY = 'bridgeevent_token';
const LEGACY_TOKEN_KEY = 'eventbridge_token';

function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY);
}

async function request(path, options = {}) {
  const { headers: optionHeaders, ...requestOptions } = options;
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...requestOptions,
      headers: { 'Content-Type': 'application/json', ...(optionHeaders || {}) },
    });
  } catch (error) {
    throw new Error(
      `L'API BridgeEvent est injoignable (${API_URL}). Démarrez-la avec « npm run server ».`,
      { cause: error },
    );
  }
  const responseBody = await response.text();
  let data = {};
  try {
    data = responseBody ? JSON.parse(responseBody) : {};
  } catch {
    data = {};
  }
  if (!response.ok) {
    throw new Error(
      data.error
      || (responseBody.trim() ? `L’API a renvoyé une réponse invalide (HTTP ${response.status}).` : `L’API a renvoyé une erreur (HTTP ${response.status}).`),
    );
  }
  return data;
}

export function registerAccount(payload) {
  return request('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
}

export function loginAccount(payload) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify(payload) });
}

export function startGoogleAuth() {
  window.location.assign(`${API_URL}/auth/google/start`);
}

export function completeGoogleAuth() {
  return request('/auth/google/complete', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function completeEmailConfirmation(accessToken) {
  return request('/auth/confirm', {
    method: 'POST',
    body: JSON.stringify({ accessToken }),
  });
}

export function getCurrentUser() {
  const token = getStoredToken();
  if (!token) return Promise.resolve(null);
  return request('/me', { headers: { Authorization: `Bearer ${token}` } })
    .then((result) => result.user)
    .catch(() => {
      if (getStoredToken() === token) {
        localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(LEGACY_TOKEN_KEY);
      }
      return null;
    });
}

function authHeaders() {
  return { Authorization: `Bearer ${getStoredToken()}` };
}

export function updateCurrentUser(payload) {
  return request('/me', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function deleteCurrentUser(password, feedback = {}) {
  return request('/me', { method: 'DELETE', headers: authHeaders(), body: JSON.stringify({ password, confirmation: 'SUPPRIMER', ...feedback }) });
}

export function getAccountSettings() {
  return request('/me/settings', { headers: authHeaders() });
}

export function saveAccountSettings(payload) {
  return request('/me/settings', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function updateNewsletterSubscription(subscribed) {
  return request('/me/newsletter', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ subscribed }) });
}

export function subscribeToNewsletter(email) {
  return request('/newsletter/subscribe', { method: 'POST', body: JSON.stringify({ email }) });
}

export function changeAccountEmail(email, currentPassword) {
  return request('/me/auth/email', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ email, currentPassword }) });
}

export function changeAccountPassword(currentPassword, newPassword) {
  return request('/me/auth/password', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ currentPassword, newPassword }) });
}

export function verifyAccountPassword(currentPassword) {
  return request('/me/auth/verify-password', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ currentPassword }) });
}

export function signOutOtherSessions(currentPassword) {
  return request('/me/sessions/sign-out-others', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ currentPassword }) });
}

export function getMyDataExport() {
  return request('/me/export', { headers: authHeaders() });
}

export function completeEmailChange(accessToken) {
  return request('/auth/email-change/confirm', {
    method: 'POST',
    body: JSON.stringify({ accessToken }),
  });
}

export function getMyEvents() {
  return request('/me/events', { headers: authHeaders() });
}

export function getEventTypes() {
  return request('/reference/event-types');
}

export function createEvent(payload) {
  return request('/me/events', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function generateEventDraft(description) {
  return request('/me/ai/event-draft', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ description }),
  });
}

export function suggestProviderFilters(demande) {
  return request('/me/ai/provider-search', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ demande }),
  });
}

// mode 'standard' (tous les clients) ou 'ia' (formules payantes) ; evenement = valeurs du formulaire, enregistré ou non.
export function compareProviders({ evenement, categorie = '', budgetPrestation = '', mode = 'standard' }) {
  return request('/me/providers/compatibility', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ evenement, categorie, budgetPrestation, mode }),
  });
}

// Abonnés : répartition du budget et ensembles de prestataires proposés par l'IA.
export function planEventProviders({ evenement, categories }) {
  return request('/me/providers/event-plan', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ evenement, categories }),
  });
}

export function updateEvent(eventId, payload) {
  return request(`/me/events/${eventId}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function searchProviders(search, favoritesOnly = false, filters = {}) {
  const parameters = new URLSearchParams();
  const query = typeof search === 'string'
    ? search
    : (search && typeof search === 'object' ? search.query : '');
  if (query && String(query).trim()) parameters.set('q', String(query).trim());
  if (favoritesOnly) parameters.set('favoris', 'true');
  const category = filters?.category;
  const city = filters?.city;
  const maxBudget = filters?.maxBudget;
  const date = filters?.date;
  if (category) parameters.set('category', category);
  if (city) parameters.set('city', city);
  if (maxBudget) parameters.set('maxBudget', maxBudget);
  if (date) parameters.set('date', date);
  const token = getStoredToken();
  return request(`/providers?${parameters.toString()}`, { headers: token ? authHeaders() : {} });
}

export function favoriteProvider(providerId) {
  return request(`/me/favorite-providers/${providerId}`, { method: 'POST', headers: authHeaders() });
}

export function unfavoriteProvider(providerId) {
  return request(`/me/favorite-providers/${providerId}`, { method: 'DELETE', headers: authHeaders() });
}

export function updateEventProviders(eventId, prestatairesIds) {
  return request(`/me/events/${eventId}/providers`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ prestatairesIds }),
  });
}

export function getProviderProfile() {
  return request('/me/provider-profile', { headers: authHeaders() });
}

export function updateProviderProfile(payload) {
  return request('/me/provider-profile', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function getProviderDashboard(includePastEvents = false) {
  const query = includePastEvents ? '?includePastEvents=true' : '';
  return request(`/me/provider-dashboard${query}`, { headers: authHeaders() });
}

export function getProviderReviews() {
  return request('/me/provider-reviews', { headers: authHeaders() });
}

export function replyToProviderReview(reviewId, reponse) {
  return request(`/me/provider-reviews/${reviewId}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ reponse }),
  });
}

export function getAvailability() {
  return request('/me/availability', { headers: authHeaders() });
}

export function createAvailability(payload) {
  return request('/me/availability', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function updateAvailability(id, payload) {
  return request(`/me/availability/${id}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function resolveAvailabilityOverlap(payload) {
  return request('/me/availability/resolve-overlap', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
}

export function deleteAvailability(id) {
  return request(`/me/availability/${id}`, { method: 'DELETE', headers: authHeaders() });
}

export function getProviderTasks() {
  return request('/me/tasks', { headers: authHeaders() });
}

export function createProviderTask(payload) {
  return request('/me/tasks', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function updateProviderTask(id, payload) {
  return request(`/me/tasks/${id}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
}

export function deleteProviderTask(id) {
  return request(`/me/tasks/${id}`, { method: 'DELETE', headers: authHeaders() });
}

export function getConversations() {
  return request('/me/conversations', { headers: authHeaders() });
}

export function createConversation(targetUserId) {
  return request('/me/conversations', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ targetUserId }),
  });
}

export function createGroupConversation(nom, participantIds) {
  return request('/me/conversations', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ nom, participantIds }),
  });
}

export function leaveGroupConversation(conversationId) {
  return request(`/me/conversations/${conversationId}/participation`, { method: 'DELETE', headers: authHeaders() });
}

export function setUserBlocked(userId, blocked) {
  return request(`/me/blocks/${userId}`, { method: blocked ? 'PUT' : 'DELETE', headers: authHeaders() });
}

export function getConversationMessages(conversationId) {
  return request(`/me/conversations/${conversationId}/messages`, { headers: authHeaders() });
}

export function sendConversationMessage(conversationId, contenu) {
  return request(`/me/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ contenu }),
  });
}

export function getConversationKeys(conversationId) {
  return request(`/me/conversations/${conversationId}/keys`, { headers: authHeaders() });
}

export function getE2eState(deviceId) {
  return request(`/me/e2e${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ''}`, { headers: authHeaders() });
}

export function registerE2eDevice(publicKey, name) {
  return request('/me/e2e/devices', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ publicKey, name }) });
}

export function getConnectedDevices() {
  return request('/me/e2e/devices', { headers: authHeaders() });
}

export function disconnectDevice(deviceId) {
  return request(`/me/e2e/devices/${deviceId}`, { method: 'DELETE', headers: authHeaders() });
}

export function saveE2eHistoryKey(publicKey) {
  return request('/me/e2e/history-key', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ publicKey }) });
}

export function createE2eTransfer(encryptedPrivateKey) {
  return request('/me/e2e/transfer', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ encryptedPrivateKey }) });
}

export function getE2eTransfer() {
  return request('/me/e2e/transfer', { headers: authHeaders() });
}

export function deleteE2eTransfer() {
  return request('/me/e2e/transfer', { method: 'DELETE', headers: authHeaders() });
}

export function searchUsers(query, type = '') {
  return request(`/users/search?q=${encodeURIComponent(query)}&type=${encodeURIComponent(type)}`, { headers: authHeaders() });
}

export function getSupportOptions() {
  return request('/support/options');
}

export function createSupportTicket(payload) {
  const token = getStoredToken();
  return request('/support-tickets', {
    method: 'POST',
    headers: token ? authHeaders() : {},
    body: JSON.stringify(payload),
  });
}

export function getMySupportTickets() {
  return request('/me/support-tickets', { headers: authHeaders() });
}

export function getAdminSupportTickets(filters = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  return request(`/admin/support-tickets?${query.toString()}`, { headers: authHeaders() });
}

export function getAdminSupportTicket(ticketId) {
  return request(`/admin/support-tickets/${ticketId}`, { headers: authHeaders() });
}

export function getAdminSupportTeam() {
  return request('/admin/support-team', { headers: authHeaders() });
}

export function updateAdminSupportTicket(ticketId, payload) {
  return request(`/admin/support-tickets/${ticketId}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
}
