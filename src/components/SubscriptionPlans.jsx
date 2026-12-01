import { useState } from 'react';
import { SUBSCRIPTION_PLANS, annualMonthlyEquivalent, annualSavingPercent } from '../config/subscription-plans';
import { useTranslation } from '../lib/i18n';
import '../styles/subscription-plans.css';

const formatPrice = (value, locale) => value.toLocaleString(locale, {
  minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  maximumFractionDigits: 2,
});

// Page des formules. Aucun paiement n'est encore branché : les formules payantes renvoient vers le formulaire de contact.
export default function SubscriptionPlans({ initialAudience = 'client', showAudienceSwitch = false, onContact }) {
  const { translateText, locale } = useTranslation();
  const [audience, setAudience] = useState(initialAudience);
  const [billing, setBilling] = useState('annual');
  const { taxLabel, plans } = SUBSCRIPTION_PLANS[audience];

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
          {[['monthly', 'Paiement mensuel'], ['annual', 'Paiement annuel']].map(([key, label]) => (
            <button type="button" key={key} className={billing === key ? 'primary' : ''} aria-pressed={billing === key} onClick={() => setBilling(key)}>{translateText(label)}</button>
          ))}
        </div>
      </div>

      <div className="subscription-grid">
        {plans.map((plan) => {
          const free = plan.monthly === 0;
          const perMonth = billing === 'annual' ? annualMonthlyEquivalent(plan) : plan.monthly;
          const saving = annualSavingPercent(plan);
          return (
            <article className="subscription-plan" key={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <h2 id={`plan-${plan.id}`}>{plan.name}</h2>
              <p className="subscription-price">
                {free ? <strong>{translateText('Gratuit')}</strong> : (
                  <>
                    <strong>{formatPrice(perMonth, locale)} €</strong>
                    <span>{taxLabel} / {translateText('mois')}</span>
                  </>
                )}
              </p>
              <p className="subscription-billing">
                {free ? translateText('Inclus avec votre compte')
                  : billing === 'annual'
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
