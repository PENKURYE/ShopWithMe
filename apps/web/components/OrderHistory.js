import { historyLines } from '@shopwithme/shared';
import { usePreferences } from '../lib/PreferencesContext';

// Closed by default; oldest event first.
export default function OrderHistory({ order }) {
  const { t } = usePreferences();
  const lines = historyLines(order);
  if (!lines.length) return null;
  return (
    <details className="order-history">
      <summary>{t('history.title')}</summary>
      <ol>
        {lines.map((line, index) => (
          <li key={index}>
            <span>{t(line.key)}{line.titles.length > 0 && `: ${line.titles.join(', ')}`}</span>
            <time dateTime={line.at}>
              {new Date(line.at).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
            </time>
          </li>
        ))}
      </ol>
    </details>
  );
}
