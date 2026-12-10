import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faLink,
  faCheck,
  faLock,
  faCircleInfo,
  faCircleXmark,
  faLocationDot,
  faClockRotateLeft,
  faReceipt,
  faCircleCheck,
  faHourglassHalf,
  faRotate,
} from '@fortawesome/free-solid-svg-icons';
import { useLang, formatDate } from '../hooks/useLang';
import { useApi } from '../hooks/useApi';
import { api } from '../api/client';
import Icon from '../components/Icon';
import { ArrowLink, LoadState } from '../components/Blocks';
import { QuoteBreakdown, SpecGrid, StatusPill, StatusRibbon, Timeline } from '../fabrication/parts';
import { formatBytes, formatEUR } from '../fabrication/pricing';

function CopyLink() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked: nothing to do, the URL is in the address bar
    }
  };
  return (
    <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>
      <FontAwesomeIcon icon={copied ? faCheck : faLink} />
      {copied ? t('fab.track.copied') : t('fab.track.copy')}
    </button>
  );
}

// formatDate() takes a calendar day (YYYY-MM-DD); payments come with a timestamp.
const localDay = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Pay box of a quoted request. With HelloAsso Checkout configured, "Pay" opens a checkout for the
// exact quote total; otherwise it falls back to the payment link the team put in the quote.
function PayPanel({ token, r, lang }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null); // { message, code }

  if (r.payment?.status === 'paid')
    return (
      <div className="panel pay">
        <p className="pay__done">
          <FontAwesomeIcon icon={faCircleCheck} /> {t('fab.track.paidOnline', { date: formatDate(localDay(r.payment.paidAt), lang) })}
        </p>
      </div>
    );
  if (r.status !== 'quoted') return null;

  const fallback = r.paymentUrl && (
    <a className={`btn btn--block ${r.payment?.online ? 'btn--ghost' : 'btn--primary'}`} href={r.paymentUrl} target="_blank" rel="noreferrer">
      <FontAwesomeIcon icon={faLock} />
      {t('fab.track.pay', { amount: formatEUR(r.quote.total, lang) })}
    </a>
  );
  if (!r.payment?.online) return fallback ? <div className="panel pay">{fallback}<p className="muted tiny center">{t('fab.track.payHint')}</p></div> : null;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const { redirectUrl } = await api.fabrication.pay(token);
      window.location.assign(redirectUrl);
    } catch (err) {
      const code = err.body?.details?.code;
      setError({ code, message: t(`fab.track.payErrors.${code}`, { defaultValue: t('fab.track.payErrors.generic') }) });
      setBusy(false);
    }
  }

  return (
    <div className="panel pay">
      <button type="button" className="btn btn--primary btn--block" onClick={pay} disabled={busy}>
        <FontAwesomeIcon icon={faLock} />
        {busy ? t('fab.track.payRedirecting') : t('fab.track.pay', { amount: formatEUR(r.quote.total, lang) })}
      </button>
      {error && <div className="alert alert--error">{error.message}</div>}
      {/* HelloAsso unreachable or not set up: the link the team put in the quote still works. */}
      {error && r.paymentUrl && !['quote_expired', 'not_payable'].includes(error.code) && (
        <div className="pay__fallback">
          <p className="muted small">{t('fab.track.payFallback')}</p>
          {fallback}
        </div>
      )}
      <p className="muted tiny center">{t('fab.track.payHint')}</p>
    </div>
  );
}

