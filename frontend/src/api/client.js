// Single entry point to the backend: everything goes through the API gateway.
export const API_BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
const BASE = API_BASE;

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function request(path, { method = 'GET', body, token, signal, captcha } = {}) {
  const headers = {};
  // ALTCHA solution for the public forms (see components/Captcha.jsx).
  if (captcha) headers['x-altcha'] = captcha;
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined || isForm ? body : JSON.stringify(body),
    signal,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  intentions: (locale, opts) => request(`/content/intentions?locale=${locale}`, opts),
  news: (locale, limit, opts) => request(`/content/news?locale=${locale}${limit ? `&limit=${limit}` : ''}`, opts),
  newsItem: (slug, locale, opts) => request(`/content/news/${encodeURIComponent(slug)}?locale=${locale}`, opts),
  project: (slug, locale, opts) => request(`/content/projects/${encodeURIComponent(slug)}?locale=${locale}`, opts),
  partners: (opts) => request('/content/partners', opts),
  sendMessage: (body, captcha) => request('/contact', { method: 'POST', body, captcha }),

  fabrication: {
    catalog: (locale, opts) => request(`/fabrication/catalog?locale=${locale}`, opts),
    submit: (formData, captcha) => request('/fabrication/requests', { method: 'POST', body: formData, captcha }),
    track: (token, locale, opts) => request(`/fabrication/track/${encodeURIComponent(token)}?locale=${locale}`, opts),
    // Online payment (HelloAsso Checkout): pay() answers { redirectUrl }, checkPayment() the new state.
    pay: (token) => request(`/fabrication/track/${encodeURIComponent(token)}/pay`, { method: 'POST' }),
    checkPayment: (token) => request(`/fabrication/track/${encodeURIComponent(token)}/payment/check`, { method: 'POST' }),
  },

  me: (token) => request('/auth/me', { token }),
  // Internal team area (/interne). Every call needs a team member's token.
  team: {
    me: (token, opts) => request('/team/me', { token, ...opts }),
    people: (token, opts) => request('/team/people', { token, ...opts }),
    addPerson: (token, body) => request('/team/people', { method: 'POST', token, body }),
    updatePerson: (token, id, body) => request(`/team/people/${id}`, { method: 'PATCH', token, body }),
    addMember: (token, body) => request('/team/members', { method: 'POST', token, body }),
    setRole: (token, userId, role) => request(`/team/members/${userId}`, { method: 'PATCH', token, body: { role } }),
    removeMember: (token, userId) => request(`/team/members/${userId}`, { method: 'DELETE', token }),

    labels: (token, opts) => request('/team/labels', { token, ...opts }),
    addLabel: (token, body) => request('/team/labels', { method: 'POST', token, body }),
    updateLabel: (token, id, body) => request(`/team/labels/${id}`, { method: 'PATCH', token, body }),
    deleteLabel: (token, id) => request(`/team/labels/${id}`, { method: 'DELETE', token }),

    tasks: (token, archived, opts) => request(`/team/tasks${archived ? '?archived=true' : ''}`, { token, ...opts }),
    task: (token, id, opts) => request(`/team/tasks/${id}`, { token, ...opts }),
    addTask: (token, body) => request('/team/tasks', { method: 'POST', token, body }),
    updateTask: (token, id, body) => request(`/team/tasks/${id}`, { method: 'PATCH', token, body }),
    moveTask: (token, id, status, position) => request(`/team/tasks/${id}/move`, { method: 'POST', token, body: { status, position } }),
    deleteTask: (token, id) => request(`/team/tasks/${id}`, { method: 'DELETE', token }),
    addChecklist: (token, taskId, text) => request(`/team/tasks/${taskId}/checklist`, { method: 'POST', token, body: { text } }),
    updateChecklist: (token, id, body) => request(`/team/checklist/${id}`, { method: 'PATCH', token, body }),
    deleteChecklist: (token, id) => request(`/team/checklist/${id}`, { method: 'DELETE', token }),
    addComment: (token, taskId, body) => request(`/team/tasks/${taskId}/comments`, { method: 'POST', token, body: { body } }),
    deleteComment: (token, id) => request(`/team/comments/${id}`, { method: 'DELETE', token }),

    purchases: (token, opts) => request('/team/purchases', { token, ...opts }),
    addPurchase: (token, body) => request('/team/purchases', { method: 'POST', token, body }),
    updatePurchase: (token, id, body) => request(`/team/purchases/${id}`, { method: 'PATCH', token, body }),
    setPurchaseStatus: (token, id, status) => request(`/team/purchases/${id}/status`, { method: 'POST', token, body: { status } }),
    deletePurchase: (token, id) => request(`/team/purchases/${id}`, { method: 'DELETE', token }),
    budgets: (token, opts) => request('/team/budgets', { token, ...opts }),
    addBudget: (token, body) => request('/team/budgets', { method: 'POST', token, body }),
    updateBudget: (token, id, body) => request(`/team/budgets/${id}`, { method: 'PATCH', token, body }),
    deleteBudget: (token, id) => request(`/team/budgets/${id}`, { method: 'DELETE', token }),

    ideas: (token, opts) => request('/team/ideas', { token, ...opts }),
    addIdea: (token, body) => request('/team/ideas', { method: 'POST', token, body }),
    updateIdea: (token, id, body) => request(`/team/ideas/${id}`, { method: 'PATCH', token, body }),
    deleteIdea: (token, id) => request(`/team/ideas/${id}`, { method: 'DELETE', token }),
    voteIdea: (token, id) => request(`/team/ideas/${id}/vote`, { method: 'POST', token }),
    ideaToTask: (token, id) => request(`/team/ideas/${id}/to-task`, { method: 'POST', token }),

    calendar: (token, from, to, opts) => request(`/team/calendar?from=${from}&to=${to}`, { token, ...opts }),
    addEvent: (token, body) => request('/team/events', { method: 'POST', token, body }),
    updateEvent: (token, id, body) => request(`/team/events/${id}`, { method: 'PATCH', token, body }),
    deleteEvent: (token, id) => request(`/team/events/${id}`, { method: 'DELETE', token }),
  },
  admin: {
    news: (token) => request('/admin/news', { token }),
    createNews: (token, body) => request('/admin/news', { method: 'POST', token, body }),
    updateNews: (token, id, body) => request(`/admin/news/${id}`, { method: 'PATCH', token, body }),
    deleteNews: (token, id) => request(`/admin/news/${id}`, { method: 'DELETE', token }),
    messages: (token, status) => request(`/admin/messages${status ? `?status=${status}` : ''}`, { token }),
    updateMessage: (token, id, status) => request(`/admin/messages/${id}`, { method: 'PATCH', token, body: { status } }),
    deleteMessage: (token, id) => request(`/admin/messages/${id}`, { method: 'DELETE', token }),
    dataSubject: (token, email) => request(`/admin/data-subject?email=${encodeURIComponent(email)}`, { token }),
    eraseDataSubject: (token, email) =>
      request(`/admin/data-subject?email=${encodeURIComponent(email)}`, { method: 'DELETE', token }),
    fabrication: {
      list: (token, params = {}) => {
        const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
        return request(`/admin/fabrication/requests${query ? `?${query}` : ''}`, { token });
      },
      get: (token, id) => request(`/admin/fabrication/requests/${id}`, { token }),
      checkPayments: (token, id) => request(`/admin/fabrication/requests/${id}/payments/check`, { method: 'POST', token }),
      quote: (token, id, body) => request(`/admin/fabrication/requests/${id}/quote`, { method: 'POST', token, body }),
      setStatus: (token, id, status, message) =>
        request(`/admin/fabrication/requests/${id}/status`, { method: 'POST', token, body: { status, message } }),
      addNote: (token, id, note) => request(`/admin/fabrication/requests/${id}/notes`, { method: 'POST', token, body: { note } }),
      remove: (token, id) => request(`/admin/fabrication/requests/${id}`, { method: 'DELETE', token }),
    },
  },
};
