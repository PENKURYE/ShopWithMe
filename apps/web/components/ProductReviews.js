import { useEffect, useRef, useState } from 'react';
import { REVIEW_MAX, reviewDraftError, starText } from '@shopwithme/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import { usePreferences } from '../lib/PreferencesContext';

const STARS = [1, 2, 3, 4, 5];
const draftFrom = (review) => ({ rating: review?.rating || 0, comment: review?.comment || '' });

// Rating summary and reviews of one product. Buyers who received it write theirs here; the shop owner can hide reviews.
export default function ProductReviews({ product }) {
  const { user } = useAuth();
  const { t } = usePreferences();
  const [list, setList] = useState(null); // { summary, reviews, total, page }
  const [listError, setListError] = useState('');
  const [mine, setMine] = useState(null); // { canReview, review }
  const [draft, setDraft] = useState(draftFrom(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const scrolled = useRef(false);
  const errorText = (err, key) => err?.response?.data?.error || t(key);

  async function loadList(page = 1) {
    try {
      const { data } = await api.productReviews(product.id, page);
      setList((current) => (page > 1 && current ? { ...data, reviews: [...current.reviews, ...data.reviews] } : data));
      setListError('');
    } catch (err) {
      setListError(errorText(err, 'reviews.loadError'));
    }
  }

  async function loadMine() {
    if (!user) return setMine(null);
    try {
      const { data } = await api.myReview(product.id);
      setMine(data);
      setDraft(draftFrom(data.review));
    } catch {
      setMine(null);
    }
  }

  useEffect(() => { loadList(); }, [product.id, user?.id]);
  useEffect(() => { loadMine(); }, [product.id, user?.id]);
  // Orders links here with #write-review; the form appears only after loading, so the browser can't scroll to it alone.
  useEffect(() => {
    if (!mine || scrolled.current || window.location.hash !== '#write-review') return;
    scrolled.current = true;
    document.getElementById('write-review')?.scrollIntoView({ block: 'center' });
  }, [mine]);

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      await request();
      await Promise.all([loadList(), loadMine()]);
    } catch (err) {
      setError(errorText(err, 'reviews.saveError'));
    } finally {
      setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    run(() => api.saveReview(product.id, { rating: draft.rating, comment: draft.comment }));
  }

  function remove() {
    if (window.confirm(t('reviews.deleteConfirm', { title: product.title }))) run(() => api.deleteReview(product.id));
  }

  const summary = list?.summary;
  const showForm = mine && (mine.canReview || mine.review);
  return (
    <section className="product-reviews" aria-labelledby="product-reviews-title">
      <h2 id="product-reviews-title">{t('reviews.title')}</h2>
      {listError && <p className="commerce-error" role="alert">{listError}</p>}
      {summary && (summary.count ? (
        <>
          <p className="product-reviews-summary">
            <span className="product-reviews-stars" aria-hidden="true">{starText(summary.average)}</span>{' '}
            {t('reviews.summary', { average: summary.average, count: summary.count })}
          </p>
          <ul className="product-reviews-counts">
            {[...STARS].reverse().map((stars) => <li key={stars}>{t('reviews.starCount', { stars, count: summary.stars[stars] })}</li>)}
          </ul>
        </>
      ) : <p>{t('reviews.none')}</p>)}

      {showForm && (
        <form id="write-review" className="product-review-form" onSubmit={save}>
          <h3>{t(mine.review ? 'reviews.edit' : 'reviews.write')}</h3>
          {mine.review?.hidden && <p className="product-review-hidden-note">{t('reviews.hiddenNote')}</p>}
          <fieldset>
            <legend>{t('reviews.ratingLabel')}</legend>
            <div className="product-review-picker">
              {STARS.map((stars) => (
                <button key={stars} type="button" aria-pressed={draft.rating === stars} aria-label={t('reviews.stars', { count: stars })}
                  className={draft.rating >= stars ? 'is-on' : ''} onClick={() => setDraft({ ...draft, rating: stars })}>★</button>
              ))}
            </div>
          </fieldset>
          <label className="product-review-comment">
            <span>{t('reviews.commentLabel')}</span>
            <textarea value={draft.comment} maxLength={REVIEW_MAX} rows={4} onChange={(event) => setDraft({ ...draft, comment: event.target.value })} />
            <small>{draft.comment.length}/{REVIEW_MAX}</small>
          </label>
          {error && <p className="commerce-error" role="alert">{error}</p>}
          <div className="product-review-actions">
            {mine.review && !mine.review.hidden && <button type="button" className="order-line-action is-danger" disabled={busy} onClick={remove}>{t('reviews.delete')}</button>}
            <button type="submit" className="commerce-primary-button" disabled={busy || Boolean(reviewDraftError(draft))}>
              {busy ? t('common.saving') : t('reviews.save')}
            </button>
          </div>
        </form>
      )}

      {list?.reviews.length > 0 && (
        <ul className="product-review-list">
          {list.reviews.map((review) => (
            <li key={review.id} className={review.hidden ? 'is-hidden' : ''}>
              <p className="product-review-meta">
                <span className="product-reviews-stars" role="img" aria-label={t('reviews.stars', { count: review.rating })}>{starText(review.rating)}</span>
                <strong>{review.name || t('reviews.buyer')}</strong>
                <span>{t('reviews.verified')}</span>
                <time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</time>
                {review.edited && <span>{t('reviews.edited')}</span>}
                {review.hidden && <span className="product-review-tag">{t('reviews.hiddenTag')}</span>}
              </p>
              {review.comment && <p className="product-review-text">{review.comment}</p>}
              {user?.isAdmin && (
                <button type="button" className="order-line-action" disabled={busy} onClick={() => run(() => api.setReviewHidden(review.id, !review.hidden))}>
                  {t(review.hidden ? 'reviews.show' : 'reviews.hide')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {list && list.reviews.length < list.total && (
        <button type="button" className="order-line-action" disabled={loadingMore}
          onClick={() => { setLoadingMore(true); loadList(list.page + 1).finally(() => setLoadingMore(false)); }}>{t('reviews.showMore')}</button>
      )}
    </section>
  );
}