// Back from HelloAsso (?payment=return|back|error): asks the site to check the payment with
// HelloAsso, shows the outcome, then removes the parameter from the address bar.
function usePaymentReturn(token, reload) {
  const [params, setParams] = useSearchParams();
  const kind = params.get('payment');
  const [result, setResult] = useState(null); // { kind, paid, pending }
  const [checking, setChecking] = useState(false);

  const check = async (k) => {
    setChecking(true);
    try {
      const data = await api.fabrication.checkPayment(token);
      setResult({ kind: k, paid: data.payment?.status === 'paid', pending: data.payment?.status === 'pending' });
      reload();
    } catch {
      setResult({ kind: k, paid: false, pending: true });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!kind) return;
    setParams((p) => {
      const next = new URLSearchParams(p);
      ['payment', 'checkoutIntentId', 'code', 'orderId', 'error'].forEach((k) => next.delete(k));
      return next;
    }, { replace: true });
    if (kind === 'return') check('return');
    else setResult({ kind, paid: false, pending: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  return { result, checking, recheck: () => check('return') };
}

function PaymentReturnBanner({ result, checking, recheck }) {
  const { t } = useTranslation();
  if (checking && !result)
    return (
      <div className="alert">
        <FontAwesomeIcon icon={faHourglassHalf} /> {t('fab.track.payChecking')}
      </div>
    );
  if (!result) return null;
  if (result.paid)
    return (
      <div className="alert alert--success">
        <FontAwesomeIcon icon={faCircleCheck} /> {t('fab.track.payConfirmed')}
      </div>
    );
  if (result.kind === 'return')
    return (
      <div className="alert alert--warn pay-return">
        <span>
          <FontAwesomeIcon icon={faHourglassHalf} /> {t('fab.track.payProcessing')}
        </span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={recheck} disabled={checking}>
          <FontAwesomeIcon icon={faRotate} /> {t('fab.track.payRecheck')}
        </button>
      </div>
    );
  return (
    <div className={`alert ${result.kind === 'error' ? 'alert--error' : ''}`}>
      <FontAwesomeIcon icon={faCircleInfo} /> {t(result.kind === 'error' ? 'fab.track.payFailed' : 'fab.track.payCancelled')}
    </div>
  );
}

export default function FabricationTrack() {
  const { t } = useTranslation();
  const { token } = useParams();
  const { lang, to } = useLang();
  const state = useApi((signal) => api.fabrication.track(token, lang, { signal }), [token, lang]);
  const r = state.data;
  const paymentReturn = usePaymentReturn(token, state.retry);

  if (state.error?.status === 404)
    return (
      <section className="page-head">
        <div className="container">
          <span className="eyebrow">{t('fab.track.eyebrow')}</span>
          <h1 className="headline">{t('fab.track.notFound')}</h1>
          <p style={{ marginTop: 24 }}>
            <ArrowLink to={to('/fabrication')}>{t('fab.newRequest')}</ArrowLink>
          </p>
        </div>
      </section>
    );

  return (
    <section className="section section--alt fab">
      <div className="container container--wide">
        <LoadState {...state}>
          {r && (
            <div className="track">
              <header className="panel track__head">
                <div>
                  <span className="eyebrow">{t('fab.track.eyebrow')}</span>
                  <div className="track__title">
                    <h1 className="headline mono">{r.reference}</h1>
                    <StatusPill status={r.status} />
                  </div>
                  <p className="muted small track__meta">
                    <span>
                      <Icon name={r.service.icon} /> {r.service.title}
                    </span>
                    <span>
                      {r.name} · {t(`fab.tiers.${r.tier}`)}
                    </span>
                    <span>
                      {t('fab.track.updated')} {new Date(r.updatedAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  </p>
                </div>
                <CopyLink />
              </header>

              <PaymentReturnBanner {...paymentReturn} />

              {r.status === 'needs_info' && (
                <div className="alert alert--warn">
                  <FontAwesomeIcon icon={faCircleInfo} /> {t('fab.track.needsInfo')}
                </div>
              )}
              {r.status === 'rejected' && (
                <div className="alert alert--error">
                  <FontAwesomeIcon icon={faCircleXmark} /> {t('fab.track.rejected')}
                </div>
              )}
              {r.status === 'ready' && (
                <div className="alert alert--success">
                  <FontAwesomeIcon icon={faLocationDot} /> {t('fab.track.pickup')}
                </div>
              )}

              <div className="panel">
                <StatusRibbon status={r.status} events={r.events} />
              </div>

              <div className="fab-layout fab-layout--track">
                <div className="fab-layout__main">
                  <div className="panel">
                    <h2 className="title small-title">{t('fab.track.part')}</h2>
                    <SpecGrid
                      items={[
                        { label: t('fab.material'), value: r.material?.name },
                        { label: t('fab.color'), value: r.color },
                        { label: t('fab.infill'), value: r.infill !== null ? `${r.infill} %` : null },
                        { label: t('fab.layer'), value: r.layerHeight ? `${r.layerHeight} mm` : null },
                        { label: t('fab.quantity'), value: r.quantity },
                        { label: t('fab.deadline'), value: r.deadline ? formatDate(r.deadline, lang) : null },
                        { label: t('fab.dimensions'), value: r.bbox ? `${r.bbox.x} × ${r.bbox.y} × ${r.bbox.z} mm` : null },
                        { label: t('fab.volume'), value: r.volumeCm3 ? `${r.volumeCm3} cm³` : null },
                      ]}
                    />
                    {r.file && (
                      <p className="muted small" style={{ marginTop: 16 }}>
                        <code>{r.file.name}</code> · {formatBytes(r.file.size)}
                      </p>
                    )}
                  </div>

                  <div className="panel">
                    <h2 className="title small-title">
                      <FontAwesomeIcon icon={faClockRotateLeft} /> {t('fab.track.history')}
                    </h2>
                    <Timeline events={r.events} />
                  </div>
                </div>

                <aside className="fab-layout__side">
                  <div className="panel estimate">
                    <header className="estimate__head">
                      <span>
                        <FontAwesomeIcon icon={faReceipt} /> {t('fab.track.quote')}
                      </span>
                      {r.quote?.valid_until && (
                        <span className="muted tiny">{t('fab.track.validUntil', { date: formatDate(r.quote.valid_until, lang) })}</span>
                      )}
                    </header>
                    {r.quote ? (
                      <QuoteBreakdown quote={r.quote} />
                    ) : (
                      <>
                        {r.estimate !== null && (
                          <div className="estimate__total">
                            <span className="eyebrow">{t('fab.estimateTotal')}</span>
                            <strong className="estimate__amount">{formatEUR(r.estimate, lang)}</strong>
                          </div>
                        )}
                        <p className="muted small">{t('fab.track.waitingQuote')}</p>
                      </>
                    )}
                  </div>

                  <PayPanel token={token} r={r} lang={lang} />
                </aside>
              </div>
            </div>
          )}
        </LoadState>
      </div>
    </section>
  );
}
