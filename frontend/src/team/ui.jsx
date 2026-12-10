import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faXmark } from '@fortawesome/free-solid-svg-icons';

// Small building blocks shared by the team pages.

export const PERSON_COLORS = ['#8c1236', '#b4462b', '#8a5300', '#1e6b3a', '#0f766e', '#0b5cad', '#6b3fa0', '#4b5563'];

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function Avatar({ person, size = 36 }) {
  return (
    <span
      className={`avatar ${person.active === false ? 'avatar--off' : ''}`}
      style={{ '--avatar': person.color, width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden="true"
    >
      {initials(person.name)}
    </span>
  );
}

// Modal on desktop, bottom sheet on phones. Closing (Esc, backdrop, ×) calls onClose.
export function Sheet({ open, title, onClose, wide = false, children }) {
  const { t } = useTranslation();
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'sheet--wide' : ''}`}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet__body">
          <header className="sheet__head">
            <h2 className="sheet__title">{title}</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
              <FontAwesomeIcon icon={faXmark} />
              <span className="sr-only">{t('team.close')}</span>
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function ColorPicker({ value, onChange, label }) {
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {PERSON_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            className="swatch"
            style={{ '--swatch': c }}
            onClick={() => onChange(c)}
          >
            <span className="sr-only">{c}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// The API answers errors with details.code; known codes have their own message.
export function errorText(t, err) {
  const code = err?.body?.details?.code;
  if (code && t(`team.errors.${code}`, { defaultValue: '' })) return t(`team.errors.${code}`);
  if (err?.status === 403) return t('team.errors.forbidden');
  return t('team.errors.generic');
}

// ---------- People, labels, dates and money ----------

export function AvatarStack({ ids, personById, max = 3, size = 26 }) {
  const people = ids.map((id) => personById[id]).filter(Boolean);
  if (people.length === 0) return null;
  const extra = people.length - max;
  return (
    <span className="avatar-stack" title={people.map((p) => p.name).join(', ')}>
      {people.slice(0, max).map((p) => (
        <Avatar key={p.id} person={p} size={size} />
      ))}
      {extra > 0 && (
        <span className="avatar avatar--more" style={{ width: size, height: size, fontSize: size * 0.38 }}>
          +{extra}
        </span>
      )}
    </span>
  );
}

// Toggle chips: tap a person to add or remove them.
export function PeoplePicker({ label, people, value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <div className="chips">
        {people.map((p) => (
          <button key={p.id} type="button" className="chip" aria-pressed={value.includes(p.id)} onClick={() => toggle(p.id)}>
            <Avatar person={p} size={22} />
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LabelChip({ label }) {
  return (
    <span className="label-chip" style={{ '--label': label.color }}>
      {label.name}
    </span>
  );
}

const pad = (n) => String(n).padStart(2, '0');

// Local calendar date as YYYY-MM-DD (not UTC: late evening would otherwise be "tomorrow").
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDate(iso, lang, opts = { day: 'numeric', month: 'short' }) {
  if (!iso) return '';
  const d = iso.length === 10 ? parseDate(iso) : new Date(iso);
  return d.toLocaleDateString(lang, opts);
}

export function formatDateTime(iso, lang) {
  return new Date(iso).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function formatMoney(value, lang) {
  return new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR' }).format(value ?? 0);
}

export function isOverdue(task) {
  return Boolean(task.due_date) && task.status !== 'done' && task.due_date < isoDate();
}
