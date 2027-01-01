/* T1: read-only Todoist API v1 transport. No app state, storage or reward writes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LifeRPGTodoistRead = api;
})(globalThis, function () {
  'use strict';
  const API = 'https://api.todoist.com/api/v1';
  const TOKEN = 'https://api.todoist.com/oauth/access_token';
  const SCOPE = 'data:read';
  const id = v => typeof v === 'string' && /^[a-zA-Z0-9_-]+$/.test(v) ? v :
    Number.isSafeInteger(v) && v >= 0 ? String(v) : null;
  const stamp = v => typeof v === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
  const scopes = v => String(v || '').split(/[\s,]+/).filter(Boolean);
  function checkedToken(response) {
    const s = scopes(response?.scope);
    if (s.length !== 1 || s[0] !== SCOPE || !response?.access_token ||
        typeof response.access_token !== 'string' || /\s/.test(response.access_token) ||
        String(response.token_type).toLowerCase() !== 'bearer') {
      throw new Error('Todoist: explicit read-only OAuth authorization required');
    }
    return response.access_token;
  }
  function secureURL(value) {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.hash) throw new Error('HTTPS OAuth URL required');
    return u.href;
  }
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function beginAuthorization({ clientId, redirectUri }) {
    clientId = secureURL(clientId); redirectUri = secureURL(redirectUri);
    const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
    const state = hex(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const url = new URL('https://app.todoist.com/oauth/authorize');
    url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, scope: SCOPE,
      response_type: 'code', state, code_challenge: challenge, code_challenge_method: 'S256' });
    return { url: url.href, attempt: { clientId, redirectUri, verifier, state, createdAt: Date.now() } };
  }
  async function finishAuthorization({ attempt, callbackUrl, fetchImpl = globalThis.fetch }) {
    const callback = new URL(callbackUrl), expected = new URL(attempt?.redirectUri);
    if (callback.origin !== expected.origin || callback.pathname !== expected.pathname ||
        !attempt.state || callback.searchParams.get('state') !== attempt.state ||
        Date.now() - attempt.createdAt > 600000 || Date.now() < attempt.createdAt ||
        !/^[a-f0-9]{64}$/.test(attempt.verifier) || callback.searchParams.has('error') ||
        !callback.searchParams.get('code')) throw new Error('Invalid or expired Todoist authorization');
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: secureURL(attempt.clientId),
      redirect_uri: secureURL(attempt.redirectUri), code: callback.searchParams.get('code'), code_verifier: attempt.verifier });
    const res = await fetchImpl(TOKEN, { method: 'POST', body, credentials: 'omit', cache: 'no-store', redirect: 'error' });
    if (!res.ok) throw new Error('Todoist OAuth HTTP ' + res.status);
    const payload = await res.json();
    checkedToken(payload);
    return payload; // caller keeps token in memory; no persistence here
  }
  // Activity IDs are 128-bit integers in some API responses. Parse from the
  // raw JSON before JSON.parse can round them; leave quoted content untouched.
  function parseActivityJSON(raw) {
    return JSON.parse(raw.replace(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g, token =>
      /^-?\d+$/.test(token) && !Number.isSafeInteger(Number(token)) ? JSON.stringify(token) : token));
  }
  function normalizeActivity(row, accountId) {
    if (row?.object_type !== 'item' || !['completed', 'uncompleted'].includes(row.event_type)) return null;
    // Todoist documents null initiator as own activity. Missing identity is not proof.
    if (!Object.hasOwn(row, 'initiator_id') || (row.initiator_id !== null && id(row.initiator_id) !== accountId)) return null;
    const eventId = id(row.id), taskId = id(row.object_id), at = stamp(row.event_date);
    if (!eventId || !taskId || !at || !id(accountId)) throw new Error('Invalid Todoist activity identity (' + [!eventId && 'event id', !taskId && 'task id', !at && 'timestamp', !id(accountId) && 'account id'].filter(Boolean).join(', ') + ')');
    const extra = row.extra_data || {};
    return { eventId: 'todoist:' + accountId + ':activity:' + eventId, taskId, at,
      kind: row.event_type, projectId: id(row.parent_project_id),
      content: typeof extra.content === 'string' ? extra.content.slice(0, 120) : null };
  }
  function createClient({ authorization, fetchImpl = globalThis.fetch, maxPages = 200 }) {
    const token = checkedToken(authorization);
    if (!Number.isSafeInteger(maxPages) || maxPages < 1) throw new Error('Invalid page limit');
    async function request(path, query, body) {
      const url = new URL(API + path);
      if (query) url.search = new URLSearchParams(query);
      // The sole POST is a fixed read-resources Sync request; no commands accepted.
      const res = await fetchImpl(url.href, { method: body ? 'POST' : 'GET', body,
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', redirect: 'error', credentials: 'omit' });
      if (!res.ok) {
        const err = new Error('Todoist API HTTP ' + res.status);
        err.status = res.status;
        err.retryAfter = res.headers?.get('Retry-After') || null;
        throw err;
      }
      return path === '/activities' ? parseActivityJSON(await res.text()) : res.json();
    }
    async function pages(path, query, field = 'results') {
      const rows = [], seen = new Set();
      let cursor = null;
      for (let i = 0; i < maxPages; i++) {
        const page = await request(path, { ...query, limit: '100', ...(cursor ? { cursor } : {}) });
        if (!Array.isArray(page?.[field]) || !Object.hasOwn(page, 'next_cursor')) throw new Error('Invalid Todoist page');
        rows.push(...page[field]);
        if (page.next_cursor === null) return rows;
        if (typeof page.next_cursor !== 'string' || !page.next_cursor || seen.has(page.next_cursor)) throw new Error('Invalid Todoist cursor');
        cursor = page.next_cursor; seen.add(cursor);
      }
      throw new Error('Todoist page limit reached; no complete batch');
    }
    async function account() {
      const info = await request('/sync', null, new URLSearchParams({ sync_token: '*', resource_types: '["user","user_plan_limits"]' }));
      const accountId = id(info?.user?.id);
      if (!accountId) throw new Error('Unknown Todoist account');
      const plan = info.user_plan_limits?.current;
      return { accountId, activityLog: plan?.activity_log ?? null, activityLogDays: plan?.activity_log_limit ?? null };
    }
    async function activities({ since, until, expectedAccountId }) {
      const from = stamp(since), to = stamp(until);
      if (!from || !to || from >= to) throw new Error('Invalid Todoist activity range');
      const info = await account();
      if (expectedAccountId && info.accountId !== expectedAccountId) throw new Error('Todoist account changed');
      if (info.activityLog === false) throw new Error('Todoist activity log unavailable');
      if (Number.isInteger(info.activityLogDays) && info.activityLogDays >= 0 &&
          Date.parse(from) < Date.now() - info.activityLogDays * 86400000) throw new Error('Todoist activity history gap');
      const rows = await pages('/activities', { object_event_types: '["item:completed","item:uncompleted"]', date_from: from, date_to: to });
      const unique = new Map();
      for (const row of rows) {
        const event = normalizeActivity(row, info.accountId);
        if (!event || event.at < from || event.at >= to) continue;
        const prior = unique.get(event.eventId);
        if (prior && JSON.stringify(prior) !== JSON.stringify(event)) throw new Error('Conflicting Todoist activity identity');
        unique.set(event.eventId, event);
      }
      return { ...info, since: from, until: to, events: Array.from(unique.values()).sort((a,b) => a.at.localeCompare(b.at) || a.eventId.localeCompare(b.eventId)) };
    }
    function task(taskId) {
      const valid = id(taskId);
      if (!valid) throw new Error('Invalid Todoist task id');
      return request('/tasks/' + encodeURIComponent(valid));
    }
    function completedTasks({since,until}) {
      const from=stamp(since),to=stamp(until);
      if(!from||!to||from>=to||Date.parse(to)-Date.parse(from)>89*86400000)throw new Error('Invalid completed-task range');
      return pages('/tasks/completed/by_completion_date',{since:from,until:to},'items');
    }
    return Object.freeze({ account, activities, task, completedTasks, projects: () => pages('/projects', {}) });
  }
  return Object.freeze({ beginAuthorization, finishAuthorization, createClient, normalizeActivity });
});
