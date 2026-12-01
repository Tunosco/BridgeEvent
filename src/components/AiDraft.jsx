import { useEffect, useState } from 'react';
import { useTranslation } from '../lib/i18n';
import '../styles/ai-draft.css';

// Brouillon proposé automatiquement : rien n'est appliqué tant que l'utilisateur ne clique pas sur « Utiliser ».
// status : 'loading' | 'error' | 'ready'. En cas d'erreur, le parcours classique reste disponible (onIgnore).
export default function AiDraft({ status = 'ready', text = '', errorMessage, onUse, onIgnore }) {
  const { translateText } = useTranslation();
  const [draft, setDraft] = useState(text);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setDraft(text);
    setEditing(false);
  }, [text]);

  if (status === 'loading') {
    return <div className="ai-draft" aria-busy="true"><p className="ai-draft-note">{translateText('Préparation du brouillon…')}</p></div>;
  }
  if (status === 'error') {
    return (
      <div className="ai-draft" role="alert">
        <p>{translateText(errorMessage || 'La suggestion automatique est indisponible pour le moment. Vous pouvez continuer sans.')}</p>
        <div className="ai-draft-actions">
          <button type="button" className="button filter-button" onClick={onIgnore}>{translateText('Fermer')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="ai-draft">
      {editing
        ? <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows="6" aria-label={translateText('Brouillon à modifier')} />
        : <p className="ai-draft-text">{draft}</p>}
      <div className="ai-draft-actions">
        <button type="button" className="button button-primary" onClick={() => onUse?.(draft)} disabled={!draft.trim()}>{translateText('Utiliser')}</button>
        {!editing && <button type="button" className="button filter-button" onClick={() => setEditing(true)}>{translateText('Modifier')}</button>}
        <button type="button" className="button filter-button" onClick={onIgnore}>{translateText('Ignorer')}</button>
      </div>
      <small className="ai-draft-note">{translateText('Brouillon proposé automatiquement, à vérifier.')}</small>
    </div>
  );
}
