import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUpRightFromSquare,
  faCartShopping,
  faCheck,
  faMoneyBillTransfer,
  faPen,
  faPlus,
  faRotateLeft,
  faTrash,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { api } from '../api/client';
import { useTeam } from './TeamContext';
import { Avatar, Sheet, errorText, formatDate, formatMoney } from './ui';

const STATUSES = ['requested', 'approved', 'bought', 'reimbursed', 'rejected'];

function BudgetCard({ budget, onEdit, canEdit }) {
  const { t, i18n } = useTranslation();
  const money = (v) => formatMoney(v, i18n.language);
  const pct = (v) => (budget.amount > 0 ? Math.min(100, (v / budget.amount) * 100) : 0);
  const over = budget.remaining < 0;
  return (
    <article className={`budget ${budget.active ? '' : 'budget--off'}`}>
      <header className="budget__head">
        <strong>{budget.name}</strong>
        {canEdit && (
          <button type="button" className="icon-btn" onClick={() => onEdit(budget)} title={t('team.purchases.editBudget')}>
            <FontAwesomeIcon icon={faPen} />
            <span className="sr-only">{t('team.purchases.editBudget')}</span>
          </button>
        )}
      </header>
      <div className="budget__amount">{money(budget.amount)}</div>
      <div className="budget__bar" aria-hidden="true">
        <span className="budget__spent" style={{ width: `${pct(budget.spent)}%` }} />
        <span className="budget__committed" style={{ width: `${Math.min(pct(budget.committed), 100 - pct(budget.spent))}%` }} />
      </div>
      <dl className="budget__figures">
        <div>
          <dt>{t('team.purchases.spent')}</dt>
          <dd>{money(budget.spent)}</dd>
        </div>
        <div>
          <dt>{t('team.purchases.committed')}</dt>
          <dd>{money(budget.committed)}</dd>
        </div>
        <div className={over ? 'is-over' : ''}>
          <dt>{t('team.purchases.remaining')}</dt>
          <dd>{money(budget.remaining)}</dd>
        </div>
      </dl>
    </article>
  );
}

function BudgetForm({ budget, onDone }) {
  const { t } = useTranslation();
  const { token } = useTeam();
  const [form, setForm] = useState({ name: budget?.name ?? '', amount: budget?.amount ?? '', active: budget?.active ?? true });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  }

  const submit = (e) => {
    e.preventDefault();
    const body = { name: form.name.trim(), amount: Number(form.amount), active: form.active };
    run(() => (budget ? api.team.updateBudget(token, budget.id, body) : api.team.addBudget(token, body)));
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="budget-name">{t('team.purchases.budgetName')}</label>
        <input id="budget-name" className="input" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <span className="field-hint">{t('team.purchases.budgetHint')}</span>
      </div>
      <div className="field">
        <label htmlFor="budget-amount">{t('team.purchases.budgetAmount')}</label>
        <input id="budget-amount" type="number" className="input" required min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
      </div>
      {budget && (
        <label className="check">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          {t('team.purchases.budgetActive')}
        </label>
      )}
      {error && <div className="alert alert--error">{error}</div>}
      <div className="btn-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {t('admin.save')}
        </button>
        {budget && (
          <button
            type="button"
            className="btn btn--ghost btn--danger-text"
            disabled={busy}
            onClick={() => window.confirm(t('team.purchases.confirmDeleteBudget', { name: budget.name })) && run(() => api.team.deleteBudget(token, budget.id))}
          >
            <FontAwesomeIcon icon={faTrash} />
            {t('admin.delete')}
          </button>
        )}
      </div>
    </form>
  );
}

