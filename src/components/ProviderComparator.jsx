import { useState } from 'react';
import { compareProviders } from '../lib/api';
import { useTranslation } from '../lib/i18n';
import { PROVIDER_CATEGORIES } from './ProviderFinder';
import EventPlanner, { CriteriaDetails, euros } from './EventPlanner';


// Comparateur de prestataires pour un événement en cours de création ou déjà enregistré.
// event : { typeEvenementId, dateDebut, dateFin, lieu, lieuxSecondaires, budget, description, nombreInvites }.
export default function ProviderComparator({ event, selectedIds = [], onSelectionChange, isSubscribed = false }) {
  const { translateText } = useTranslation();
  const [mode, setMode] = useState('standard');
  const [categorie, setCategorie] = useState('');
  const [budgetPrestation, setBudgetPrestation] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const eventHasBudget = event.budget !== '' && event.budget !== null && event.budget !== undefined;
  const hasBudget = budgetPrestation !== '' || eventHasBudget;

  const runComparison = async () => {
    setError('');
    setLoading(true);
    try {
      setResult(await compareProviders({ evenement: event, categorie, budgetPrestation, mode }));
    } catch (comparisonError) {
      setError(comparisonError.message);
    } finally {
      setLoading(false);
    }
  };
  const toggleProvider = (providerId) => {
    onSelectionChange?.(selectedIds.includes(providerId)
      ? selectedIds.filter((id) => id !== providerId)
      : [...selectedIds, providerId]);
  };
  // Le comparateur est placé dans le formulaire de l'événement : Entrée lance la comparaison au lieu d'enregistrer.
  const compareOnEnter = (keyEvent) => {
    if (keyEvent.key !== 'Enter') return;
    keyEvent.preventDefault();
    if (hasBudget && !loading) runComparison();
  };
  const switchMode = (nextMode) => {
    setMode(nextMode);
    setResult(null);
  };

  return (
    <section className="provider-comparator" aria-labelledby="provider-comparator-title">
      <div className="provider-comparator-heading">
        <h3 id="provider-comparator-title">{translateText('Comparateur de prestataires')}</h3>
        {isSubscribed && <div className="provider-comparator-modes" role="radiogroup" aria-label={translateText('Type de comparateur')}>
          <button type="button" role="radio" aria-checked={mode === 'standard'} onClick={() => switchMode('standard')}>{translateText('Classique')}</button>
          <button type="button" role="radio" aria-checked={mode === 'ia'} onClick={() => switchMode('ia')}>{translateText('Avec l’IA, style inclus')}</button>
          <button type="button" role="radio" aria-checked={mode === 'plan'} onClick={() => switchMode('plan')}>{translateText('Budget et ensembles (IA)')}</button>
        </div>}
      </div>
      {mode === 'plan' ? <EventPlanner event={event} selectedIds={selectedIds} onSelectionChange={onSelectionChange} /> : <>
      <details className="provider-comparator-method">
        <summary>{translateText('Comment le score est calculé')}</summary>
        {mode === 'ia' ? (
          <p>{translateText('Score sur 100 : budget 25, zone 20, disponibilités 20 et avis 15, calculés comme dans le comparateur classique, plus style 20, évalué par l’IA à partir de la description de votre événement et de la fiche du prestataire. Seuls les 10 prestataires les mieux placés sur les quatre premiers critères sont envoyés à l’IA.')}</p>
        ) : (
          <p>{translateText('Score sur 100 : budget 30, zone 25, disponibilités 25, avis 20.')}</p>
        )}
        <ul>
          <li>{translateText('Budget : tous les points si le tarif de départ du prestataire est dans votre budget, puis de moins en moins jusqu’à 0 à partir de 25 % de dépassement. Sans tarif publié, la moitié des points.')}</li>
          <li>{translateText('Zone : part de vos lieux (principal et secondaires) situés dans les zones d’intervention, la ville ou l’adresse du prestataire.')}</li>
          <li>{translateText('Disponibilités : tous les points pour chaque jour marqué disponible dans son calendrier, la moitié pour un jour non renseigné, 0 si un seul jour est marqué indisponible.')}</li>
          <li>{translateText('Avis : note moyenne pondérée, ramenée vers 3,5/5 quand il y a peu d’avis, pour qu’un seul avis ne fasse pas le classement.')}</li>
        </ul>
        <p>{translateText('Le classement ne dépend d’aucun paiement des prestataires.')}</p>
      </details>
      <div className="provider-comparator-fields">
        <label>{translateText('Prestation recherchée')}
          <select value={categorie} onChange={(changeEvent) => setCategorie(changeEvent.target.value)}>
            <option value="">{translateText('Toutes les prestations')}</option>
            {PROVIDER_CATEGORIES.map((category) => <option key={category} value={category}>{translateText(category)}</option>)}
          </select>
        </label>
        <label>{translateText('Budget pour cette prestation (€, facultatif)')}
          <input type="number" min="0" step="1" value={budgetPrestation} onChange={(changeEvent) => setBudgetPrestation(changeEvent.target.value)} onKeyDown={compareOnEnter}
            placeholder={eventHasBudget ? `${translateText('Budget de l’événement')} : ${euros(Number(event.budget))}` : translateText('Ex. 1500')} />
        </label>
      </div>
      {mode === 'ia' && <p className="event-ai-privacy">{translateText('La description de votre événement et les fiches publiques des prestataires seront envoyées au fournisseur IA. Évitez les noms, e-mails et numéros de téléphone dans la description.')}</p>}
      {!isSubscribed && <p className="provider-comparator-hint">{translateText('Le comparateur avec IA, qui note aussi l’accord de style entre votre événement et chaque prestataire, est inclus dans les formules Essentiel et Sérénité.')}</p>}
      <div>
        <button className="button button-primary" type="button" disabled={!hasBudget || loading} onClick={runComparison}>
          {translateText(loading ? 'Comparaison…' : 'Comparer les prestataires')}
        </button>
      </div>
      {!hasBudget && <p className="provider-comparator-hint">{translateText('Indiquez le budget de l’événement ou de la prestation pour lancer la comparaison.')}</p>}
      {error && <p className="event-form-error" role="alert">{translateText(error)}</p>}
      {result && <div className="provider-comparator-results" aria-live="polite">
        {result.avertissement && <p className="provider-comparator-warning" role="status">{translateText(result.avertissement)}</p>}
        {result.styleEvenement && <p className="provider-comparator-style"><strong>{translateText('Style retenu pour votre événement')} :</strong> {result.styleEvenement}</p>}
        <p className="provider-comparator-hint">{translateText('Budget utilisé')} : {euros(result.budgetUtilise)}{result.categorie ? ` · ${translateText(result.categorie)}` : ''}. {translateText('Relancez la comparaison si vous modifiez l’événement.')}</p>
        {result.resultats.length === 0 ? <p className="ux-empty">{translateText('Aucun prestataire publié ne propose cette prestation pour le moment.')}</p> : (
          <ol className="provider-comparator-list">
            {result.resultats.map((provider) => {
              const selected = selectedIds.includes(provider.id);
              return (
                <li key={provider.id}>
                  <div className="provider-comparator-row">
                    <span className="provider-comparator-score" aria-label={`${translateText('Score')} ${provider.score} / 100`}>{provider.score}<small>/100</small></span>
                    <span className="provider-comparator-name">
                      <strong>{provider.raisonSociale}</strong>
                      {provider.categories.length > 0 && <small>{provider.categories.map(translateText).join(', ')}</small>}
                    </span>
                    {onSelectionChange && <button className={`provider-comparator-toggle${selected ? ' is-selected' : ''}`} type="button" aria-pressed={selected} onClick={() => toggleProvider(provider.id)}>
                      {translateText(selected ? 'Retirer de l’événement' : 'Ajouter à l’événement')}
                    </button>}
                  </div>
                  <CriteriaDetails criteres={provider.criteres} />
                </li>
              );
            })}
          </ol>
        )}
      </div>}
      </>}
    </section>
  );
}
