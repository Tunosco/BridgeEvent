import { useState } from 'react';
import { planEventProviders } from '../lib/api';
import { useTranslation } from '../lib/i18n';
import { PROVIDER_CATEGORIES } from './ProviderFinder';

const CRITERIA_LABELS = { budget: 'Budget', zone: 'Zone', disponibilite: 'Disponibilités', avis: 'Avis', style: 'Style' };
export const euros = (value) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} €`;
const points = (value) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value);

// Détail d'un score /100 : une ligne par critère et, pour un ensemble, le détail par membre.
export function CriteriaDetails({ criteres }) {
  const { translateText } = useTranslation();
  return (
    <details>
      <summary>{Object.entries(criteres).map(([key, item]) => `${translateText(CRITERIA_LABELS[key])} ${points(item.points)}/${item.max}`).join(' · ')}</summary>
      <dl className="provider-comparator-criteria">
        {Object.entries(criteres).map(([key, item]) => (
          <div key={key}>
            <dt>{translateText(CRITERIA_LABELS[key])} <span>{points(item.points)} / {item.max}</span></dt>
            <dd>
              <span className="provider-comparator-bar" aria-hidden="true"><i style={{ width: `${item.max ? (item.points / item.max) * 100 : 0}%` }} /></span>
              {item.explication}
              {item.details && <ul className="provider-comparator-members">
                {item.details.map((detail) => <li key={detail.membre}><strong>{detail.membre}</strong> ({points(detail.points)}/{item.max}) : {detail.explication}</li>)}
              </ul>}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

// Abonnés : l'IA répartit le budget entre les prestations choisies et propose jusqu'à 3 ensembles notés sur 100.
export default function EventPlanner({ event, selectedIds = [], onSelectionChange }) {
  const { translateText } = useTranslation();
  const [categories, setCategories] = useState([]);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const budget = Number(event.budget);
  const hasBudget = event.budget !== '' && event.budget !== null && event.budget !== undefined && budget > 0;

  const toggleCategory = (category) => setCategories((current) => (current.includes(category)
    ? current.filter((item) => item !== category)
    : [...current, category]));
  const runPlan = async () => {
    setError('');
    setLoading(true);
    try {
      setPlan(await planEventProviders({ evenement: event, categories }));
    } catch (planError) {
      setError(planError.message);
    } finally {
      setLoading(false);
    }
  };
  const addSet = (set) => onSelectionChange?.([...new Set([...selectedIds, ...set.membres.map((member) => member.id)])]);

  return (
    <div className="event-planner">
      <details className="provider-comparator-method">
        <summary>{translateText('Comment les propositions sont faites')}</summary>
        <p>{translateText('L’IA répartit le budget de l’événement entre les prestations que vous choisissez, en s’appuyant sur le nombre d’invités, votre description et les tarifs des prestataires. Elle compose ensuite jusqu’à 3 ensembles, avec un prestataire par prestation, parmi les 5 mieux placés de chaque prestation sur la zone, les disponibilités et les avis.')}</p>
        <p>{translateText('Score de l’ensemble sur 100 : budget 25, zone 20, disponibilités 20 et avis 15, calculés pour chaque membre comme dans le comparateur (le budget est jugé sur le montant alloué à sa prestation), puis moyennés, plus style 20, la cohérence de style de l’ensemble évaluée par l’IA.')}</p>
      </details>
      <fieldset className="event-planner-categories">
        <legend>{translateText('Prestations souhaitées pour votre événement')}</legend>
        {PROVIDER_CATEGORIES.map((category) => (
          <label key={category}>
            <input type="checkbox" checked={categories.includes(category)} onChange={() => toggleCategory(category)} />
            {translateText(category)}
          </label>
        ))}
      </fieldset>
      <p className="event-ai-privacy">{translateText('La description de votre événement et les fiches publiques des prestataires seront envoyées au fournisseur IA. Évitez les noms, e-mails et numéros de téléphone dans la description.')}</p>
      <div>
        <button className="button button-primary" type="button" disabled={!hasBudget || !categories.length || loading} onClick={runPlan}>
          {translateText(loading ? 'Préparation des propositions…' : 'Répartir le budget et proposer des ensembles')}
        </button>
      </div>
      {!hasBudget && <p className="provider-comparator-hint">{translateText('Indiquez le budget de l’événement pour le répartir.')}</p>}
      {error && <p className="event-form-error" role="alert">{translateText(error)}</p>}
      {plan && <div className="provider-comparator-results" aria-live="polite">
        {plan.notes.map((note) => <p className="provider-comparator-warning" role="status" key={note}>{translateText(note)}</p>)}
        <h4>{translateText('Répartition du budget')} ({euros(plan.budget)})</h4>
        <p className="provider-comparator-hint">{plan.explicationRepartition}</p>
        <table className="event-planner-allocation">
          <thead><tr><th scope="col">{translateText('Prestation')}</th><th scope="col">{translateText('Montant')}</th><th scope="col">{translateText('Pourquoi')}</th></tr></thead>
          <tbody>
            {plan.repartition.map((item) => (
              <tr key={item.categorie}>
                <th scope="row">{translateText(item.categorie)}</th>
                <td>{euros(item.montant)}<small>{Math.round((item.montant / plan.budget) * 100)} %</small></td>
                <td>{item.explication}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h4>{translateText('Ensembles de prestataires')}</h4>
        {plan.ensembles.length === 0 ? <p className="ux-empty">{translateText('Aucun ensemble complet n’a pu être proposé avec les prestataires publiés.')}</p> : (
          <ol className="provider-comparator-list">
            {plan.ensembles.map((set) => {
              const allSelected = set.membres.every((member) => selectedIds.includes(member.id));
              return (
                <li key={set.nom}>
                  <div className="provider-comparator-row">
                    <span className="provider-comparator-score" aria-label={`${translateText('Score')} ${set.score} / 100`}>{set.score}<small>/100</small></span>
                    <span className="provider-comparator-name">
                      <strong>{set.nom}</strong>
                      <small>{set.totalTarifsDepart === null
                        ? translateText('Total des tarifs de départ inconnu : au moins un membre n’a pas publié de tarif.')
                        : `${translateText('Total des tarifs de départ')} : ${euros(set.totalTarifsDepart)} / ${euros(plan.budget)}`}</small>
                    </span>
                    {onSelectionChange && <button className={`provider-comparator-toggle${allSelected ? ' is-selected' : ''}`} type="button" disabled={allSelected} onClick={() => addSet(set)}>
                      {translateText(allSelected ? 'Ensemble ajouté' : 'Ajouter l’ensemble à l’événement')}
                    </button>}
                  </div>
                  <ul className="event-planner-members">
                    {set.membres.map((member) => (
                      <li key={member.categorie}>
                        <span>{translateText(member.categorie)}</span>
                        <strong>{member.raisonSociale}</strong>
                        <small>{member.tarifDepart === null ? translateText('Tarif non publié') : euros(member.tarifDepart)} · {translateText('alloué')} {euros(member.montantAlloue)}</small>
                      </li>
                    ))}
                  </ul>
                  <CriteriaDetails criteres={set.criteres} />
                </li>
              );
            })}
          </ol>
        )}
      </div>}
    </div>
  );
}