function PurchaseForm({ purchase, budgets, onDone }) {
  const { t, i18n } = useTranslation();
  const { token } = useTeam();
  const [tasks, setTasks] = useState([]);
  const [form, setForm] = useState({
    item: purchase?.item ?? '',
    quantity: purchase?.quantity ?? 1,
    unit_price: purchase?.unit_price ?? '',
    supplier: purchase?.supplier ?? '',
    url: purchase?.url ?? '',
    budget_id: purchase?.budget_id ?? '',
    task_id: purchase?.task_id ?? '',
    fab_reference: purchase?.fab_reference ?? '',
    notes: purchase?.notes ?? '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const total = (Number(form.quantity) || 0) * (Number(form.unit_price) || 0);

  useEffect(() => {
    api.team.tasks(token).then(setTasks).catch(() => {});
  }, [token]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      item: form.item.trim(),
      quantity: Number(form.quantity),
      unit_price: Number(form.unit_price) || 0,
      supplier: form.supplier.trim() || null,
      url: form.url.trim() || null,
      budget_id: form.budget_id || null,
      task_id: form.task_id || null,
      fab_reference: form.fab_reference.trim() || null,
      notes: form.notes,
    };
    try {
      await (purchase ? api.team.updatePurchase(token, purchase.id, body) : api.team.addPurchase(token, body));
      onDone();
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="purchase-item">{t('team.purchases.item')}</label>
        <input id="purchase-item" className="input" required maxLength={200} value={form.item} onChange={set('item')} />
      </div>
      <div className="form-row form-row--3">
        <div className="field">
          <label htmlFor="purchase-qty">{t('team.purchases.quantity')}</label>
          <input id="purchase-qty" type="number" className="input" required min="0.01" step="0.01" inputMode="decimal" value={form.quantity} onChange={set('quantity')} />
        </div>
        <div className="field">
          <label htmlFor="purchase-price">{t('team.purchases.unitPrice')}</label>
          <input id="purchase-price" type="number" className="input" min="0" step="0.01" inputMode="decimal" value={form.unit_price} onChange={set('unit_price')} />
        </div>
        <div className="field">
          <span className="field__label">{t('team.purchases.total')}</span>
          <output className="input input--readonly">{formatMoney(total, i18n.language)}</output>
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="purchase-supplier">{t('team.purchases.supplier')}</label>
          <input id="purchase-supplier" className="input" maxLength={120} value={form.supplier} onChange={set('supplier')} />
        </div>
        <div className="field">
          <label htmlFor="purchase-url">{t('team.purchases.link')}</label>
          <input id="purchase-url" type="url" className="input" maxLength={1000} placeholder="https://" value={form.url} onChange={set('url')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="purchase-budget">{t('team.purchases.budget')}</label>
        <select id="purchase-budget" className="input" value={form.budget_id} onChange={set('budget_id')}>
          <option value="">{t('team.purchases.noBudget')}</option>
          {budgets
            .filter((b) => b.active || b.id === form.budget_id)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </select>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="purchase-task">{t('team.purchases.task')}</label>
          <select id="purchase-task" className="input" value={form.task_id} onChange={set('task_id')}>
            <option value="">—</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="purchase-fab">{t('team.purchases.fabReference')}</label>
          <input id="purchase-fab" className="input" maxLength={40} placeholder="FAB-2026-0001" value={form.fab_reference} onChange={set('fab_reference')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="purchase-notes">{t('team.purchases.notes')}</label>
        <textarea id="purchase-notes" className="input" rows={3} maxLength={2000} value={form.notes} onChange={set('notes')} />
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      <button type="submit" className="btn btn--primary" disabled={busy}>
        {purchase ? t('admin.save') : t('team.purchases.request')}
      </button>
    </form>
  );
}

function PurchaseRow({ purchase, budget, onEdit, onStatus, onDelete }) {
  const { t, i18n } = useTranslation();
  const { personById, isManager, myPersonId } = useTeam();
  const requester = personById[purchase.requested_by];
  const decider = personById[purchase.decided_by];
  const mine = purchase.requested_by === myPersonId;
  const editable = isManager || (mine && purchase.status === 'requested');
  const money = (v) => formatMoney(v, i18n.language);

  const actions = [];
  if (isManager && purchase.status === 'requested') {
    actions.push(['approved', faCheck, 'approve', 'btn--primary'], ['rejected', faXmark, 'reject', 'btn--ghost']);
  }
  if (purchase.status === 'approved') actions.push(['bought', faCartShopping, 'markBought', 'btn--primary']);
  if (isManager && purchase.status === 'bought') actions.push(['reimbursed', faMoneyBillTransfer, 'markReimbursed', 'btn--primary']);
  if (isManager && ['approved', 'rejected'].includes(purchase.status)) actions.push(['requested', faRotateLeft, 'reopen', 'btn--ghost']);

  return (
    <li className="purchase">
      <div className="purchase__main">
        <div className="purchase__top">
          <span className={`status status--${purchase.status}`}>{t(`team.purchases.status.${purchase.status}`)}</span>
          {budget && <span className="tag">{budget.name}</span>}
        </div>
        <strong className="purchase__item">
          {purchase.item}
          {purchase.url && (
            <a href={purchase.url} target="_blank" rel="noopener noreferrer" className="purchase__link" title={t('team.purchases.link')}>
              <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
              <span className="sr-only">{t('team.purchases.link')}</span>
            </a>
          )}
        </strong>
        <span className="purchase__calc">
          {purchase.quantity} × {money(purchase.unit_price)}
          {purchase.supplier && <> · {purchase.supplier}</>}
        </span>
        <span className="purchase__who muted">
          {requester && <Avatar person={requester} size={20} />}
          {t('team.purchases.requestedBy', { name: requester?.name ?? '—', date: formatDate(purchase.created_at, i18n.language) })}
          {decider && purchase.decided_at && (
            <> · {t(`team.purchases.decided.${purchase.status === 'rejected' ? 'rejected' : 'approved'}`, { name: decider.name, date: formatDate(purchase.decided_at, i18n.language) })}</>
          )}
        </span>
        {(purchase.task_id || purchase.fab_reference) && (
          <span className="purchase__links">
            {purchase.task_id && <Link to={`/interne/taches?task=${purchase.task_id}`}>{t('team.purchases.openTask')}</Link>}
            {purchase.fab_reference && <span className="tag">{purchase.fab_reference}</span>}
          </span>
        )}
        {purchase.notes && <p className="purchase__notes">{purchase.notes}</p>}
      </div>
      <div className="purchase__side">
        <span className="purchase__total">{money(purchase.total)}</span>
        <div className="purchase__actions">
          {actions.map(([status, icon, label, cls]) => (
            <button key={status} type="button" className={`btn btn--sm ${cls}`} onClick={() => onStatus(purchase, status)}>
              <FontAwesomeIcon icon={icon} />
              {t(`team.purchases.${label}`)}
            </button>
          ))}
          {editable && (
            <button type="button" className="icon-btn" onClick={() => onEdit(purchase)} title={t('admin.edit')}>
              <FontAwesomeIcon icon={faPen} />
              <span className="sr-only">{t('admin.edit')}</span>
            </button>
          )}
          {(isManager || (mine && purchase.status === 'requested')) && (
            <button type="button" className="icon-btn" onClick={() => onDelete(purchase)} title={t('admin.delete')}>
              <FontAwesomeIcon icon={faTrash} />
              <span className="sr-only">{t('admin.delete')}</span>
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

export default function PurchasesPage() {
  const { t, i18n } = useTranslation();
  const { token, isManager } = useTeam();
  const [purchases, setPurchases] = useState(null);
  const [budgets, setBudgets] = useState([]);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('');
  const [budgetFilter, setBudgetFilter] = useState('');
  const [sheet, setSheet] = useState(null); // { kind: 'purchase' | 'budget', item? }

  const load = useCallback(() => {
    Promise.all([api.team.purchases(token), api.team.budgets(token)])
      .then(([p, b]) => {
        setPurchases(p);
        setBudgets(b);
        setError(null);
      })
      .catch((err) => setError(errorText(t, err)));
  }, [token, t]);

  useEffect(() => {
    load();
  }, [load]);

  const budgetById = useMemo(() => Object.fromEntries(budgets.map((b) => [b.id, b])), [budgets]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const p of purchases ?? []) c[p.status] += 1;
    return c;
  }, [purchases]);
  const shown = (purchases ?? []).filter((p) => (!status || p.status === status) && (!budgetFilter || p.budget_id === budgetFilter));
  const shownTotal = shown.reduce((sum, p) => sum + p.total, 0);

  const changeStatus = (purchase, next) => {
    if (next === 'rejected' && !window.confirm(t('team.purchases.confirmReject', { item: purchase.item }))) return;
    api.team.setPurchaseStatus(token, purchase.id, next).then(load, (err) => setError(errorText(t, err)));
  };
  const remove = (purchase) => {
    if (!window.confirm(t('team.purchases.confirmDelete', { item: purchase.item }))) return;
    api.team.deletePurchase(token, purchase.id).then(load, (err) => setError(errorText(t, err)));
  };
  const done = () => {
    setSheet(null);
    load();
  };

  const activeBudgets = budgets.filter((b) => b.active);

  return (
    <>
      <div className="admin__head">
        <div>
          <h1 className="headline">{t('team.purchases.title')}</h1>
          <p className="muted">{t('team.purchases.lead')}</p>
        </div>
        <div className="btn-row">
          {isManager && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSheet({ kind: 'budget' })}>
              <FontAwesomeIcon icon={faPlus} />
              {t('team.purchases.newBudget')}
            </button>
          )}
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setSheet({ kind: 'purchase' })}>
            <FontAwesomeIcon icon={faPlus} />
            {t('team.purchases.new')}
          </button>
        </div>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      {budgets.length > 0 && (
        <section className="team-section">
          <h2 className="team-section__title">{t('team.purchases.budgets')}</h2>
          <div className="budgets">
            {(isManager ? budgets : activeBudgets).map((b) => (
              <BudgetCard key={b.id} budget={b} canEdit={isManager} onEdit={(item) => setSheet({ kind: 'budget', item })} />
            ))}
          </div>
        </section>
      )}

      <section className="team-section">
        <div className="filters">
          <div className="tabs tabs--scroll" role="group">
            <button type="button" aria-pressed={status === ''} onClick={() => setStatus('')}>
              {t('team.purchases.all')} <span className="muted">{purchases?.length ?? 0}</span>
            </button>
            {STATUSES.map((s) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
                {t(`team.purchases.status.${s}`)} <span className="muted">{counts[s]}</span>
              </button>
            ))}
          </div>
          {budgets.length > 0 && (
            <select className="input" value={budgetFilter} onChange={(e) => setBudgetFilter(e.target.value)} aria-label={t('team.purchases.budget')}>
              <option value="">{t('team.purchases.allBudgets')}</option>
              {budgets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {!purchases ? (
          <p className="state">{t('common.loading')}</p>
        ) : shown.length === 0 ? (
          <p className="team-empty">{t('team.purchases.empty')}</p>
        ) : (
          <>
            <ul className="list purchases">
              {shown.map((p) => (
                <PurchaseRow
                  key={p.id}
                  purchase={p}
                  budget={budgetById[p.budget_id]}
                  onEdit={(item) => setSheet({ kind: 'purchase', item })}
                  onStatus={changeStatus}
                  onDelete={remove}
                />
              ))}
            </ul>
            <p className="purchases__total">
              {t('team.purchases.listTotal')} <strong>{formatMoney(shownTotal, i18n.language)}</strong>
            </p>
          </>
        )}
      </section>

      <Sheet
        open={Boolean(sheet)}
        wide={sheet?.kind === 'purchase'}
        title={
          sheet?.kind === 'budget'
            ? sheet.item
              ? t('team.purchases.editBudget')
              : t('team.purchases.newBudget')
            : sheet?.item
              ? t('team.purchases.edit')
              : t('team.purchases.new')
        }
        onClose={() => setSheet(null)}
      >
        {sheet?.kind === 'budget' && <BudgetForm key={sheet.item?.id ?? 'new'} budget={sheet.item} onDone={done} />}
        {sheet?.kind === 'purchase' && <PurchaseForm key={sheet.item?.id ?? 'new'} purchase={sheet.item} budgets={budgets} onDone={done} />}
      </Sheet>
    </>
  );
}
