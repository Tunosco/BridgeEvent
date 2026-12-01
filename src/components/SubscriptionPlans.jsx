import { useEffect, useState } from 'react';
import { SUBSCRIPTION_PLANS, annualMonthlyEquivalent, annualSavingPercent, monthsUntilEvent, eventPassPrice } from '../config/subscription-plans';
import { formatDate } from '../lib/dateFormat';
import DateInput from './DateInput';
import { getMyEvents } from '../lib/api';
import { useTranslation } from '../lib/i18n';
import '../styles/subscription-plans.css';

const formatPrice = (value, locale) => value.toLocaleString(locale, {
  minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  maximumFractionDigits: 2,
});

// Page des formules. Aucun paiement n'est encore branché : les formules payantes renvoient vers le formulaire de contact.
export default function SubscriptionPlans({ initialAudience = 'client', showAudienceSwitch = false, withEvents = false, onContact }) {
  const { translateText, locale } = useTranslation();
  const [audience, setAudience] = useState(initialAudience);
  const [billing, setBilling] = useState('event');
  const [customDate, setCustomDate] = useState('');
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [endChoice, setEndChoice] = useState('custom');
  const { taxLabel, plans } = SUBSCRIPTION_PLANS[audience];
  // Le paiement jusqu'à l'événement n'existe que pour les particuliers.
  const billingModes = [['monthly', 'Paiement mensuel'], ['annual', 'Paiement annuel'], ...(audience === 'client' ? [['event', 'Jusqu’à mon événement']] : [])];
  const mode = billing === 'event' && audience !== 'client' ? 'annual' : billing;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const chosenEvent = upcomingEvents.find((event) => String(event.id) === endChoice);
  const eventDate = chosenEvent ? chosenEvent.date : customDate;
  const months = monthsUntilEvent(eventDate);

  // Événements à venir du client connecté : ils servent de date de fin d'abonnement, le plus proche est proposé d'abord.
  useEffect(() => {
    if (!withEvents) return undefined;
    let active = true;
    getMyEvents()
      .then((events) => {
        if (!active || !Array.isArray(events)) return;
        const upcoming = events
          .map((event) => ({ id: event.id, titre: event.titre, date: /^\d{4}-\d{2}-\d{2}/.exec(event.dateEvenement || '')?.[0] }))
          .filter((event) => event.date && event.date >= tomorrow)
          .sort((a, b) => a.date.localeCompare(b.date));
        setUpcomingEvents(upcoming);
        if (upcoming.length) setEndChoice(String(upcoming[0].id));
      })
      .catch(() => {}); // sans événements, la saisie libre de la date reste possible
    return () => { active = false; };
  }, [withEvents]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="subscription-page" aria-labelledby="subscription-title">
      <div className="subscription-heading">
        <h1 id="subscription-title">{translateText('Formules d’abonnement')}</h1>
        <p>{translateText(audience === 'provider'
          ? 'Choisissez les outils dont votre activité a besoin. Prix hors taxes.'
          : 'Choisissez l’accompagnement adapté à votre événement. Prix toutes taxes comprises.')}</p>
      </div>

      <div className="subscription-switches">
        {showAudienceSwitch && (
          <div className="subscription-toggle" role="group" aria-label={translateText('Type de compte')}>
            {[['client', 'Particulier'], ['provider', 'Prestataire']].map(([key, label]) => (
              <button type="button" key={key} className={audience === key ? 'primary' : ''} aria-pressed={audience === key} onClick={() => setAudience(key)}>{translateText(label)}</button>
            ))}
          </div>
        )}
        <div className="subscription-toggle" role="group" aria-label={translateText('Rythme de paiement')}>
          {billingModes.map(([key, label]) => (
            <button type="button" key={key} className={mode === key ? 'primary' : ''} aria-pressed={mode === key} onClick={() => setBilling(key)}>{translateText(label)}</button>
          ))}
        </div>
        {mode === 'event' && (
          <div className="subscription-event-date">
            {upcomingEvents.length > 0 && (
              <label>
                {translateText('Fin de l’abonnement')}
                <select value={endChoice} onChange={(event) => setEndChoice(event.target.value)}>
                  {upcomingEvents.map((event) => (
                    <option key={event.id} value={String(event.id)}>{event.titre || translateText('Événement')} · {formatDate(event.date, locale)}</option>
                  ))}
                  <option value="custom">{translateText('Autre date')}</option>
                </select>
              </label>
            )}
            {endChoice === 'custom' && (
              <label>
                {translateText(upcomingEvents.length ? 'Date de fin' : 'Date de votre événement')}
                <DateInput value={customDate} onChange={setCustomDate} min={tomorrow} aria-label={upcomingEvents.length ? 'Date de fin' : 'Date de votre événement'} />
              </label>
            )}
          </div>
        )}
      </div>

      <div className="subscription-grid">
        {plans.map((plan) => {
          const free = plan.monthly === 0;
          const perMonth = mode === 'annual' ? annualMonthlyEquivalent(plan) : plan.monthly;
          const passPrice = eventPassPrice(plan, months);
          const saving = annualSavingPercent(plan);
          return (
            <article className="subscription-plan" key={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <h2 id={`plan-${plan.id}`}>{plan.name}</h2>
              <p className="subscription-price">
                {free ? <strong>{translateText('Gratuit')}</strong> : mode === 'event' ? (
                  months ? (
                    <>
                      <strong>{formatPrice(passPrice, locale)} €</strong>
                      <span>{taxLabel} {translateText('pour')} {months} {translateText('mois')}</span>
                    </>
                  ) : <span>{translateText('Indiquez la date de votre événement')}</span>
                ) : (
                  <>
                    <strong>{formatPrice(perMonth, locale)} €</strong>
                    <span>{taxLabel} / {translateText('mois')}</span>
                  </>
                )}
              </p>
              <p className="subscription-billing">
                {free ? translateText('Inclus avec votre compte')
                  : mode === 'event'
                    ? (months ? `${translateText('Paiement unique, accès jusqu’au')} ${formatDate(eventDate, locale)}` : translateText('Paiement unique, prix au prorata des mois restants'))
                  : mode === 'annual'
                    ? `${translateText('Soit')} ${formatPrice(plan.annual, locale)} € ${taxLabel} ${translateText('facturés par an')}${saving > 0 ? `, ${saving} % ${translateText('d’économie')}` : ''}`
                    : `${translateText('Ou')} ${formatPrice(annualMonthlyEquivalent(plan), locale)} € ${taxLabel} / ${translateText('mois en paiement annuel')}`}
              </p>
              <ul className="subscription-perks">
                {plan.perks.map((perk) => (
                  <li key={perk.label}>
                    {translateText(perk.label)}
                    {!perk.disponible && <small>{translateText('Bientôt disponible')}</small>}
                  </li>
                ))}
              </ul>
              {!free && (
                <button type="button" className="button button-primary" onClick={onContact}>{translateText('Être recontacté')}</button>
              )}
            </article>
          );
        })}
      </div>

      <p className="subscription-note">
        {translateText('La souscription en ligne n’est pas encore ouverte. Les avantages marqués « Bientôt disponible » ne sont pas encore proposés.')}
        {audience === 'provider' && ` ${translateText('Aucune formule ne modifie l’ordre d’affichage des prestataires dans la recherche.')}`}
      </p>
    </section>
  );
}
