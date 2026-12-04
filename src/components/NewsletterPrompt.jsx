import { useEffect, useState } from 'react';
import { subscribeToNewsletter } from '../lib/api';

const STORAGE_KEY = 'bridgeevent_newsletter_prompt_v1';
const DELAY_MS = 4000;

function alreadyAnswered() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return true;
  }
}

function remember(answer) {
  try {
    localStorage.setItem(STORAGE_KEY, answer);
  } catch {
    // Stockage indisponible : la fenêtre reviendra à la prochaine visite.
  }
}

export default function NewsletterPrompt({ enabled }) {
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled || alreadyAnswered()) return undefined;
    const timer = setTimeout(() => setVisible(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled]);

  const dismiss = () => {
    remember('dismissed');
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') dismiss(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  if (!visible || !enabled) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setStatus('sending');
    setError('');
    try {
      await subscribeToNewsletter(email);
      remember('subscribed');
      setStatus('sent');
    } catch (submitError) {
      setStatus('idle');
      setError(submitError.message);
    }
  };

  return (
    <section className="newsletter-prompt" role="dialog" aria-labelledby="newsletter-prompt-title">
      <button type="button" className="newsletter-prompt-close" onClick={dismiss} aria-label="Fermer">×</button>
      <h2 id="newsletter-prompt-title">Recevoir la newsletter BridgeEvent</h2>
      {status === 'sent' ? (
        <>
          <p role="status">Un e-mail de confirmation vient de vous être envoyé. L’inscription sera effective après avoir cliqué sur le lien qu’il contient.</p>
          <button type="button" className="button button-primary" onClick={() => setVisible(false)}>Fermer</button>
        </>
      ) : (
        <form onSubmit={handleSubmit}>
          <p>Nouveaux prestataires, conseils d’organisation et dates à retenir, une à deux fois par mois.</p>
          <label htmlFor="newsletter-prompt-email">Adresse e-mail</label>
          <div className="newsletter-prompt-row">
            <input
              id="newsletter-prompt-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button type="submit" className="button button-primary" disabled={status === 'sending'}>
              {status === 'sending' ? 'Envoi…' : 'S’inscrire'}
            </button>
          </div>
          {error && <p className="newsletter-prompt-error" role="alert">{error}</p>}
          <small>Désinscription possible à tout moment via le lien présent dans chaque e-mail. Votre adresse sert uniquement à l’envoi de la newsletter.</small>
          <button type="button" className="newsletter-prompt-later" onClick={dismiss}>Non merci</button>
        </form>
      )}
    </section>
  );
}
