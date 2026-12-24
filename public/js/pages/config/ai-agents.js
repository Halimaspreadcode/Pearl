// ══════════════════════════════════════════════════════════════
// IA CONNECTÉES (Paramètres › Sécurité et accès)
//
// L'administrateur donne à une IA d'entreprise (Copilot, Claude, agent
// maison) un accès à part : un nom, des droits par domaine, des sites, un
// jeton montré une seule fois. Plus bas : comment la brancher (API ou
// MCP) et tout ce que les IA ont fait, avec l'état avant et après.
// Serveur : routes/api-v1.js, platform/ai-agents.js, services/ai-ops.js.
// ══════════════════════════════════════════════════════════════
const _ia = { data: null, edit: null, token: null, filter: '', log: null };

const IA_LEVELS = [['none', 'Aucun'], ['read', 'Lire'], ['write', 'Modifier']];
const IA_ACTIONS = {
  'team.created': 'Équipe créée', 'team.updated': 'Équipe modifiée', 'team.deleted': 'Équipe supprimée', 'teams.updated': 'Équipes modifiées',
  'person.added': 'Personne ajoutée', 'person.updated': 'Personne modifiée',
  'member.updated': 'Membre modifié', 'invite.sent': 'Invitation envoyée',
  'metric.created': 'Indicateur créé', 'metric.updated': 'Indicateur modifié', 'metric.entries': 'Valeurs saisies', 'metric.deleted': 'Indicateur supprimé',
  'org.modules': 'Modules modifiés',
  'ai.created': 'Accès IA créé', 'ai.updated': 'Droits IA modifiés', 'ai.revoked': 'Accès IA révoqué',
};
const _iaT = s => (window.pearTr ? window.pearTr(s) : s);
const _iaE = v => (typeof esc === 'function' ? esc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const _iaDate = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(window.PEAR_LANG === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const _iaDay = iso => (iso ? new Date(iso).toLocaleDateString(window.PEAR_LANG === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

async function _iaFetch(url, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(typeof AdminSession !== 'undefined' ? AdminSession.headers() : {}) };
  const r = await fetch(`${typeof API !== 'undefined' ? API : ''}${url}`, { credentials: 'same-origin', ...opts, headers });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}

async function renderAiAgents() {
  const root = document.getElementById('ia-root');
  if (!root) return;
  if (!_ia.data) root.innerHTML = `<div class="org-card"><div class="org-empty">…</div></div>`;
  try {
    const [data, log] = await Promise.all([_iaFetch('/api/ai-agents'), _iaFetch('/api/ai-agents/activity?limit=200')]);
    _ia.data = data; _ia.log = log;
  } catch (e) {
    root.innerHTML = `<div class="org-card"><div class="org-empty">${_iaE(e.message)}</div></div>`;
    return;
  }
  _iaPaint();
}

function _iaPaint() {
  const root = document.getElementById('ia-root');
  if (!root || !_ia.data) return;
  root.innerHTML = _iaTokenCard() + _iaListCard() + _iaFormCard() + _iaConnectCard() + _iaLogCard();
}

// ── Jeton tout juste créé ──
function _iaTokenCard() {
  if (!_ia.token) return '';
  const { agent, token } = _ia.token;
  return `<div class="org-card ia-token">
    <h3>${_iaE(_iaT('Jeton de'))} ${_iaE(agent.name)}</h3>
    <p class="org-sub">${_iaE(_iaT("Copiez-le maintenant et donnez-le à l'IA : il ne sera plus jamais affiché. Perdu, il suffit de révoquer cet accès et d'en créer un autre."))}</p>
    <div class="org-link"><input class="form-control" id="ia-token-val" readonly value="${_iaE(token)}" onclick="this.select()">
      <button class="btn btn-primary btn-sm" type="button" onclick="_iaCopy('ia-token-val', this)">${_iaE(_iaT('Copier'))}</button></div>
    <div class="org-actions" style="justify-content:flex-start;margin-top:12px">
      <button class="btn btn-ghost btn-sm" type="button" onclick="_ia.token=null;_iaPaint()">${_iaE(_iaT("C'est noté"))}</button></div>
  </div>`;
}

// ── Accès existants ──
function _iaScopesHtml(s) {
  const D = _ia.data.domains;
  const parts = Object.keys(D).filter(d => s[d] && s[d] !== 'none')
    .map(d => `<span class="org-role ia-scope ${s[d]}" title="${_iaE(_iaT(D[d].desc))}">${_iaE(_iaT(D[d].label))} · ${_iaE(_iaT(s[d] === 'write' ? 'modifier' : 'lire'))}</span>`);
  return parts.join('') || '—';
}
function _iaSitesTxt(sites) {
  if (!sites || sites.includes('ALL')) return _iaT('Tous les sites');
  const by = new Map((_ia.data.sites || []).map(s => [s.code, s.name]));
  return sites.map(c => by.get(c) || c).join(', ');
}
function _iaListCard() {
  const list = _ia.data.agents || [];
  const actifs = list.filter(a => a.status === 'active');
  const anciens = list.filter(a => a.status !== 'active').slice(0, 10);
  const st = a => ({ active: _iaT('Actif'), revoked: _iaT('Révoqué'), expired: _iaT('Expiré') }[a.status]);
  const row = a => `<div class="ia-row${a.status !== 'active' ? ' ia-off' : ''}">
      <div class="org-person"><span class="org-avatar">${_iaE(a.name.slice(0, 2).toUpperCase())}</span><div>${_iaE(a.name)}<small>${_iaE(a.description || a.token_hint || '')}</small></div></div>
      <div>${_iaScopesHtml(a.scopes || {})}</div>
      <div><small>${_iaE(_iaT('Sites'))}</small>${_iaE(_iaSitesTxt(a.sites))}</div>
      <div><small>${_iaE(_iaT('Dernière utilisation'))}</small>${_iaE(a.last_used_at ? _iaDate(a.last_used_at) : _iaT('Jamais'))}</div>
      <div><small>${_iaE(_iaT(a.status === 'active' ? 'Expire le' : 'Statut'))}</small>${a.status === 'active' ? _iaE(_iaDay(a.expires_at)) : `<span class="org-role">${_iaE(st(a))}</span>`}</div>
      <div class="org-actions">${a.status === 'active' ? `
        <button class="btn btn-ghost btn-sm" type="button" onclick="_iaEdit('${_iaE(a.id)}')">${_iaE(_iaT('Modifier'))}</button>
        <button class="btn btn-ghost btn-sm ia-danger" type="button" onclick="_iaRevoke('${_iaE(a.id)}')">${_iaE(_iaT("Couper l'accès"))}</button>` : ''}</div>
    </div>`;
  return `<div class="org-card">
    <h3>${_iaE(_iaT('IA connectées'))}</h3>
    <p class="org-sub">${_iaE(_iaT("Chaque IA a son jeton et ses droits. Couper l'accès prend effet tout de suite."))}</p>
    ${actifs.length || anciens.length ? `<div class="ia-rows">${[...actifs, ...anciens].map(row).join('')}</div>`
      : `<div class="org-empty">${_iaE(_iaT("Aucune IA connectée pour l'instant. Ajoutez-en une ci-dessous."))}</div>`}
  </div>`;
}

// ── Ajouter ou modifier ──
function _iaFormCard() {
  const D = _ia.data.domains;
  const a = _ia.edit ? (_ia.data.agents || []).find(x => x.id === _ia.edit) : null;
  const scopes = a ? a.scopes : { teams: 'read', members: 'none', metrics: 'read', modules: 'none' };
  const sites = a ? a.sites : ['ALL'];
  const all = sites.includes('ALL');
  const lvl = d => `<div class="org-seg ia-lvl" data-d="${d}">${IA_LEVELS.map(([v, l]) =>
    `<button type="button" class="${scopes[d] === v ? 'on' : ''}" data-v="${v}" onclick="_iaLvl(this)">${_iaE(_iaT(l))}</button>`).join('')}</div>`;
  return `<div class="org-card" id="ia-form">
    <h3>${_iaE(_iaT(a ? `Modifier ${a.name}` : 'Ajouter une IA'))}</h3>
    <p class="org-sub">${_iaE(_iaT("Donnez-lui seulement ce dont elle a besoin. Quels que soient ses droits, une IA ne supprime ni personne, ni membre, ni indicateur, ne touche pas aux propriétaires et administrateurs, et ne lit pas les absences."))}</p>
    <div class="org-row" style="margin-bottom:14px">
      <label style="flex:1;min-width:200px">${_iaE(_iaT('Nom'))}<input class="form-control" id="ia-name" maxlength="60" placeholder="${_iaE(_iaT('Ex. Copilot RH'))}" value="${_iaE(a ? a.name : '')}"></label>
      <label style="flex:2;min-width:240px">${_iaE(_iaT('À quoi elle sert'))}<input class="form-control" id="ia-desc" maxlength="200" placeholder="${_iaE(_iaT("Ex. L'assistant RH du groupe, qui tient les équipes à jour"))}" value="${_iaE(a ? a.description : '')}"></label>
    </div>
    <div class="ia-domains">${Object.keys(D).map(d => `<div class="ia-domain"><div><b>${_iaE(_iaT(D[d].label))}</b><small>${_iaE(_iaT(D[d].desc))}</small></div>${lvl(d)}</div>`).join('')}</div>
    <div class="ia-sites">
      <b>${_iaE(_iaT('Sites'))}</b>
      <label class="ia-check"><input type="checkbox" id="ia-site-all" ${all ? 'checked' : ''} onchange="document.querySelectorAll('.ia-site').forEach(c=>{c.disabled=this.checked})"> ${_iaE(_iaT('Tous les sites'))}</label>
      ${(_ia.data.sites || []).map(s => `<label class="ia-check"><input type="checkbox" class="ia-site" value="${_iaE(s.code)}" ${!all && sites.includes(s.code) ? 'checked' : ''} ${all ? 'disabled' : ''}> ${_iaE(s.name)}</label>`).join('')}
    </div>
    <div class="org-row" style="margin-top:14px;justify-content:space-between;align-items:center">
      ${a ? `<span class="org-note" style="margin:0">${_iaE(_iaT('Le jeton ne change pas.'))}</span>` : `<label>${_iaE(_iaT('Le jeton expire dans'))}
        <select class="form-control" id="ia-exp">${(_ia.data.expiry_days || [90]).map(n => `<option value="${n}" ${n === 90 ? 'selected' : ''}>${n === 365 ? _iaE(_iaT('1 an')) : `${n} ${_iaE(_iaT('jours'))}`}</option>`).join('')}</select></label>`}
      <div class="org-actions">
        ${a ? `<button class="btn btn-ghost" type="button" onclick="_ia.edit=null;_iaPaint()">${_iaE(_iaT('Annuler'))}</button>` : ''}
        <button class="btn btn-primary" type="button" id="ia-save" onclick="_iaSave()">${_iaE(_iaT(a ? 'Enregistrer' : "Créer l'accès"))}</button>
      </div>
    </div>
    <div class="org-note warn" id="ia-err" hidden></div>
  </div>`;
}
function _iaLvl(btn) {
  btn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
}
function _iaEdit(id) {
  _ia.edit = id; _ia.token = null; _iaPaint();
  document.getElementById('ia-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function _iaSave() {
  const errBox = document.getElementById('ia-err');
  const btn = document.getElementById('ia-save');
  const scopes = {};
  document.querySelectorAll('.ia-lvl').forEach(g => { scopes[g.dataset.d] = (g.querySelector('button.on') || {}).dataset?.v || 'none'; });
  const sites = document.getElementById('ia-site-all').checked ? ['ALL'] : [...document.querySelectorAll('.ia-site:checked')].map(c => c.value);
  const body = { name: document.getElementById('ia-name').value, description: document.getElementById('ia-desc').value, scopes, sites };
  const exp = document.getElementById('ia-exp');
  if (exp) body.expires_in_days = Number(exp.value);
  btn.disabled = true; errBox.hidden = true;
  try {
    if (_ia.edit) {
      await _iaFetch(`/api/ai-agents/${encodeURIComponent(_ia.edit)}`, { method: 'PATCH', body: JSON.stringify(body) });
      _ia.edit = null;
    } else {
      _ia.token = await _iaFetch('/api/ai-agents', { method: 'POST', body: JSON.stringify(body) });
    }
    await renderAiAgents();
    if (_ia.token) document.querySelector('.ia-token')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    errBox.textContent = e.message; errBox.hidden = false; btn.disabled = false;
  }
}
async function _iaRevoke(id) {
  const a = (_ia.data.agents || []).find(x => x.id === id);
  if (!a || !confirm(`${_iaT("Couper l'accès de")} ${a.name} ? ${_iaT('Son jeton cessera de fonctionner tout de suite.')}`)) return;
  try { await _iaFetch(`/api/ai-agents/${encodeURIComponent(id)}`, { method: 'DELETE' }); if (_ia.edit === id) _ia.edit = null; await renderAiAgents(); }
  catch (e) { alert(e.message); }
}

// ── Brancher une IA ──
function _iaConnectCard() {
  const d = _ia.data;
  const mcp = JSON.stringify({ mcpServers: { pear: { type: 'http', url: d.mcp_url, headers: { Authorization: 'Bearer <jeton>' } } } }, null, 2);
  const curl = `curl ${d.api_url}/teams \\\n  -H "Authorization: Bearer <jeton>"`;
  return `<div class="org-card">
    <h3>${_iaE(_iaT('Brancher une IA'))}</h3>
    <p class="org-sub">${_iaE(_iaT("Deux façons, avec le même jeton. Le serveur MCP convient à Copilot, Claude et la plupart des agents ; l'API sert aux intégrations sur mesure."))}</p>
    <div class="ia-connect">
      <div><b>${_iaE(_iaT('Serveur MCP'))}</b>
        <div class="org-link"><input class="form-control" id="ia-mcp-url" readonly value="${_iaE(d.mcp_url)}"><button class="btn btn-ghost btn-sm" type="button" onclick="_iaCopy('ia-mcp-url', this)">${_iaE(_iaT('Copier'))}</button></div>
        <pre class="ia-code">${_iaE(mcp)}</pre></div>
      <div><b>${_iaE(_iaT('API'))}</b>
        <div class="org-link"><input class="form-control" id="ia-api-url" readonly value="${_iaE(d.api_url)}"><button class="btn btn-ghost btn-sm" type="button" onclick="_iaCopy('ia-api-url', this)">${_iaE(_iaT('Copier'))}</button></div>
        <pre class="ia-code">${_iaE(curl)}</pre>
        <p class="org-note">${_iaE(_iaT('GET /api/v1 liste les opérations que le jeton permet.'))}</p></div>
    </div>
  </div>`;
}
async function _iaCopy(id, btn) {
  const inp = document.getElementById(id);
  try { await navigator.clipboard.writeText(inp.value); } catch (_) { inp.select(); document.execCommand && document.execCommand('copy'); }
  const t = btn.textContent; btn.textContent = _iaT('Copié'); setTimeout(() => { btn.textContent = t; }, 1500);
}

// ── Activité des IA ──
const IA_KEYS = { label: 'nom', name: 'nom', target: 'cible', unit: 'unité', freq: 'fréquence', source: 'source', site: 'site', sites: 'sites',
  members: 'membres', teams: 'équipes', role: 'rôle', person_name: 'nom affiché', email: 'email', format: 'format', agg: 'calcul', better: 'sens', saisie_par: 'saisi par', collecte: 'relevé', scopes: 'droits' };
const _iaK = k => _iaT(IA_KEYS[k] || k);
const _iaEmpty = x => x == null || x === '' || (Array.isArray(x) && !x.length);
function _iaShort(v) {
  if (v == null) return '—';
  if (Array.isArray(v)) return v.map(x => (x && typeof x === 'object' ? (x.name || x.label || (x.date && `${x.date} : ${x.value}`) || JSON.stringify(x)) : x)).join(', ') || '—';
  if (typeof v === 'object') return Object.entries(v).filter(([k, x]) => IA_KEYS[k] && !_iaEmpty(x)).map(([k, x]) => `${_iaK(k)} : ${typeof x === 'object' ? _iaShort(x) : x}`).join(' · ');
  return String(v);
}
function _iaDiff(b, a) {
  if (b && a && typeof b === 'object' && typeof a === 'object' && !Array.isArray(b) && !Array.isArray(a)) {
    const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter(k => !['id', 'entries', 'recent_entries', 'created_at', 'entries_count'].includes(k));
    const ch = keys.filter(k => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
    return ch.map(k => `${_iaK(k)} : ${_iaShort(b[k])} → ${_iaShort(a[k])}`).join(' · ');
  }
  return `${_iaShort(b)} → ${_iaShort(a)}`;
}
function _iaDetail(e) {
  const d = e.details || {};
  const what = d.name || d.label || (d.emails || []).join(', ') || d.email || '';
  let diff = '';
  if (d.before !== undefined && d.after !== undefined) diff = _iaDiff(d.before, d.after);
  else if (d.after !== undefined) diff = _iaShort(d.after);
  else if (d.before !== undefined) diff = `${_iaT('avant')} : ${_iaShort(d.before)}`;
  return { what, diff };
}
function _iaLogCard() {
  const agents = _ia.data.agents || [];
  const list = (_ia.log || []).filter(e => !_ia.filter || e.agent_id === _ia.filter || (e.details && e.details.id === _ia.filter));
  return `<div class="org-card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
      <div><h3>${_iaE(_iaT('Activité des IA'))}</h3><p class="org-sub" style="margin:0">${_iaE(_iaT("Ce que chaque IA a changé, avec l'avant et l'après, et qui a ouvert ou coupé les accès."))}</p></div>
      ${agents.length ? `<select class="form-control" style="max-width:220px" onchange="_ia.filter=this.value;_iaPaint()">
        <option value="">${_iaE(_iaT('Toutes les IA'))}</option>${agents.map(a => `<option value="${_iaE(a.id)}" ${_ia.filter === a.id ? 'selected' : ''}>${_iaE(a.name)}</option>`).join('')}</select>` : ''}
    </div>
    ${list.length ? `<ul class="org-log ia-log">${list.map(e => {
      const { what, diff } = _iaDetail(e);
      return `<li><time>${_iaE(_iaDate(e.at))}</time><div><span class="who">${_iaE(e.actor)}</span>${e.via === 'mcp' ? ' <span class="org-role">MCP</span>' : ''}
        <span class="what">· ${_iaE(_iaT(IA_ACTIONS[e.action] || e.action))}${what ? ` · ${_iaE(what)}` : ''}</span>
        ${diff ? `<div class="ia-diff">${_iaE(diff)}</div>` : ''}</div></li>`;
    }).join('')}</ul>` : `<div class="org-empty">${_iaE(_iaT("Rien pour l'instant."))}</div>`}
  </div>`;
}
