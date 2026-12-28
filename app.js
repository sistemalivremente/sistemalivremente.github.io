/* Espaço LivreMente - telas */
(function () {
  'use strict';
  const cfg = window.LM_CONFIG, LM = window.LM;
  const root = document.getElementById('root');
  const PRAZO = () => Number(cfg.PRAZO_EVOLUCAO || 1);   // dias depois da sessão; 1 = até 23:59 do dia seguinte

  const STAFF_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
  const THER_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/spreadsheets';

  const S = { user: null, role: null, G: null, view: '', date: LM.today(), patients: null, items: [], evo: null, evoSel: '', evoTab: 'evo', badge: 0, clinic: null };
  /* link de evolução pendente (mandado pro terapeuta): ?evo=<id da sessão> */
  function readEvoLink() { try { const q = new URLSearchParams(location.search); const v = q.get('evo'); if (v) { S.evoLink = v; history.replaceState(null, '', location.pathname); } } catch (e) { /* segue */ } }
  readEvoLink();
  let token = null, tokenExp = 0, scopes = '', hint = '', tipo = '';
  /* Sessão desta aba: atualizar a página não pede login de novo. Some ao fechar a aba ou clicar em Sair. */
  const SES = 'lm_sessao';
  function guardaSessao() {
    if (!token || !S.user) return;
    try { sessionStorage.setItem(SES, JSON.stringify({ token, exp: tokenExp, tipo, email: S.user.email, nome: S.user.name, data: S.date })); } catch (e) { /* sem storage */ }
  }
  function leSessao() { try { const x = JSON.parse(sessionStorage.getItem(SES) || 'null'); return x && x.token && x.email && x.tipo ? x : null; } catch (e) { return null; } }
  function apagaSessao() { try { sessionStorage.removeItem(SES); } catch (e) { /* sem storage */ } }

  /* ---------- utilidades ---------- */
  const VER = window.LM_VERSAO || { numero: '?', data: '' };
  const verTxt = () => `Versão ${VER.numero}${VER.data ? ' · atualizada em ' + VER.data : ''}`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const dow = d => { const [y, m, dd] = d.split('-'); return new Date(Date.UTC(+y, +m - 1, +dd)).getUTCDay(); };
  const fmtDate = d => { const [y, m, dd] = d.split('-'); return `${WD[dow(d)]}, ${dd}/${m}/${y}`; };
  const br = d => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return dd ? `${dd}/${m}/${y}` : d; };
  const hhmm = iso => LM.localParts(LM.msOf(iso)).time;
  const hhmmMs = ms => LM.localParts(ms).time;
  const dateOf = iso => LM.localParts(LM.msOf(iso)).date;
  function age(nasc) {
    if (!nasc) return '';
    const [y, m, d] = nasc.split('-').map(Number), [ty, tm, td] = LM.today().split('-').map(Number);
    let a = ty - y; if (tm < m || (tm === m && td < d)) a--;
    if (isNaN(a) || a < 0) return '';
    return a === 0 ? 'menos de 1 ano' : a + (a === 1 ? ' ano' : ' anos');
  }
  const initials = n => String(n || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
  const roomIdx = key => LM.ROOMS.findIndex(r => r.key === key);
  const roomLabel = key => (LM.ROOMS.find(r => r.key === key) || {}).label || '';
  const me = () => LM.normEmail(S.user.email);
  const isAdmin = () => S.role && S.role.mode === 'staff' && (S.role.perfil === 'admin' || LM.isOwner(cfg, S.user.email));
  const canManage = () => S.role && S.role.mode === 'staff' && LM.canManage(cfg, S.role.staff, S.user.email);
  const canFinUI = () => isAdmin() || (S.role && S.role.perfil === 'gerente');
  const atendem = () => (S.role.staff || []).filter(s => s.ativo && s.atende && s.calId).sort(LM.byName);
  function pagChip(p, info) {
    const k = typeof p === 'string' ? p : p.pagamento;
    const extra = typeof p === 'string' ? info : (k === 'plano' ? p.convenio : k === 'pacote' ? (p.pacote_sessoes ? p.pacote_sessoes + ' sessões' : '') : '');
    if (!k) return '';
    const cls = { particular: 'green', plano: '', pacote: 'violet' }[k];
    return `<span class="chip ${cls}">${esc(LM.PAGAMENTO[k] || k)}${extra ? ': ' + esc(extra) : ''}</span>`;
  }

  const ICON = {
    agenda: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 3v3M16 3v3"/>',
    pacientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.7.8 2.8 2.5 3 5.2"/>',
    evolucoes: '<rect x="5" y="3.5" width="14" height="18" rx="2"/><path d="M9 3.5V2.5h6v1M8.5 9h7M8.5 13h7M8.5 17h4"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
    confirmacoes: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    equipe: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.7-4 3.6-6 7-6s6.3 2 7 6"/>',
    salas: '<path d="M4 21V4.5A1.5 1.5 0 0 1 5.5 3h9A1.5 1.5 0 0 1 16 4.5V21M2.5 21h19M12 12.5v.01M16 8h2.5a1.5 1.5 0 0 1 1.5 1.5V21"/>',
    minha: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 3v3M16 3v3M8 14h3"/>',
    sair: '<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 16l4-4-4-4M14 12H4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    financeiro: '<rect x="2.5" y="6" width="19" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.6"/><path d="M6 9.5h.01M18 15.5h.01"/>'
  };
  const ic = k => `<svg class="i" viewBox="0 0 24 24">${ICON[k] || ''}</svg>`;

  /* ---------- avisos ---------- */
  let toastTimer;
  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' err' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), bad ? Math.max(7000, msg.length * 70) : 3500);
  }
  function fail(e) {
    console.error(e);
    if (e && e.session) { paintExpired(); return; }
    toast((e && e.message) || 'Algo deu errado.', true);
  }
  function paintExpired() {
    let b = document.getElementById('expired');
    if (!b) { b = document.createElement('div'); b.id = 'expired'; b.className = 'note warn'; b.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:40;margin:0;box-shadow:0 8px 24px rgba(0,0,0,.15);max-width:92vw'; document.body.appendChild(b); }
    b.innerHTML = 'Sua sessão com o Google expirou. <button class="btn small primary" data-act="relogin">Entrar de novo</button>';
  }

  /* ---------- login Google ---------- */
  function requestToken(prompt) {
    return new Promise((resolve, reject) => {
      if (!window.google || !google.accounts || !google.accounts.oauth2) return reject(new Error('Não consegui carregar o login do Google. Confira a internet e recarregue a página.'));
      const client = google.accounts.oauth2.initTokenClient({
        client_id: cfg.CLIENT_ID, scope: scopes, hint: hint || undefined,
        callback: r => {
          if (r.error) return reject(new Error(r.error === 'access_denied' ? 'Acesso negado. Se o e-mail estiver certo, peça ao administrador para liberar sua conta.' : (r.error_description || r.error)));
          token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in || 3600) - 90) * 1000;
          guardaSessao();
          resolve(token);
        },
        error_callback: e => reject(new Error(e && e.type === 'popup_closed' ? 'A janela de login foi fechada.' : 'Não foi possível entrar (' + ((e && e.type) || 'erro') + '). Libere pop-ups para este site e tente de novo.'))
      });
      client.requestAccessToken({ prompt });
    });
  }
  async function getToken(force) {
    if (!force && token && Date.now() < tokenExp) return token;
    try { return await requestToken(''); }
    catch (e) { const err = new Error('Sua sessão expirou. Toque em "Entrar de novo".'); err.session = true; throw err; }
  }

  async function login(kind) {
    tipo = kind; scopes = kind === 'staff' ? STAFF_SCOPES : THER_SCOPES; hint = '';
    try {
      await requestToken('select_account');
      history.replaceState(null, '');
      await entra('Entrando...');
    } catch (e) { apagaSessao(); renderLogin(e.message); }
  }
  /* Com o token na mão: confere quem é e o que pode ver (sempre de novo, direto no Google). */
  async function entra(txt) {
    busy(txt);
    S.G = LM.makeGoogle(getToken);
    const info = await S.G.userinfo();
    S.user = { email: info.email, name: info.name || info.email };
    hint = info.email;
    readEvoLink();
    S.role = await LM.detectRole(S.G, cfg, info.email);
    if (S.role.mode === 'terapeuta' && !S.role.person.nome) S.role.person.nome = S.user.name;
    guardaSessao();
    route();
  }
  function prepara(x) {
    tipo = x.tipo; scopes = tipo === 'staff' ? STAFF_SCOPES : THER_SCOPES; hint = x.email;
    if (/^\d{4}-\d{2}-\d{2}$/.test(x.data || '')) S.date = x.data;
  }
  /* Ao abrir a página: se a sessão da aba ainda vale, entra direto. */
  async function retoma() {
    const x = leSessao();
    if (!x) return renderLogin();
    prepara(x);
    if (Date.now() >= x.exp) return renderLogin();
    token = x.token; tokenExp = x.exp;
    try { await entra('Voltando pra onde você estava...'); }
    catch (e) {
      const cai = e && e.session;
      token = null; tokenExp = 0; S.user = null; S.role = null;
      if (cai) { try { x.exp = 0; sessionStorage.setItem(SES, JSON.stringify(x)); } catch (er) { /* sem storage */ } }
      renderLogin(cai ? '' : 'Não consegui carregar agora. Confira a internet e atualize a página. Seu login continua guardado.');
    }
  }
  /* Passou 1 hora: o Google exige um toque, mas sem escolher conta de novo. */
  async function continua() {
    const x = leSessao(); if (!x) return renderLogin();
    prepara(x);
    try { await requestToken(''); await entra('Entrando...'); }
    catch (e) { renderLogin(e.message); }
  }

  function logout() {
    try { if (token && window.google) google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* segue */ }
    apagaSessao(); try { history.replaceState(null, ''); } catch (e) { /* segue */ }
    token = null; tokenExp = 0; hint = ''; S.date = LM.today(); S.view = ''; S.user = null; S.role = null; S.G = null; S.patients = null; S.evo = null; S.badge = 0;
    const b = document.getElementById('expired'); if (b) b.remove();
    closeModal(); renderLogin();
  }

  /* ---------- estrutura ---------- */
  function busy(msg) { root.innerHTML = `<div class="login-wrap"><div class="card pad"><span class="spin"></span>${esc(msg || 'Carregando...')}</div></div>`; }

  function renderLogin(msg) {
    const x = leSessao();
    root.innerHTML = `<div class="login-wrap"><div class="login">
      <div class="brand"><div><img src="livremente-logo.png" alt=""><h1>Espaço LivreMente</h1><p>Agenda, pacientes e evoluções da clínica em um só lugar.</p></div>
        <div class="tag">Acesso restrito à equipe. Cada pessoa entra com a própria conta Google.</div></div>
      <div class="form"><h2>Entrar</h2><p>Escolha como você trabalha na clínica.</p>
        ${msg ? `<div class="note bad">${esc(msg)}</div>` : ''}
        ${x ? `<div class="stack" style="margin-bottom:10px"><button class="btn primary" data-act="login-continua">${ic('agenda')}<span class="t">Continuar<small>${esc(x.email)}</small></span></button></div>` : ''}
        <div class="stack">
          <button class="btn ${x ? '' : 'primary'}" data-act="login-staff">${ic('agenda')}<span class="t">Equipe da clínica<small>Administração, gerência e recepção</small></span></button>
          <button class="btn" data-act="login-ther">${ic('evolucoes')}<span class="t">Sou terapeuta<small>Minha agenda e evoluções</small></span></button>
        </div>
        <p class="fine" style="margin:18px 0 0">Use a conta Google que o administrador cadastrou.</p><div class="ver-login">${verTxt()}</div></div>
    </div></div>`;
  }

  function navItems() {
    if (!S.role) return [];
    if (S.role.mode === 'staff') {
      const n = [['agenda', 'Agenda'], ['confirmacoes', 'Confirmações'], ['pacientes', 'Pacientes']];
      if (isAdmin() || (S.role.person && S.role.person.atende)) n.push(['evolucoes', 'Evoluções']);
      if (isAdmin() || S.role.perfil === 'gerente') n.push(['financeiro', 'Financeiro'], ['equipe', 'Equipe']);
      return n;
    }
    if (S.role.mode === 'terapeuta') return [['minha', 'Minha agenda'], ['evolucoes', 'Evoluções'], ['salas', 'Salas livres']];
    return [];
  }
  function roleChip() {
    if (!S.role) return '';
    if (S.role.mode === 'staff') return LM.PROFILE_LABEL[S.role.perfil] || '';
    if (S.role.mode === 'terapeuta') return 'Terapeuta';
    return '';
  }
  function shell(inner) {
    const items = navItems();
    const badge = k => k === 'evolucoes' && S.badge ? `<span class="badge">${S.badge}</span>` : '';
    root.innerHTML = `<div class="app">
      <aside class="side">
        <div class="logo"><img src="livremente-logo.png" alt=""><div><b>Espaço LivreMente</b><span>Terapias</span></div></div>
        <nav>${items.map(([k, l]) => `<button class="${S.view === k ? 'on' : ''}" data-act="nav" data-v="${k}">${ic(k)}${l}${badge(k)}</button>`).join('')}</nav>
        <div class="me"><div><b>${esc(S.user.name)}</b><span>${esc(S.user.email)}</span></div>${roleChip() ? `<span class="chip">${esc(roleChip())}</span>` : ''}
          <button class="btn small" data-act="logout">${ic('sair')}Sair</button><div class="ver">${verTxt()}</div></div>
      </aside>
      <div>
        <div class="topm"><img src="livremente-logo.png" alt=""><b>LivreMente</b><span class="sp"></span>${roleChip() ? `<span class="chip">${esc(roleChip())}</span>` : ''}<button class="btn small ghost" data-act="logout" aria-label="Sair">${ic('sair')}</button></div>
        <main id="main">${inner}</main>
      </div>
    </div>
    ${items.length ? `<nav class="bnav">${items.map(([k, l]) => `<button class="${S.view === k ? 'on' : ''}" data-act="nav" data-v="${k}">${ic(k)}${l}${badge(k)}</button>`).join('')}</nav>` : ''}`;
  }
  const main = html => { const m = document.getElementById('main'); if (m) m.innerHTML = html + `<div class="ver-m">${verTxt()}</div>`; };
  const header = (title, sub, acts) => `<div class="ph"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><span class="sp"></span>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;

  function route() {
    const m = S.role.mode;
    if (m === 'setup') {
      S.view = 'setup';
      if (!LM.isOwner(cfg, S.user.email)) { shell(`<div class="card pad"><h3>Sistema ainda não configurado</h3><p>A configuração inicial precisa ser feita com a conta da clínica (${esc(cfg.CLINIC_ACCOUNT)}).</p></div>`); return; }
      return go('setup');
    }
    if (m === 'none') {
      S.view = '';
      shell(`<div class="card pad"><h3>Acesso não liberado</h3><p>O e-mail <b>${esc(S.user.email)}</b> não está na lista da clínica, ou o acesso foi desativado.</p><p class="fine">Se você é terapeuta, saia e use o botão "Sou terapeuta". Se continuar, peça ao administrador para conferir o seu e-mail.</p></div>`);
      return;
    }
    refreshBadge();
    if (S.evoLink && (m === 'terapeuta' || (S.role.person && S.role.person.atende))) { S.evoTab = 'evo'; go('evolucoes'); }
    else go((history.state && history.state.lmView) || (m === 'staff' ? 'agenda' : 'minha'));
    if (LM.isOwner(cfg, S.user.email)) LM.syncAccess(S.G, cfg, S.user.email).then(r => { if (S.view === 'equipe') viewEquipe(); }).catch(() => {});
  }
  function go(view, volta) {
    const ok = navItems().map(x => x[0]).concat(['setup']);
    if (S.role && S.role.mode !== 'setup' && !ok.includes(view)) view = (navItems()[0] || ['agenda'])[0];
    S.view = view;
    if (!volta) {
      const at = history.state && history.state.lmView;
      try { if (!at) history.replaceState({ lmView: view }, ''); else if (at !== view) history.pushState({ lmView: view }, ''); } catch (e) { /* segue */ }
    }
    shell('<div class="loading"><span class="spin"></span>Carregando...</div>');
    const run = { agenda: viewAgenda, pacientes: viewPacientes, equipe: viewEquipe, minha: viewMinha, salas: viewSalas, setup: viewSetup, evolucoes: viewEvolucoes, confirmacoes: viewConfirmacoes, financeiro: viewFinanceiro }[view];
    Promise.resolve(run()).catch(fail);
  }

  /* minhas evoluções atrasadas, para o número vermelho no menu */
  function myEvo() {
    if (!S.role) return null;
    if (S.role.mode === 'terapeuta') { const p = S.role.person; return { calId: S.role.calId, evoId: S.role.evoId, nome: p.nome || S.user.name, email: S.user.email, especialidade: p.especialidade || '', registro: p.registro || '' }; }
    const p = S.role.person;
    if (p && p.atende && p.calId && p.evoId) return { calId: p.calId, evoId: p.evoId, nome: p.nome, email: p.email, especialidade: p.especialidade, registro: p.registro };
    return null;
  }
  async function refreshBadge() {
    const m = myEvo(); if (!m) return;
    try {
      const r = await LM.pendingEvolutions(S.G, m.calId, m.evoId, { prazo: PRAZO() });
      S.badge = r.atrasadas;
      document.querySelectorAll('[data-v="evolucoes"]').forEach(b => {
        let x = b.querySelector('.badge');
        if (!S.badge) { if (x) x.remove(); return; }
        if (!x) { x = document.createElement('span'); x.className = 'badge'; b.appendChild(x); }
        x.textContent = S.badge;
      });
    } catch (e) { /* sem planilha ainda */ }
  }

  /* ---------- janelas ---------- */
  function modal(title, body, foot, opts) {
    closeModal();
    opts = opts || {};
    const o = document.createElement('div'); o.className = 'overlay'; o.id = 'ov';
    o.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}"><div class="mh"><h2>${title}${opts.sub ? `<div class="sub">${opts.sub}</div>` : ''}</h2><button class="btn icon small ghost" data-act="close" aria-label="Fechar">${ic('x')}</button></div>
      ${opts.form ? `<form data-submit="${opts.form}" novalidate>` : ''}<div class="mb">${body}</div>${foot ? `<div class="mf">${foot}</div>` : ''}${opts.form ? '</form>' : ''}</div>`;
    o.addEventListener('mousedown', e => { if (e.target === o) closeModal(); });
    document.body.appendChild(o);
    const f = o.querySelector('input:not([type=hidden]):not([readonly]),select,textarea');
    if (f && window.innerWidth > 900) f.focus();
  }
  /* tem coisa digitada e não salva na janela aberta? */
  const digitou = () => { const o = document.getElementById('ov'); return !!(o && o.dataset.sujo && o.querySelector('form[data-submit]')); };
  document.addEventListener('input', e => { const o = e.target.closest && e.target.closest('#ov'); if (o) o.dataset.sujo = '1'; });
  window.addEventListener('beforeunload', e => { if (digitou()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', guardaSessao);
  /* Botão voltar do navegador: fecha a janela aberta ou volta pra tela anterior, sem sair do sistema. */
  window.addEventListener('popstate', e => {
    if (!S.role) return;
    const v = e.state && e.state.lmView;
    if (document.getElementById('ov')) {
      if (!digitou() || confirm('Fechar sem salvar o que você digitou?')) closeModal();
      if (v !== S.view) history.pushState({ lmView: S.view }, '');
      return;
    }
    if (v && v !== S.view) go(v, true);
  });
  function closeModal() { const o = document.getElementById('ov'); if (o) o.remove(); }

  /* ---------- configuração inicial ---------- */
  function configText(out) {
    return '/* Gerado pelo sistema. Não tem senha nem segredo. */\nwindow.LM_CONFIG = ' + JSON.stringify({
      CLIENT_ID: cfg.CLIENT_ID, CLINIC_ACCOUNT: cfg.CLINIC_ACCOUNT, SHEET_ID: out.SHEET_ID, DIRECTORY: out.DIRECTORY, ROOMS: out.ROOMS, OPEN: cfg.OPEN || '08:00', CLOSE: cfg.CLOSE || '18:00'
    }, null, 2) + ';\n';
  }
  function viewSetup() {
    let saved = null, url = '';
    try { saved = localStorage.getItem('lm_setup_text'); url = localStorage.getItem('lm_setup_url') || ''; } catch (e) { /* sem storage */ }
    if (saved) return setupDone(saved, url);
    main(header('Configuração inicial', 'Roda uma vez só, com a conta da clínica.') + `<div class="card pad">
      <p>Esta etapa cria a planilha de cadastros, uma agenda do Google para cada sala e o diretório que leva cada terapeuta até a própria agenda.</p>
      <div class="note warn">Confira: você está entrando com <b>${esc(S.user.email)}</b>. Tem que ser a conta da clínica.</div>
      <button class="btn primary" data-act="run-setup">Configurar agora</button>
      <div id="setuplog" class="fine" style="margin-top:12px"></div></div>`);
  }
  async function runSetup(el) {
    el.disabled = true;
    const log = document.getElementById('setuplog');
    try {
      const out = await LM.setupClinic(S.G, S.user.email, step => { log.innerHTML = '<span class="spin"></span>' + esc(step) + '...'; });
      const text = configText(out);
      try { localStorage.setItem('lm_setup_text', text); localStorage.setItem('lm_setup_url', out.SHEET_URL || ''); } catch (e) { /* sem storage */ }
      setupDone(text, out.SHEET_URL);
    } catch (e) { el.disabled = false; log.textContent = ''; throw e; }
  }
  function setupDone(text, url) {
    main(header('Quase pronto') + `<div class="card pad">
      <div class="note ok">As agendas e a planilha foram criadas.</div>
      <p>Copie o bloco abaixo e use ele para <b>substituir todo o conteúdo</b> do arquivo <code>config.js</code> no GitHub.</p>
      <pre class="cfg" id="cfgtext">${esc(text)}</pre>
      <div class="toolbar"><button class="btn primary" data-act="copy-cfg">Copiar o bloco</button>${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Abrir a planilha</a>` : ''}</div>
      <p class="fine">Depois de salvar no GitHub, espere cerca de um minuto, recarregue a página e entre de novo. Não rode a configuração outra vez.</p></div>`);
  }

  /* ---------- agenda (equipe) ---------- */
  async function ensurePatients(force) {
    if (force || !S.patients) S.patients = await LM.listPatients(S.G, cfg);
    return S.patients;
  }
  async function viewAgenda() {
    if (S.agMode === 'semana') return viewSemana();
    const isToday = S.date === LM.today();
    main(header('Agenda', 'Atendimentos por sala', `<button class="btn primary" data-act="new-appt">${ic('plus')}Agendar</button>`) + `
      <div class="toolbar"><div class="datebox">
        <button class="btn icon" data-act="day" data-n="-1" aria-label="Dia anterior">${ic('left')}</button>
        <input type="date" id="dayin" value="${S.date}" data-change="day" aria-label="Dia">
        <button class="btn icon" data-act="day" data-n="1" aria-label="Próximo dia">${ic('right')}</button></div>
        <button class="btn" data-act="today" ${isToday ? 'disabled' : ''}>Hoje</button>
        <span class="daylabel">${fmtDate(S.date)}</span><span class="sp" style="flex:1"></span>
        <button class="btn" data-act="ag-mode" data-m="semana">Próximos 7 dias</button></div>
      <div id="agbody"><div class="loading"><span class="spin"></span>Carregando...</div></div>`);
    const items = await LM.listDay(S.G, cfg, S.date);
    if (S.view !== 'agenda') return;
    S.items = items;
    const sys = items.filter(a => !a.manual);
    const profs = new Set(); sys.forEach(a => a.therapists.forEach(t => profs.add(LM.normEmail(t.email))));
    const used = new Set(items.map(a => a.roomKey));
    const now = Date.now();
    const next = sys.find(a => LM.msOf(a.end) > now && dateOf(a.start) === LM.today());
    document.getElementById('agbody').innerHTML = `
      <div class="kpis">
        <div class="card kpi"><div class="l">Atendimentos</div><div class="v">${sys.length}</div></div>
        <div class="card kpi"><div class="l">Profissionais</div><div class="v">${profs.size}</div></div>
        <div class="card kpi"><div class="l">Salas sem uso</div><div class="v">${LM.ROOMS.length - used.size}<small> de ${LM.ROOMS.length}</small></div></div>
        <div class="card kpi"><div class="l">${isToday ? 'Próximo' : 'Primeiro'}</div><div class="v" style="font-size:1.1rem">${(isToday ? next : sys[0]) ? hhmm((isToday ? next : sys[0]).start) + ' <small>' + esc(LM.patientLabel((isToday ? next : sys[0]).patientName)) + '</small>' : '<small>nenhum</small>'}</div></div>
      </div>
      ${legenda()}${schedGrid(items)}
      <div class="mlist">${LM.ROOMS.map((r, ri) => {
        const mine = items.map((a, i) => [a, i]).filter(([a]) => a.roomKey === r.key);
        return `<div class="card pad"><h3 style="display:flex;align-items:center;gap:8px"><span class="dot c${ri}" style="width:9px;height:9px;border-radius:50%;display:inline-block"></span>${esc(r.label)}<span class="sp" style="flex:1"></span><span class="chip ${mine.length ? '' : 'green'}">${mine.length ? mine.length + ' no dia' : 'livre'}</span></h3>
          ${mine.length ? mine.map(([a, i]) => evCard(a, i, ri)).join('<div style="height:8px"></div>') : '<div class="empty" style="padding:6px">Nenhum atendimento.</div>'}</div>`;
      }).join('')}</div>`;
    const body = document.querySelector('.sched .body');
    if (body) { const first = body.querySelector('.ev'); if (first) body.scrollTop = Math.max(0, first.offsetTop - 40); }
  }
  /* Lista dos próximos 7 dias, sem precisar abrir dia por dia */
  async function viewSemana() {
    const from = LM.today();
    main(header('Agenda', 'Próximos 7 dias', `<button class="btn primary" data-act="new-appt">${ic('plus')}Agendar</button>`) + `
      <div class="toolbar"><button class="btn" data-act="ag-mode" data-m="dia">${ic('left')}Ver por dia</button></div>
      ${legenda()}<div id="agbody"><div class="loading"><span class="spin"></span>Carregando...</div></div>`);
    const items = await LM.listDay(S.G, cfg, from, 7);
    if (S.view !== 'agenda' || S.agMode !== 'semana') return;
    S.items = items;
    const dias = [];
    for (let k = 0; k < 7; k++) dias.push(LM.addDays(from, k));
    document.getElementById('agbody').innerHTML = dias.map(d => {
      const its = items.map((a, i) => [a, i]).filter(([a]) => dateOf(a.start) === d);
      return `<div class="dayg"><h4 style="display:flex;align-items:center;gap:8px">${d === from ? 'Hoje · ' : ''}${fmtDate(d)}<span class="chip ${its.length ? '' : 'gray'}">${its.length ? its.length + ' atendimento' + (its.length === 1 ? '' : 's') : 'livre'}</span><span class="sp" style="flex:1"></span>${its.length ? `<button class="btn small ghost" data-act="ag-dia" data-d="${d}">Abrir o dia</button>` : ''}</h4>
        ${its.length ? `<div class="semana">${its.map(([a, i]) => a.manual ? evCard(a, i, 0) : `<button class="ev${evCls(a)}" style="position:static;width:100%;padding:8px 12px" data-act="appt" data-i="${i}"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)} · ${esc(roomLabel(a.roomKey))}${evMark(a)}</span><b>${esc(a.patientName)}</b><span class="pr">${esc(a.therapistName)}</span><span class="st">${esc(stOf(a).nome)}</span></button>`).join('')}</div>` : ''}</div>`;
    }).join('');
  }
  function evCard(a, i, ri) {
    if (a.manual) return `<div class="ev manual" style="position:static;padding:10px 12px"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)}</span><b>${esc(a.title)}</b><span class="pr">Criado direto no Google Agenda</span></div>`;
    return `<button class="ev${evCls(a)}" style="position:static;width:100%;padding:10px 12px" data-act="appt" data-i="${i}"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)}${evMark(a)}</span><b>${esc(a.patientName)}</b><span class="pr">${esc(a.therapistName)}</span><span class="st">${esc(stOf(a).nome)}</span></button>`;
  }
  function schedGrid(items) {
    const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    let start = Math.floor(toMin(cfg.OPEN || '08:00') / 60) * 60, end = Math.ceil(toMin(cfg.CLOSE || '18:00') / 60) * 60;
    items.forEach(a => { start = Math.min(start, Math.floor(toMin(hhmm(a.start)) / 60) * 60); const e = toMin(hhmm(a.end)) || 1440; end = Math.max(end, Math.ceil(e / 60) * 60); });
    const PX = 1.4, H = (end - start) * PX;
    let lines = '', times = '';
    for (let m = start; m <= end; m += 30) {
      const y = (m - start) * PX;
      lines += `<div class="hl ${m % 60 ? 'half' : ''}" style="top:${y}px"></div>`;
      if (m % 60 === 0 && m < end) times += `<span style="top:${y + 1}px">${String(m / 60).padStart(2, '0')}:00</span>`;
    }
    let nowLine = '';
    if (S.date === LM.today()) { const n = toMin(hhmmMs(Date.now())); if (n >= start && n <= end) nowLine = `<div class="now" style="top:${(n - start) * PX}px"></div>`; }
    const cols = LM.ROOMS.map((r, ri) => {
      const evs = items.map((a, i) => [a, i]).filter(([a]) => a.roomKey === r.key).map(([a, i]) => {
        const s = toMin(hhmm(a.start)), e = toMin(hhmm(a.end)) || 1440;
        const top = (s - start) * PX, h = Math.max(26, (e - s) * PX - 3);
        if (a.manual) return `<div class="ev manual" style="top:${top}px;height:${h}px" title="${esc(a.title)}"><span class="tm">${hhmm(a.start)}</span> <b>${esc(a.title)}</b></div>`;
        return `<button class="ev${evCls(a)}" style="top:${top}px;height:${h}px" data-act="appt" data-i="${i}" title="${esc(a.patientName + ' · ' + a.therapistName + ' · ' + stOf(a).nome + (a.conf ? ' · ' + LM.CONF[a.conf] : ''))}"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)}${evMark(a)}</span><b>${esc(a.patientName)}</b>${h > 50 ? `<span class="pr">${esc(a.therapistName)}</span>` : ''}</button>`;
      }).join('');
      return `<div class="colr" style="height:${H}px">${lines}${nowLine}${evs}</div>`;
    }).join('');
    return `<div class="card sched"><div class="head"><div></div>${LM.ROOMS.map((r, ri) => `<div><span class="dot c${ri}"></span>${esc(r.label)}</div>`).join('')}</div>
      <div class="body"><div class="times" style="height:${H}px">${times}</div>${cols}</div></div>`;
  }

  const stOf = a => LM.STATUS[LM.sessionStatus(a)];
  const evCls = a => ' s-' + stOf(a).cor;
  const legenda = () => `<div class="legenda">${[['atend', 'Em atendimento'], ['fin', 'Finalizado'], ['falta', 'Falta não justificada'], ['just', 'Falta justificada'], ['canc', 'Cancelado (plano)']].map(([k, l]) => `<span class="chip st-${k}"><i class="s-${k}"></i>${l}</span>`).join('')}</div>`;
  const evMark = a => (a.pago ? ' <span class="mk ok" aria-label="pago">R$</span>' : '') + evMark0(a);
  const evMark0 = a => a.conf === 'confirmada' ? ' <span class="mk ok" aria-label="confirmada">✓</span>' : a.conf === 'reagendar' ? ' <span class="mk re">reagendar</span>' : (a.conf === 'cancelou' || a.conf === 'nao_vem') ? ' <span class="mk no">' + (a.conf === 'cancelou' ? 'cancelou' : 'não vem') + '</span>' : '';
  function apptDetail(i) {
    const a = S.items[i]; if (!a || a.manual) return;
    modal(esc(a.patientName), `<dl class="kv">
        <dt>Quando</dt><dd>${fmtDate(dateOf(a.start))}, ${hhmm(a.start)} às ${hhmm(a.end)}</dd>
        <dt>Sala</dt><dd>${esc(roomLabel(a.roomKey))}</dd>
        <dt>${a.therapists.length > 1 ? 'Profissionais' : 'Profissional'}</dt><dd>${a.therapists.map(t => esc(t.nome)).join('<br>')}
          <div><button class="btn small" style="margin-top:6px" data-act="ther-swap" data-i="${i}">Trocar profissional</button></div></dd>
        <dt>Serviço</dt><dd id="aserv"><span class="fine"><span class="spin"></span></span></dd>
        <dt>Atendimento</dt><dd>${pagChip(a.pagamento, a.pagamentoInfo) || '<span class="muted">não informado</span>'}</dd>
        <dt>Status</dt><dd><span class="chip st-${stOf(a).cor}">${esc(stOf(a).nome)}</span>${a.falta ? ' <span class="fine">(marcado à mão)</span>' : ''}
          <div class="fine" style="margin-top:6px">${a.pagamento === 'plano' ? 'Plano de saúde: qualquer falta fica como cancelado.' : 'Faltou? Marque se foi justificada (atestado, imprevisto sério) ou não.'}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${a.falta !== 'just' ? `<button class="btn small" data-act="falta" data-i="${i}" data-t="just">${a.pagamento === 'plano' ? 'Faltou' : 'Falta justificada'}</button>` : ''}${a.falta !== 'injust' && a.pagamento !== 'plano' ? `<button class="btn small" data-act="falta" data-i="${i}" data-t="injust">Falta não justificada</button>` : ''}${a.falta ? `<button class="btn small ghost" data-act="falta" data-i="${i}" data-t="">Desfazer</button>` : ''}</div></dd>
        <dt>Confirmação</dt><dd>${confChip(a.conf)}${a.confObs ? `<div class="recado">“${esc(a.confObs)}”</div>` : ''}</dd>
        <dt>Pagamento</dt><dd id="apay"><span class="fine"><span class="spin"></span></span></dd>
        ${a.seriesId ? '<dt>Repetição</dt><dd>Faz parte de uma série semanal</dd>' : ''}
      </dl>`,
      `<button class="btn danger" data-act="do-cancel" data-i="${i}" data-all="0">Cancelar este</button>
       ${a.seriesId ? `<button class="btn danger" data-act="do-cancel" data-i="${i}" data-all="1">Este e os próximos</button>` : ''}
       <span class="sp"></span><button class="btn" data-act="close">Fechar</button>`);
    paintApay(a); paintServ(a, i);
  }
  async function paintServ(a, i) {
    S.role.staff = S.role.staff || await LM.listStaff(S.G, cfg);
    S._prices = S._prices || await LM.getPrices(S.G, cfg).catch(() => []);
    const el = document.getElementById('aserv'); if (!el) return;
    const pf = S.role.staff.find(x => a.therapists[0] && LM.normEmail(x.email) === LM.normEmail(a.therapists[0].email));
    const cur = a.servico || LM.areaOf(pf && pf.especialidade);
    const ops = LM.servicosPara(S._prices, pf && pf.especialidade);
    el.innerHTML = `<select data-change="serv-set" data-i="${i}" style="max-width:280px">${ops.map(x => `<option value="${esc(x.key)}" ${x.key === cur ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>${a.servico ? '' : '<div class="fine">Pela especialidade. Trocou? É só escolher.</div>'}`;
  }
  async function servSet(el) {
    const a = S.items[Number(el.dataset.i)]; if (!a) return;
    try { await LM.setServico(S.G, cfg, a, el.value, S.user.email, S.role.staff, S._prices); }
    catch (e) { toast(e.message, true); return paintServ(a, Number(el.dataset.i)); }
    a.servico = el.value; toast('Serviço trocado: ' + LM.servNome(S._prices, el.value) + '.');
    paintApay(a);
  }
  async function paintApay(a) {
    const pat = (S.patients || []).find(x => x.id === a.patientId) || null;
    let r;
    try { r = await LM.sessionPayment(S.G, cfg, a, pat); } catch (e) { r = { kind: 'erro' }; }
    const el = document.getElementById('apay'); if (!el) return;
    const pac = (pat && pat.pagamento === 'pacote') || a.pagamento === 'pacote';
    const btn = `<button class="btn small" style="margin-left:6px" data-act="pay-open" data-p="${esc(a.patientId || '')}" ${pac ? `data-prof="${esc((a.therapists[0] || {}).email || '')}"` : `data-ref="${esc(a.roomKey + '|' + a.eventId)}"`}>${pac ? 'Lançar pacote' : 'Lançar pagamento'}</button>`;
    el.innerHTML = r.kind === 'plano' ? '<span class="chip">Plano de saúde</span>'
      : r.kind === 'avulsa' ? (r.aberto ? '<span class="chip amber">Avulsa, a pagar</span>' : '<span class="chip green">✓ Avulsa paga</span>')
      : r.kind === 'pacote' ? `<span class="chip ${r.aberto ? 'amber' : 'violet'}">Pacote, sessão ${r.n} de ${r.total}</span> <span class="fine">${r.fim ? br(r.inicio).slice(0, 5) + ' a ' + br(r.fim).slice(0, 5) : 'desde ' + br(r.inicio).slice(0, 5)}${r.aberto ? ' · a pagar' : ''}</span>`
      : r.kind === 'erro' ? '<span class="fine">Não consegui ver os pagamentos.</span>'
      : '<span class="chip amber">Sem pagamento</span>' + btn;
  }

  async function marcaFalta(i, tipo) {
    const a = S.items[i]; if (!a) return;
    S.role.staff = S.role.staff || await LM.listStaff(S.G, cfg);
    try { await LM.setFalta(S.G, cfg, a, tipo, S.user.email, S.role.staff); } catch (e) { return toast(e.message, true); }
    closeModal(); toast(tipo === 'just' ? (a.pagamento === 'plano' ? 'Marcado como cancelado (plano).' : 'Marcada como falta justificada.') : tipo === 'injust' ? 'Marcada como falta não justificada.' : 'Voltou para o automático.');
    viewAgenda().catch(fail);
  }
  function profOptions(list) {
    return '<option value="" disabled selected hidden>Selecione o profissional</option>' + list.map(s => `<option value="${esc(s.email)}">${esc(s.nome)}${s.especialidade ? ' · ' + esc(s.especialidade) : ''}</option>`).join('');
  }
  async function newAppt() {
    await ensurePatients(true);
    S.role.staff = await LM.listStaff(S.G, cfg);
    const ther = atendem();
    const pats = S.patients.filter(p => p.ativo !== 'não');
    if (!ther.length) return modal('Agendar', '<div class="note warn">Ainda não há profissional com agenda. Cadastre em Equipe.</div>', '<button class="btn" data-act="close">Fechar</button>');
    if (!pats.length) return modal('Agendar', '<div class="note warn">Cadastre o paciente primeiro, na aba Pacientes.</div>', '<button class="btn" data-act="close">Fechar</button>');
    S._ther = ther;
    S._prices = await LM.getPrices(S.G, cfg).catch(() => []);
    modal('Agendar atendimento', `
      <div class="field"><label>Paciente <span class="req">*</span></label>
        <input type="search" placeholder="Digite para filtrar" data-input="pfilter" style="margin-bottom:6px" autocomplete="off">
        <select name="patient" id="patsel" required data-change="patsel"><option value="" disabled selected hidden>Selecione o paciente</option>${pats.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>
        <div id="patinfo" class="fine" style="margin-top:6px"></div></div>
      <div class="field"><label>Profissionais <span class="req">*</span></label>
        <div id="profrows"><div class="prof-row"><select class="prof" required data-change="prof">${profOptions(ther)}</select></div></div>
        <button type="button" class="btn small" data-act="add-prof">${ic('plus')}Adicionar profissional</button>
        <div class="fine" style="margin-top:6px">Para atendimento multidisciplinar, adicione quem atende junto.</div></div>
      <div class="field"><label>Serviço <span class="req">*</span></label><select name="servico" id="servsel">${LM.servicosPara(S._prices, '').map(x => `<option value="${esc(x.key)}">${esc(x.nome)}</option>`).join('')}</select>
        <div class="fine" style="margin-top:6px">Define o preço e o repasse da sessão. Vem pela especialidade do profissional.</div></div>
      <div class="field"><label>Sala <span class="req">*</span></label><select name="room" id="roomsel" required><option value="" disabled selected hidden>Selecione a sala</option>${LM.ROOMS.map(r => `<option value="${r.key}">${esc(r.label)}</option>`).join('')}</select></div>
      <div class="grid2">
        <div class="field"><label>Dia <span class="req">*</span></label><input type="date" name="date" value="${S.date}" required></div>
        <div class="field"><label>Hora <span class="req">*</span></label><input type="time" name="time" step="300" required></div>
      </div>
      <div class="grid2">
        <div class="field"><label>Duração (minutos)</label><input type="number" name="dur" value="40" min="10" max="240" step="5" required></div>
        <div class="field"><label>Repetir por quantas semanas</label><input type="number" name="weeks" value="1" min="1" max="12" required></div>
      </div>
      <div id="conf"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Marcar</button>`, { form: 'appt' });
  }
  function addProfRow() {
    const box = document.getElementById('profrows');
    if (box.children.length >= 4) return toast('No máximo 4 profissionais por atendimento.', true);
    const d = document.createElement('div'); d.className = 'prof-row';
    d.innerHTML = `<select class="prof" data-change="prof">${profOptions(S._ther)}</select><button type="button" class="btn icon" data-act="rm-prof" aria-label="Remover">${ic('x')}</button>`;
    box.appendChild(d);
  }

  async function submitAppt(f) {
    const d = Object.fromEntries(new FormData(f));
    const emails = Array.from(f.querySelectorAll('select.prof')).map(s => s.value).filter(Boolean);
    const box = document.getElementById('conf'); box.innerHTML = '';
    const miss = [];
    if (!d.patient) miss.push('o paciente');
    if (!emails.length) miss.push('o profissional');
    if (!d.room) miss.push('a sala');
    if (!d.date || !d.time) miss.push('dia e hora');
    if (miss.length) { box.innerHTML = `<div class="note bad">Falta escolher ${miss.join(', ')}.</div>`; return; }
    if (new Set(emails).size !== emails.length) { box.innerHTML = '<div class="note bad">O mesmo profissional foi escolhido duas vezes.</div>'; return; }
    const pat = S.patients.find(p => p.id === d.patient);
    const pfs = emails.map(e => S.role.staff.find(s => LM.normEmail(s.email) === LM.normEmail(e)));
    const nao = pfs.find(s => !LM.podeServico(s.especialidade, d.servico));
    if (nao) { box.innerHTML = `<div class="note bad">${esc(nao.nome)} não pode fazer ${esc(LM.servNome(S._prices, d.servico))}. Avaliação neuropsicológica é só pra psicologia.</div>`; return; }
    const ths = pfs.map(s => ({ email: s.email, nome: s.nome, calId: s.calId }));
    const open = cfg.OPEN || '08:00', close = cfg.CLOSE || '18:00';
    const endMs = LM.msOf(LM.toISO(d.date, d.time)) + Number(d.dur) * 60000;
    if (d.time < open || hhmmMs(endMs) > close || LM.localParts(endMs).date !== d.date) {
      if (!confirm(`Esse horário fica fora do funcionamento da clínica (${open} às ${close}). Marcar mesmo assim?`)) return;
    }
    const r = await LM.bookSeries(S.G, cfg, {
      patient: pat, therapists: ths, roomKey: d.room, date: d.date, time: d.time, duration: d.dur, weeks: d.weeks, createdBy: S.user.email, servico: d.servico
    });
    if (!r.ok) {
      box.innerHTML = '<div class="note bad"><b>Não marquei nada.</b> Estes horários estão ocupados:<ul>' +
        r.conflicts.map(c => `<li>${fmtDate(c.date)} às ${c.time}: ${esc(c.why)}</li>`).join('') + '</ul></div>';
      return;
    }
    closeModal(); S.date = d.date;
    pingMail(r.seriesId, pat);
    toast(r.count > 1 ? `${r.count} sessões marcadas.` : 'Sessão marcada.');
    go('agenda');
  }

  /* ---------- pacientes ---------- */
  async function viewPacientes() {
    await ensurePatients(true);
    if (S.view !== 'pacientes') return;
    const n = S.patients.filter(p => p.ativo !== 'não').length;
    main(header('Pacientes', `${n} ${n === 1 ? 'paciente ativo' : 'pacientes ativos'}`, `<button class="btn primary" data-act="new-pac">${ic('plus')}Novo paciente</button>`) + `
      <div class="toolbar"><input type="search" id="psearch" placeholder="Buscar pelo nome" data-input="psearch">
        <select id="pfil" data-change="pfil"><option value="">Todas as formas</option>${Object.entries(LM.PAGAMENTO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label class="check" style="margin:0"><input type="checkbox" id="pinat" data-change="pfil"> Mostrar inativos</label>
        <label class="check" style="margin:0"><input type="checkbox" id="psemcpf" data-change="pfil"> Só sem CPF (${S.patients.filter(p => p.ativo !== 'não' && !p.resp_cpf).length})</label>
        ${canFinUI() ? '<span class="sp"></span><button class="btn small" data-act="pac-imp">Importar responsáveis</button><button class="btn small" data-act="pac-cpf">Relação com CPF</button>' : ''}</div>
      <div id="fichasbox"></div><div class="card" id="plist"></div>
      <p class="fine" style="margin-top:10px">O cadastro guarda só dados administrativos. Informação clínica vai nas evoluções.</p>`);
    paintPatients();
    paintFichasBox().catch(() => {});
  }
  async function paintFichasBox() {
    const box = document.getElementById('fichasbox'); if (!box) return;
    const pend = (await LM.listFichas(S.G, cfg)).filter(f => !f.situacao);
    if (!document.getElementById('fichasbox')) return;
    const naRec = S.patients.filter(p => { if (p.ativo === 'não') return false; const s = LM.fichaStatus(p); return s.st === 'recepcao' && !s.resolvido; }).map(p => `<a href="#" data-act="cad-abrir" data-id="${esc(p.id)}">${esc(p.nome)}</a>`);
    const nomes = pend.map(f => { const p = S.patients.find(x => x.id === f.paciente_id); return p ? `<a href="#" data-act="cad-abrir" data-id="${esc(p.id)}">${esc(p.nome)}</a>` : ''; }).filter(Boolean);
    box.innerHTML = nomes.length ? `<div class="note info" style="margin:0 0 12px">${nomes.length === 1 ? 'Chegou 1 ficha de cadastro' : 'Chegaram ' + nomes.length + ' fichas de cadastro'} pra conferir: ${nomes.join(', ')}.</div>` : '';
    if (naRec.length) box.innerHTML += `<div class="note warn" style="margin:0 0 12px">Vai preencher a ficha na recepção: ${naRec.join(', ')}. O aviso some quando você atualizar o cadastro.</div>`;
  }
  async function pacCpfCsv() {
    let senha = '';
    try { senha = (await LM.getFinConf(S.G, cfg)).contador_senha || ''; } catch (e) { /* */ }
    if (senhaRuim(senha)) return toast('Defina primeiro a senha em Financeiro > Enviar ao contador. A relação usa a mesma senha.', true);
    const rows = [['Paciente', 'Nascimento', 'Responsável', 'Responsável financeiro', 'CPF', 'Telefone', 'E-mail', 'Endereço', 'Atendimento']]
      .concat(S.patients.filter(p => p.ativo !== 'não').map(p => [p.nome, p.nascimento ? br(p.nascimento) : '', p.responsavel || '', p.resp_fin || p.responsavel || '', p.resp_cpf || '', p.telefone || '', p.email1 || '', p.resp_endereco || '', LM.PAGAMENTO[p.pagamento] || '']));
    try { baixar(await xlsxSenha('Pacientes', rows, senha, { widths: [32, 12, 26, 28, 16, 16, 30, 34, 14] }), 'Pacientes_com_CPF.xlsx'); toast('Relação baixada. Abre com a senha do contador.'); }
    catch (e) { toast(e.message, true); }
  }
  function paintPatients() {
    const q = (document.getElementById('psearch').value || '').trim().toLowerCase();
    const fil = document.getElementById('pfil').value, inat = document.getElementById('pinat').checked, semcpf = document.getElementById('psemcpf').checked;
    const list = S.patients.map((p, i) => [p, i]).filter(([p]) => (!q || p.nome.toLowerCase().includes(q)) && (!fil || p.pagamento === fil) && (inat || p.ativo !== 'não') && (!semcpf || !p.resp_cpf));
    document.getElementById('plist').innerHTML = list.length ? `<table class="tbl"><thead><tr><th>Paciente</th><th>Responsável</th><th>Telefone</th><th>Atendimento</th><th></th></tr></thead><tbody>` +
      list.map(([p, i]) => `<tr class="click" data-act="edit-pac" data-i="${i}">
        <td><div class="who-cell"><span class="avatar">${esc(initials(p.nome))}</span><div><div class="n">${esc(p.nome)}</div><div class="s">${p.nascimento ? br(p.nascimento) + ' · ' + age(p.nascimento) : 'Nascimento não informado'}</div></div></div></td>
        <td class="${p.responsavel ? '' : 'hide-m'}">${esc(p.responsavel) || '<span class="muted">-</span>'}${p.pagamento !== 'plano' ? `<div class="s">${p.resp_fin ? 'Fin.: ' + esc(p.resp_fin) + ' · ' : ''}${p.resp_cpf ? 'CPF ' + esc(p.resp_cpf) : '<span style="color:var(--amber)">sem CPF</span>'}</div>` : ''}</td>
        <td class="${p.telefone ? '' : 'hide-m'}">${esc(p.telefone) || '<span class="muted">-</span>'}</td>
        <td>${pagChip(p)}</td>
        <td style="text-align:right">${p.ativo === 'não' ? '<span class="chip red">inativo</span>' : ''}</td></tr>`).join('') + '</tbody></table>'
      : '<div class="empty">Nenhum paciente encontrado.</div>';
  }
  function patForm(p) {
    p = p || {};
    const pag = p.pagamento || '';
    const seg = (v, l, s) => `<label><input type="radio" name="pagamento" value="${v}" ${pag === v ? 'checked' : ''} data-change="pag"><span>${l}<small>${s}</small></span></label>`;
    modal(p.id ? 'Editar paciente' : 'Novo paciente', `
      <input type="hidden" name="id" value="${esc(p.id || '')}"><input type="hidden" name="_row" value="${esc(p._row || '')}"><input type="hidden" name="_version" value="${esc(p.atualizado_em || '')}">
      <fieldset class="fs"><legend>Paciente</legend>
        <div class="field"><label>Nome completo <span class="req">*</span></label><input name="nome" value="${esc(p.nome || '')}" required minlength="2" autocomplete="off"></div>
        <div class="grid2"><div class="field"><label>Data de nascimento</label><input type="date" name="nascimento" value="${esc(p.nascimento || '')}"></div>
          ${p.id ? `<div class="field"><label>Situação</label><label class="check" style="min-height:42px"><input type="checkbox" name="ativo" value="1" ${p.ativo === 'não' ? '' : 'checked'}> Paciente ativo</label></div>` : ''}</div>
      </fieldset>
      <fieldset class="fs"><legend>Responsável e contato</legend>
        <div class="grid2"><div class="field"><label>Responsável</label><input name="responsavel" value="${esc(p.responsavel || '')}" placeholder="Com quem a clínica fala"></div>
          <div class="field"><label>Telefone (WhatsApp)</label><input type="tel" name="telefone" value="${esc(p.telefone || '')}" placeholder="(DDD) 99999-9999"><div class="fine">Sempre com DDD. De outro país, comece com +.</div></div></div>
        <div class="grid2"><div class="field"><label>E-mail 1</label><input type="email" name="email1" value="${esc(p.email1 || '')}" autocomplete="off" placeholder="responsavel@email.com"></div>
          <div class="field"><label>E-mail 2 (opcional)</label><input type="email" name="email2" value="${esc(p.email2 || '')}" autocomplete="off"></div></div>
        <label class="check"><input type="checkbox" name="aceita_email" value="1" ${p.aceita_email === 'sim' ? 'checked' : ''}> O responsável aceita receber e-mails e mensagens da clínica (agendamento, lembretes e documentos)</label><div class="fine" style="margin:-4px 0 8px 26px">Desmarcado: o e-mail fica guardado, mas nada é enviado. Quando marcar, o aviso sai com as sessões que ainda vão acontecer. E-mails só saem em horário comercial.</div>
        <p class="fine" style="margin:4px 0 0">Com e-mail e aceite, o responsável recebe o aviso quando a sessão é marcada e um lembrete na véspera, com botões pra confirmar, reagendar ou cancelar.</p>
      </fieldset>
      <fieldset class="fs"><legend>Responsável financeiro (nota fiscal)</legend>
        <label class="check"><input type="checkbox" name="fin_mesmo" value="1" data-change="fin-mesmo" ${p.resp_fin ? '' : 'checked'}> É o mesmo responsável de cima</label>
        <div class="field ${p.resp_fin ? '' : 'hidden'}" id="finnome"><label>Nome do responsável financeiro</label><input name="resp_fin" value="${esc(p.resp_fin || '')}" placeholder="Quem paga e sai na nota"></div>
        <div class="grid2"><div class="field"><label>CPF do responsável financeiro</label><input name="resp_cpf" inputmode="numeric" value="${esc(p.resp_cpf || '')}" placeholder="000.000.000-00" maxlength="14"><div class="fine">Vai pro contador emitir a nota fiscal.</div></div>
          <div class="field"><label>CEP (opcional)</label><div style="display:flex;gap:6px"><input name="resp_cep" inputmode="numeric" value="${esc(p.resp_cep || '')}" placeholder="00000-000" maxlength="9" autocomplete="off" data-input="cep" style="flex:1"><button type="button" class="btn small" data-act="cep">Buscar</button></div><div class="fine" id="cepmsg">Digite o CEP que o endereço aparece sozinho. Depois é só pôr o número.</div></div></div>
        ${p.resp_endereco && !p.resp_rua ? `<input type="hidden" name="resp_endereco_antigo" value="${esc(p.resp_endereco)}"><div class="note warn" style="margin:0 0 10px">Endereço de antes: <b>${esc(p.resp_endereco)}</b>. Ele continua valendo. Pra organizar, preencha pelo CEP.</div>` : ''}
        <div class="grid2"><div class="field"><label>Rua</label><input name="resp_rua" value="${esc(p.resp_rua || '')}" autocomplete="off"></div>
          <div class="grid2" style="gap:8px"><div class="field"><label>Número</label><input name="resp_numero" value="${esc(p.resp_numero || '')}" placeholder="Ex.: 120 ou s/n" autocomplete="off"></div><div class="field"><label>Complemento</label><input name="resp_compl" value="${esc(p.resp_compl || '')}" placeholder="Apto, bloco, casa" autocomplete="off"></div></div></div>
        <div class="grid3"><div class="field"><label>Bairro</label><input name="resp_bairro" value="${esc(p.resp_bairro || '')}" autocomplete="off"></div>
          <div class="field"><label>Cidade</label><input name="resp_cidade" value="${esc(p.resp_cidade || '')}" autocomplete="off"></div>
          <div class="field"><label>UF</label><input name="resp_uf" value="${esc(p.resp_uf || '')}" maxlength="2" placeholder="RJ" autocomplete="off" style="text-transform:uppercase"></div></div>
      </fieldset>
      <fieldset class="fs"><legend>Forma de atendimento</legend>
        <div class="field"><div class="seg">${seg('particular', 'Particular', 'paga por sessão')}${seg('plano', 'Plano de saúde', 'convênio')}${seg('pacote', 'Pacote', 'sessões fechadas')}</div></div>
        <div id="pag-plano" class="${pag === 'plano' ? '' : 'hidden'}"><div class="grid3">
          <div class="field"><label>Plano de saúde <span class="req">*</span></label><input name="convenio" value="${esc(p.convenio || '')}" placeholder="Ex.: Unimed"></div>
          <div class="field"><label>Nº da carteirinha</label><input name="carteirinha" value="${esc(p.carteirinha || '')}"></div>
          <div class="field"><label>Validade</label><input type="date" name="validade_carteirinha" value="${esc(p.validade_carteirinha || '')}"></div></div></div>
        <div id="pag-pacote" class="${pag === 'pacote' ? '' : 'hidden'}"><div class="grid2">
          <div class="field"><label>Sessões do pacote (padrão) <span class="req">*</span></label><input type="number" min="1" max="200" name="pacote_sessoes" value="${esc(p.pacote_sessoes || '4')}"></div>
          <div class="field"><input type="hidden" name="pacote_inicio" value="${esc(p.pacote_inicio || LM.today())}"><p class="fine" style="margin:22px 0 0">Cada pacote é lançado em Pagamentos, por profissional, com o valor, quantas sessões e em qual sessão começa.</p></div></div>
          <div id="pacuso"></div></div>
      </fieldset>
      ${p.id && isAdmin() ? `<fieldset class="fs"><legend>Histórico clínico</legend><p class="fine" style="margin:0 0 10px">Paciente mudou de terapeuta ou começou outra terapia? Libere a anamnese e as evoluções anteriores pro novo profissional ler. Ele não consegue alterar nada.</p><button type="button" class="btn small" data-act="hist-open" data-p="${esc(p.id)}">Liberar histórico pra um profissional</button></fieldset>` : ''}
      ${p.id ? '<fieldset class="fs"><legend>Pagamentos</legend><div id="paybox"><span class="fine"><span class="spin"></span></span></div></fieldset>' : ''}
      ${p.id ? '<fieldset class="fs"><legend>1. Ficha de cadastro (contato, CPF e endereço)</legend><div id="cadbox"></div></fieldset>' : ''}
      ${p.id ? '<fieldset class="fs"><legend>2. Anamnese (história da criança)</legend><div id="anambox"></div></fieldset>' : ''}
      <div class="field"><label>Observações de cadastro</label><textarea name="observacoes" placeholder="Ex.: prefere horário da manhã. Não escreva informação clínica aqui.">${esc(p.observacoes || '')}</textarea></div>
      <div id="pacerr"></div>`,
      `${p.id && isAdmin() ? `<button type="button" class="btn danger" data-act="del-pac" data-id="${esc(p.id)}">Excluir cadastro</button>` : ''}<span class="sp"></span><button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button>`, { form: 'pac', wide: true });
    if (p.id) paintAnamBox(p);
    if (p.id) paintCadBox(p).catch(() => {});
    if (p.id) paintPayBox(p);
    if (p.id && pag === 'pacote') {
      LM.packageUsage(S.G, cfg, p).then(u => {
        const el = document.getElementById('pacuso'); if (!el) return;
        const d5 = d => br(d).slice(0, 5);
        el.innerHTML = (u.packs.length ? '<div class="sec-title" style="margin-top:4px">Pacotes</div>' + u.packs.slice().reverse().map(k => {
          const cls = k.faltam > 0 ? 'warn' : k.marcadas === 0 ? 'ok' : k.marcadas <= 1 ? 'warn' : 'info';
          return `<div class="note ${cls}"><b>${esc(k.prof_nome || 'Pacote')}</b>: ${k.total} sessões, ${brl(k.valor)}${k.pago ? ' pago' : ' a pagar'}. ${k.fim ? 'Período ' + d5(k.inicio) + ' a ' + d5(k.fim) : 'Desde ' + d5(k.inicio)}.<br>
            ${k.sessoes.map(x => d5(dateOf(x.start)) + (LM.sessionStatus(x) === 'futura' ? '' : ' ✓')).join(' · ') || 'nenhuma sessão ainda'}${k.faltam > 0 ? ` · faltam marcar ${k.faltam}` : k.marcadas === 0 ? ' · terminou' : k.marcadas === 1 ? ' · última sessão marcada' : ''}</div>`;
        }).join('') : '<p class="fine">Nenhum pacote lançado ainda.</p>') +
          (u.semPagamento.length ? `<div class="note bad">Sem pagamento: ${u.semPagamento.map(x => d5(dateOf(x.start))).join(', ')}.</div>` : '');
      }).catch(() => {});
    }
  }
  async function submitPac(f) {
    const d = Object.fromEntries(new FormData(f));
    const input = Object.assign({}, d, { _row: Number(d._row) || 0 });
    if (d.id) { input.ativo = d.ativo === '1'; input.acertaAgenda = true; }
    const btn = f.querySelector('button[type=submit]'), txt = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = d.id ? 'Salvando e acertando a agenda...' : 'Salvando...'; }
    let rec;
    try { rec = await LM.savePatient(S.G, cfg, input, S.user.email); }
    catch (e) { if (btn) { btn.disabled = false; btn.textContent = txt; } document.getElementById('pacerr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal();
    const ag = rec._agenda;
    if (ag && (ag.erro || ag.falhas)) toast('Paciente salvo, mas não consegui acertar todas as sessões na agenda. Abra e salve de novo daqui a pouco.', true);
    else toast(ag && ag.sessoes ? `Paciente salvo. ${ag.sessoes} ${ag.sessoes === 1 ? 'sessão atualizada' : 'sessões atualizadas'} na agenda.` : 'Paciente salvo.');
    await ensurePatients(true);
    if (S.view === 'pacientes') viewPacientes();
  }

  /* ---------- importar responsáveis financeiros (CSV) ---------- */
  function impForm() {
    S._imp = null;
    modal('Importar responsáveis', `<p class="fine" style="margin-top:0">Escolha o arquivo .csv com os responsáveis (colunas: nome, cpf, cep, rua, numero, complemento, bairro, cidade, uf, telefone, email). Nada é gravado antes de você conferir e escolher o paciente de cada um.</p>
      <div class="field"><input type="file" accept=".csv,.txt,text/csv" data-change="imp-file"></div><div id="impbox"></div><div id="imperr"></div>`,
      '<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit" disabled>Importar marcados</button>', { form: 'imp' });
  }
  function impLinha(i) {
    const it = S._imp[i], p = S.patients.find(x => x.id === it.pid);
    it.m = p ? LM.mesclaResponsavel(p, it.r) : null;
    const el = document.getElementById('impav' + i); if (!el) return;
    el.innerHTML = !p ? '<div class="fine">Escolha o paciente.</div>'
      : (it.m.conflitos.map(x => `<div class="fine" style="color:var(--red)">${esc(x)}</div>`).join('') + it.m.avisos.map(x => `<div class="fine">${esc(x)}</div>`).join('') || '<div class="fine" style="color:var(--green)">Tudo certo.</div>');
    const ck = document.getElementById('impck' + i); ck.checked = !!p && !it.m.conflitos.length; ck.disabled = !p;
    impConta();
  }
  function impConta() {
    const f = document.querySelector('form[data-submit="imp"]'); if (!f || !S._imp) return;
    const n = S._imp.filter((x, i) => document.getElementById('impck' + i).checked).length;
    const b = f.querySelector('button[type=submit]'); b.disabled = !n; b.textContent = n ? `Importar ${n} marcado${n > 1 ? 's' : ''}` : 'Importar marcados';
  }
  async function impArquivo(el) {
    const file = el.files && el.files[0]; if (!file) return;
    const box = document.getElementById('impbox'), err = document.getElementById('imperr'); err.innerHTML = '';
    let rows;
    try { rows = LM.lerCsvResp(await file.text()); } catch (e) { box.innerHTML = ''; err.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    await ensurePatients(true);
    const ativos = S.patients.filter(p => p.ativo !== 'não');
    S._imp = rows.map(r => ({ r, pid: (LM.achaPaciente(ativos, r) || {}).id || '' }));
    box.innerHTML = `<div class="note info" style="margin:0 0 10px">${rows.length} responsáve${rows.length === 1 ? 'l' : 'is'} no arquivo. Confira o paciente de cada um.</div>` + S._imp.map((x, i) => `<div class="card pad" style="margin-bottom:8px">
        <div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap"><label class="check" style="margin:2px 0 0"><input type="checkbox" id="impck${i}" data-change="imp-ck"></label>
        <div style="flex:1;min-width:200px"><b>${esc(x.r.nome)}</b><div class="fine">CPF ${esc(x.r.cpf)} · ${esc([x.r.rua, x.r.numero].filter(Boolean).join(', '))}${x.r.bairro ? ' · ' + esc(x.r.bairro) : ''}${x.r.cidade ? ' · ' + esc(x.r.cidade) + '/' + esc(x.r.uf) : ''}</div><div class="fine">${esc(x.r.telefone || '')}${x.r.email ? ' · ' + esc(x.r.email) : ''}</div></div>
        <select data-change="imp-pac" data-i="${i}" style="min-width:220px"><option value="">Escolha o paciente</option>${ativos.map(p => `<option value="${esc(p.id)}" ${p.id === x.pid ? 'selected' : ''}>${esc(p.nome)}${p.responsavel ? ' (' + esc(p.responsavel) + ')' : ''}</option>`).join('')}</select></div>
        <div id="impav${i}" style="margin:6px 0 0 30px"></div></div>`).join('');
    S._imp.forEach((x, i) => impLinha(i));
  }
  async function submitImp(f) {
    const err = document.getElementById('imperr'), sel = (S._imp || []).map((x, i) => ({ x, i })).filter(o => document.getElementById('impck' + o.i).checked && o.x.m);
    const dup = sel.map(o => o.x.pid).filter((v, k, a) => a.indexOf(v) !== k);
    if (dup.length) { const p = S.patients.find(x => x.id === dup[0]); err.innerHTML = `<div class="note bad">Dois responsáveis marcados pro mesmo paciente (${esc(p ? p.nome : '')}). Cada paciente tem um responsável financeiro: desmarque um.</div>`; return; }
    const b = f.querySelector('button[type=submit]'); b.disabled = true;
    const ok = [], falhou = [];
    for (const o of sel) {
      err.innerHTML = `<div class="note info"><span class="spin"></span> Gravando ${ok.length + falhou.length + 1} de ${sel.length}...</div>`;
      const p = S.patients.find(x => x.id === o.x.pid);
      try { await LM.savePatient(S.G, cfg, LM.mesclaResponsavel(p, o.x.r).input, S.user.email); ok.push(p.nome); document.getElementById('impck' + o.i).checked = false; document.getElementById('impck' + o.i).disabled = true; document.getElementById('impav' + o.i).innerHTML = '<div class="fine" style="color:var(--green)">Gravado.</div>'; }
      catch (e) { falhou.push(p.nome + ': ' + e.message); }
    }
    await ensurePatients(true);
    err.innerHTML = (ok.length ? `<div class="note ok">${ok.length} cadastro${ok.length > 1 ? 's' : ''} atualizado${ok.length > 1 ? 's' : ''}.</div>` : '') + (falhou.length ? `<div class="note bad">Não gravou: ${falhou.map(esc).join(' · ')}</div>` : '');
    impConta();
    if (S.view === 'pacientes') paintPatients();
  }
  async function delPac(el) {
    const p = S.patients.find(x => x.id === el.dataset.id); if (!p) return;
    const err = document.getElementById('pacerr');
    if (!confirm('Excluir o cadastro de ' + p.nome + '? Isso não pode ser desfeito. Só funciona se ele não tiver sessão nem evolução.')) return;
    el.disabled = true;
    try { await LM.deletePatient(S.G, cfg, p, S.user.email, S.role.staff); }
    catch (e) { el.disabled = false; if (err) err.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Cadastro excluído.');
    await ensurePatients(true);
    if (S.view === 'pacientes') viewPacientes();
  }


  /* ---------- avisar o profissional de evolução pendente (WhatsApp ou e-mail) ---------- */
  function evoCobrar(i) {
    const p = S.evo.pending[i], t = S.evo.t; if (!p) return;
    const st = (S.role.staff || []).find(x => LM.normEmail(x.email) === LM.normEmail(t.email)) || {};
    const link = location.origin + location.pathname + '?evo=' + encodeURIComponent(p.apptId);
    const quem = LM.patientLabel ? LM.patientLabel(p.patientName) : p.patientName;
    const txt = `Oi, ${t.nome.split(' ')[0]}! Ficou pendente a evolução da sessão de ${br(dateOf(p.start))} às ${hhmm(p.start)} (${quem}). Dá pra registrar por este link, entrando com a sua conta Google: ${link}`;
    S._cobrar = { p, t, st, quem };
    S._cobrarTxt = txt;
    modal('Avisar ' + esc(t.nome.split(' ')[0]), `<p class="fine" id="cobrar-intro" style="margin-top:0">O link abre o sistema direto na evolução dessa sessão. O profissional entra com a conta Google dele.</p>
      <div class="recado" id="cobrar-txt" style="margin:0 0 12px">${esc(txt)}</div>
      <div class="note info" id="cobrar-sem">Não consegue entrar com o e-mail? <button type="button" class="btn small" data-act="cobrar-link" style="margin-left:6px">Gerar link sem login</button><div class="fine" style="margin-top:6px">Abre direto no celular, sem conta. Serve só pra esta sessão, vale 7 dias e para de funcionar depois de salvo.</div></div>
      ${st.telefone ? '' : '<div class="note warn">Sem WhatsApp cadastrado. Coloque o número em Equipe, no cadastro do profissional.</div>'}`,
      `<button type="button" class="btn" data-act="cobrar-copy">Copiar mensagem</button>${st.telefone ? `<a class="btn primary" id="cobrar-wa" href="${esc(LM.waLink(st.telefone, txt))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}<span class="sp"></span><button class="btn" data-act="close">Fechar</button>`);
  }
  async function cobrarLink(btn) {
    const { p, t, st, quem } = S._cobrar || {}; if (!p) return;
    btn.disabled = true; btn.textContent = 'Gerando...';
    let r;
    try { r = await LM.evoLink(S.G, t.calId, p.eventId); }
    catch (e) { btn.disabled = false; btn.textContent = 'Gerar link sem login'; return toast('Não consegui gerar o link: ' + e.message, true); }
    const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'e.html?c=' + r.code;
    const txt = `Oi, ${t.nome.split(' ')[0]}! Segue o link pra registrar a evolução da sessão de ${br(dateOf(p.start))} às ${hhmm(p.start)} (${quem}). Abre direto no celular, não precisa de senha. Vale até ${br(r.exp.slice(0, 10))}: ${url}`;
    S._cobrarTxt = txt;
    document.getElementById('cobrar-txt').textContent = txt;
    document.getElementById('cobrar-intro').textContent = 'O link abre a evolução desta sessão direto no celular, sem login. Quando for salva, ela aparece aqui e dá pra imprimir.';
    document.getElementById('cobrar-sem').outerHTML = '<div class="note ok">Link sem login gerado. Mande pelo WhatsApp. Se gerar outro, este para de valer.</div>';
    const wa = document.getElementById('cobrar-wa'); if (wa) wa.href = LM.waLink(st.telefone, txt);
  }

  /* ---------- trocar profissional da sessão ---------- */
  async function therSwap(i) {
    const a = S.items[i]; if (!a) return;
    S.role.staff = await LM.listStaff(S.G, cfg);
    const ps = atendem(); S._swap = a;
    const on = e => a.therapists.some(t => LM.normEmail(t.email) === LM.normEmail(e));
    modal('Trocar profissional', `<div class="ptbox"><b>${esc(a.patientName)}</b><span>${fmtDate(dateOf(a.start))}, ${hhmm(a.start)} às ${hhmm(a.end)} · ${esc(roomLabel(a.roomKey))}</span></div>
      <p class="fine" style="margin-top:0">Marque quem atendeu (ou vai atender) esta sessão. Só esta sessão muda, as outras da série continuam iguais. A pendência de evolução vai pra quem ficar marcado.</p>
      <div class="checks">${ps.map(s1 => `<label class="check"><input type="checkbox" name="ther" value="${esc(s1.email)}" ${on(s1.email) ? 'checked' : ''}> ${esc(s1.nome)}${s1.especialidade ? ' · ' + esc(s1.especialidade) : ''}</label>`).join('')}</div><div id="swaperr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button>`, { form: 'swap' });
  }
  async function submitSwap(f) {
    const emails = [...f.querySelectorAll('input[name=ther]:checked')].map(x => x.value);
    const ther = atendem().filter(s1 => emails.includes(s1.email)).map(s1 => ({ email: s1.email, nome: s1.nome, calId: s1.calId }));
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    let r;
    try { r = await LM.changeTherapists(S.G, cfg, S._swap, ther, S.role.staff); }
    catch (e) { btn.disabled = false; document.getElementById('swaperr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast(r.changed ? 'Profissional trocado.' : 'Nada mudou.');
    viewAgenda().catch(fail);
  }

  /* ---------- histórico clínico liberado pra outro profissional ---------- */
  function histOpen(pid) {
    const p = S.patients.find(x => x.id === pid); if (!p) return;
    const ps = atendem().filter(s1 => s1.evoId); S._histP = p;
    modal('Liberar histórico', `<div class="ptbox"><b>${esc(p.nome)}</b></div>
      <p class="fine" style="margin-top:0">Escolha quem vai poder ler a anamnese e as evoluções anteriores desse paciente (feitas por outros profissionais). Vai uma cópia só pra leitura, com o nome de quem escreveu e de quem liberou. Dá pra liberar de novo depois: só vai o que for novo.</p>
      <div class="checks">${ps.map(s1 => `<label class="check"><input type="checkbox" name="hp" value="${esc(s1.email)}"> ${esc(s1.nome)}${s1.especialidade ? ' · ' + esc(s1.especialidade) : ''}</label>`).join('')}</div><div id="histerr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Liberar</button>`, { form: 'hist' });
  }
  async function submitHist(f) {
    const emails = [...f.querySelectorAll('input[name=hp]:checked')].map(x => x.value);
    const err = m => { document.getElementById('histerr').innerHTML = `<div class="note bad">${esc(m)}</div>`; };
    if (!emails.length) return err('Escolha pelo menos um profissional.');
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const msgs = [];
    try {
      for (const e of emails) {
        const t = atendem().find(s1 => s1.email === e);
        const r = await LM.forwardHistory(S.G, cfg, S._histP.id, t, S.user.email, S.role.staff);
        msgs.push(t.nome.split(' ')[0] + ': ' + (r.enviados ? r.enviados + ' registro' + (r.enviados > 1 ? 's' : '') : r.total ? 'já tinha tudo' : 'nada pra liberar'));
      }
    } catch (e) { btn.disabled = false; return err(e.message); }
    closeModal(); toast('Histórico liberado. ' + msgs.join(' · '));
  }
  function histList() {
    const list = S.evo.list.filter(e => e.tipo === 'historico');
    const byPac = {};
    list.forEach(e => { (byPac[e.paciente_id] = byPac[e.paciente_id] || { nome: e.paciente_nome, n: 0 }).n++; });
    return `<p class="fine">Anamneses e evoluções de outros profissionais que o administrador liberou pra você ler. Só leitura.</p>
      <div class="card"><table class="tbl"><tbody>${Object.entries(byPac).sort((a, b) => a[1].nome.localeCompare(b[1].nome)).map(([id, x]) => `<tr class="click" data-act="hist-view" data-p="${esc(id)}"><td><div class="n">${esc(x.nome)}</div></td><td style="text-align:right"><span class="chip gray">${x.n} registro${x.n > 1 ? 's' : ''}</span></td></tr>`).join('')}</tbody></table></div>`;
  }
  function histView(pid) {
    const recs = S.evo.list.filter(e => e.tipo === 'historico' && e.paciente_id === pid).map(e => LM.historyData(e)).filter(d => d.orig)
      .sort((a, b) => (a.orig.tipo === 'anamnese' ? 0 : 1) - (b.orig.tipo === 'anamnese' ? 0 : 1) || String(a.orig.data_atendimento + a.orig.inicio).localeCompare(String(b.orig.data_atendimento + b.orig.inicio)));
    if (!recs.length) return;
    const head = d => `<div class="s" style="margin-bottom:6px">${esc(d.de_nome)}${d.de_esp ? ' · ' + esc(d.de_esp) : ''} · liberado por ${esc(d.por)} em ${br(String(d.em).slice(0, 10))}</div>`;
    const body = recs.map(d => {
      const o = d.orig;
      if (o.tipo === 'anamnese') { let ad = {}; try { ad = JSON.parse(o.evolucao || '{}'); } catch (e) { /* */ } return `<div class="card pad" style="margin-bottom:10px"><b>Anamnese de ${br(o.data_atendimento)}</b>${head(d)}${anamBody(ad)}</div>`; }
      if (o.tipo === 'complemento') return `<div class="card pad" style="margin-bottom:10px"><b>Complemento (sessão de ${br(o.data_atendimento)})</b>${head(d)}<p style="white-space:pre-wrap;margin:0">${esc(o.evolucao)}</p></div>`;
      return `<div class="card pad" style="margin-bottom:10px"><b>Sessão de ${br(o.data_atendimento)} ${esc(o.inicio || '')}</b>${head(d)}${o.presenca === 'faltou' ? '<span class="chip red">Faltou</span>' : ''}
        ${o.intervencao ? `<p><b>Intervenção:</b> ${esc(o.intervencao)}</p>` : ''}${o.como_chegou ? `<p><b>Como chegou:</b> ${esc(o.como_chegou)}</p>` : ''}${o.como_saiu ? `<p><b>Como saiu:</b> ${esc(o.como_saiu)}</p>` : ''}${o.evolucao ? `<p style="white-space:pre-wrap"><b>Evolução:</b> ${esc(o.evolucao)}</p>` : ''}</div>`;
    }).join('');
    modal('Histórico de ' + esc(recs[0].orig.paciente_nome), body, '<button class="btn" data-act="close">Fechar</button>', { wide: true, sub: 'Só leitura' });
  }

  /* ---------- pagamentos (recepção lança; admin e gerente veem o financeiro) ---------- */
  const brl = v => (v === '' || v == null || isNaN(v)) ? '-' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ymNow = () => LM.today().slice(0, 7);
  const ymLabel = ym => { const [y, m] = ym.split('-'); return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][+m - 1] + ' de ' + y; };
  const ymAdd = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + String(m).padStart(2, '0'); };
  const ST_LABEL = { realizada: 'em atendimento', finalizada: 'finalizada', falta_dia: 'falta não justificada', justificada: 'falta justificada', cancelada: 'cancelada (plano)', futura: 'marcada' };
  const tipoTxt = r => r.tipo === 'pacote' ? (r.inicio ? 'Pacote de ' + (r.sessoes || '?') + ' sessões desde ' + br(r.inicio).slice(0, 5) : 'Pacote ' + ymLabel(r.referencia) + (r.sessoes ? ' · ' + r.sessoes + ' sess.' : '')) + (r.prof_nome ? ' · ' + r.prof_nome : '') : r.tipo === 'sessao' ? 'Sessão' + (r.descricao ? ' de ' + r.descricao : '') : (r.descricao || 'Outro');
  async function paintPayBox(p) {
    const el = document.getElementById('paybox'); if (!el) return;
    let list = [];
    try { list = await LM.listReceipts(S.G, cfg, { patientId: p.id }); }
    catch (e) { el.innerHTML = '<p class="fine" style="margin:0 0 10px">A planilha de recebimentos ainda não foi criada. A conta da clínica precisa entrar no sistema e clicar em Equipe > Sincronizar acessos.</p>'; return; }
    if (!document.getElementById('paybox')) return;
    S._payList = list; S._payPac = p;
    const pac = '';   // situação do pacote aparece por profissional, logo acima
    const aberto = list.filter(r => r.status === 'aberto').reduce((n, r) => n + (r.valor || 0), 0);
    el.innerHTML = pac + (aberto ? `<div class="note warn" style="margin:0 0 10px">Em aberto: <b>${brl(aberto)}</b></div>` : '') +
      (list.length ? `<table class="tbl pay-tbl" style="margin-bottom:10px"><tbody>${list.slice(0, 10).map((r, i) => `<tr>
        <td>${r.status === 'pago' ? '<span class="chip green">Pago</span>' : '<span class="chip amber">A pagar</span>'}</td>
        <td><div class="n">${esc(tipoTxt(r))}</div><div class="s">${r.status === 'pago' ? 'pago em ' + br(r.data) + ' · ' + esc(r.forma) : 'vence ' + br(r.vencimento)}</div></td>
        <td style="text-align:right;white-space:nowrap"><b>${brl(r.valor)}</b></td>
        <td style="text-align:right;white-space:nowrap">${r.status === 'aberto' ? `<button type="button" class="btn small primary" data-act="pay-ok" data-i="${i}">Pago</button>` : ''}<button type="button" class="btn small ghost" data-act="pay-del" data-i="${i}" aria-label="Excluir lançamento">Excluir</button></td></tr>`).join('')}</tbody></table>` : '<p class="fine" style="margin:0 0 10px">Nenhum pagamento lançado ainda.</p>') +
      `<button type="button" class="btn small" data-act="pay-open" data-p="${esc(p.id)}">Lançar pagamento ou cobrança</button>`;
  }
  async function payDel(i, list, after) {
    const r = list[i]; if (!r) return;
    if (!confirm(`Excluir este lançamento de ${brl(r.valor)} (${r.status === 'pago' ? 'pago' : 'a pagar'})?`)) return;
    try { await LM.cancelReceipt(S.G, cfg, r, S.user.email, S.role.staff); } catch (e) { return toast(e.message, true); }
    toast('Lançamento excluído.'); after();
  }
  function payOk(r, after) {
    S._payOk = { r, after };
    modal('Confirmar pagamento', `<div class="ptbox"><b>${esc(r.paciente_nome)}</b><span>${esc(tipoTxt(r))}</span></div>
      <div class="grid3"><div class="field"><label>Valor recebido</label><input name="valor" value="${String(r.valor).replace('.', ',')}" inputmode="decimal"></div>
        <div class="field"><label>Forma <span class="req">*</span></label><select name="forma">${LM.FORMAS.map(f => `<option>${esc(f)}</option>`).join('')}</select></div>
        <div class="field"><label>Pago em</label><input type="date" name="data" value="${LM.today()}" required></div></div><div id="okerr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Confirmar pagamento</button>`, { form: 'payok' });
  }
  async function submitPayOk(f) {
    const d = Object.fromEntries(new FormData(f)), { r, after } = S._payOk;
    try { await LM.markPaid(S.G, cfg, r, d, S.user.email, S.role.staff); }
    catch (e) { document.getElementById('okerr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Pagamento confirmado.'); after();
  }
  /* Depois de cancelar sessão: cobrança em aberto já some; se tinha pagamento confirmado, avisa. */
  function avisoCancelPag() {
    const l = LM.cancelAppointment.last || {};
    if (l.pagas && l.pagas.length) { setTimeout(() => toast(`Atenção: ${l.pagas.length === 1 ? 'essa sessão já estava paga' : l.pagas.length + ' sessões já estavam pagas'} (${brl(l.pagas.reduce((n, r) => n + r.valor, 0))}). O pagamento continua lançado: use como crédito pra outra sessão ou exclua no cadastro do paciente se for devolver.`, true), 300); return true; }
    if (l.removidas && l.removidas.length) { setTimeout(() => toast('Sessão cancelada. A cobrança em aberto dela foi retirada.'), 300); return true; }
    return false;
  }
  /* CEP -> rua, bairro, cidade e UF pelo ViaCEP (gratuito). Não apaga o que a pessoa já digitou no número/complemento. */
  async function cepBusca(f) {
    if (!f || !f.resp_cep) return;
    const el = f.resp_cep, msg = document.getElementById('cepmsg'), d = el.value.replace(/\D/g, '');
    el.dataset.ultimo = d;
    if (msg) { msg.className = 'fine'; msg.style.color = ''; msg.textContent = 'Buscando o CEP...'; }
    try {
      const r = await LM.buscaCep(d);
      if (el.value.replace(/\D/g, '') !== d) return;
      f.resp_rua.value = r.rua; f.resp_bairro.value = r.bairro; f.resp_cidade.value = r.cidade; f.resp_uf.value = r.uf;
      if (r.compl && !f.resp_compl.value) f.resp_compl.value = r.compl;
      if (msg) { msg.textContent = r.rua ? 'Endereço encontrado. Agora coloque o número.' : 'Esse CEP é da cidade toda: preencha a rua e o bairro.'; }
      (r.rua ? f.resp_numero : f.resp_rua).focus();
    } catch (e) { if (msg) { msg.className = 'fine'; msg.style.color = 'var(--red)'; msg.textContent = e.message; } }
  }
  async function payOpen(el) {
    await ensurePatients();
    const p = S.patients.find(x => x.id === el.dataset.p);
    if (!p) return toast('Paciente não encontrado.', true);
    S.role.staff = S.role.staff || await LM.listStaff(S.G, cfg);
    const [prices, sess, recs] = await Promise.all([LM.getPrices(S.G, cfg), LM.patientSessions(S.G, cfg, p.id, LM.addDays(LM.today(), -120), LM.addDays(LM.today(), 90)), LM.listReceipts(S.G, cfg, { patientId: p.id })]);
    const cov = LM.coverage(sess, recs, p);
    const mine = sess.slice().reverse();
    const pagoTxt = x => { const c = cov.bySession[x.ref]; return !c ? '' : c.kind === 'avulsa' ? ' · já paga' : ' · pacote ' + c.n + '/' + c.total; };
    const areaSess = x => { if (x.servico) return x.servico; const t = x.therapists[0]; const s = t && S.role.staff.find(y => LM.normEmail(y.email) === LM.normEmail(t.email)); return LM.areaOf(s && s.especialidade); };
    const ref = el.dataset.ref || '';
    const pickSess = ref || ((mine.find(x => !cov.bySession[x.ref] && LM.sessionStatus(x) !== 'futura' && LM.sessionStatus(x) !== 'justificada' && LM.sessionStatus(x) !== 'cancelada') || mine.find(x => !cov.bySession[x.ref]) || {}).ref || '');
    const profs = atendem();
    const lastProf = el.dataset.prof || (mine.length && mine[0].therapists[0] ? mine[0].therapists[0].email : '');
    S._pay = { p, prices, mine, areaSess, profs, sess, recs, cov };
    const tipo = ref ? 'sessao' : p.pagamento === 'pacote' || el.dataset.prof ? 'pacote' : 'sessao';
    const seg = (v, l) => `<label><input type="radio" name="tipo" value="${v}" ${tipo === v ? 'checked' : ''} data-change="pay-tipo"><span>${l}</span></label>`;
    modal('Registrar pagamento', `<input type="hidden" name="pid" value="${esc(p.id)}">
      <div class="ptbox"><b>${esc(p.nome)}</b><span>${pagChip(p)}</span></div>
      <div class="field"><label>O que foi pago</label><div class="seg">${seg('sessao', 'Sessão')}${seg('pacote', 'Pacote')}${seg('outro', 'Outro')}</div></div>
      <div class="field" id="pay-sess"><label>Sessão <span class="req">*</span></label><select name="ref" data-change="pay-ref">${mine.length ? mine.map(x => `<option value="${esc(x.ref)}" ${x.ref === pickSess ? 'selected' : ''}>${br(dateOf(x.start))} ${hhmm(x.start)} · ${esc(x.therapists.map(t => t.nome).join(' + '))} · ${ST_LABEL[LM.sessionStatus(x)]}${pagoTxt(x)}</option>`).join('') : '<option value="">Nenhuma sessão nos últimos 120 dias</option>'}</select></div>
      <div class="hidden" id="pay-pac"><div class="grid2">
        <div class="field"><label>Profissional <span class="req">*</span></label><select name="prof" data-change="pay-area">${profs.map(s1 => `<option value="${esc(s1.email)}" ${LM.normEmail(s1.email) === LM.normEmail(lastProf) ? 'selected' : ''}>${esc(s1.nome)}</option>`).join('')}</select></div>
        <div class="field"><label>Quantas sessões <span class="req">*</span></label><input type="number" name="sessoes" min="1" max="31" value="${esc(p.pacote_sessoes || '4')}" data-input="pay-prev"></div></div>
        <div class="field"><label>Serviço do pacote</label><select name="pservico" data-change="pay-serv"></select></div>
        <div class="field"><label>Começa na sessão <span class="req">*</span></label><select name="inicio" data-change="pay-prev"></select></div>
        <div id="pay-prev" style="margin:-4px 0 12px"></div>
        <p class="fine" style="margin:-4px 0 10px">Sessão avulsa já paga fica fora. Ex.: fez a avulsa do dia 11 (R$ 80) e fechou pacote: comece na sessão do dia 18, com 3 sessões e a diferença. Falta justificada não gasta sessão do pacote.</p></div>
      <div class="field hidden" id="pay-desc"><label>Descrição</label><input name="descricao" placeholder="Ex.: avaliação, taxa de material" maxlength="200"></div>
      <div class="field"><label>Situação</label><div class="seg"><label><input type="radio" name="status" value="pago" checked data-change="pay-st"><span>Já foi pago</span></label><label><input type="radio" name="status" value="aberto" data-change="pay-st"><span>A pagar (só cobrança)</span></label></div></div>
      <div class="grid3"><div class="field"><label>Valor <span class="req">*</span></label><input name="valor" inputmode="decimal" placeholder="0,00" autocomplete="off"></div>
        <div class="field pay-pg"><label>Forma <span class="req">*</span></label><select name="forma">${LM.FORMAS.map(f => `<option>${esc(f)}</option>`).join('')}</select></div>
        <div class="field pay-pg"><label>Pago em <span class="req">*</span></label><input type="date" name="data" value="${LM.today()}"></div>
        <div class="field pay-ab hidden"><label>Vencimento</label><input type="date" name="vencimento" value="${LM.today()}"></div></div>
      <div class="field"><label>Observação</label><input name="obs" maxlength="300"></div><div id="payerr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Lançar</button>`, { form: 'pay' });
    payTipo();
  }
  function payTipo() {
    const f = document.querySelector('form[data-submit="pay"]'); if (!f || !S._pay) return;
    const t = f.querySelector('input[name=tipo]:checked').value;
    document.getElementById('pay-sess').classList.toggle('hidden', t !== 'sessao');
    document.getElementById('pay-pac').classList.toggle('hidden', t !== 'pacote');
    document.getElementById('pay-desc').classList.toggle('hidden', t !== 'outro');
    const ab = (f.querySelector('input[name=status]:checked') || {}).value === 'aberto';
    f.querySelectorAll('.pay-pg').forEach(x => x.classList.toggle('hidden', ab));
    f.querySelectorAll('.pay-ab').forEach(x => x.classList.toggle('hidden', !ab));
    f.querySelector('button[type=submit]').textContent = ab ? 'Lançar cobrança' : 'Lançar pagamento';
    if (S._payStatusOnly) { S._payStatusOnly = false; return; }
    let v = '';
    if (t === 'sessao') { const x = S._pay.mine.find(y => y.ref === f.ref.value); v = x ? LM.priceFor(S._pay.prices, S._pay.areaSess(x), 'sessao') : ''; }
    else if (t === 'pacote') {
      const s1 = S._pay.profs.find(x => x.email === f.prof.value);
      if (!S._payServOnly) { const want = LM.areaOf(s1 && s1.especialidade); f.pservico.innerHTML = LM.servicosPara(S._pay.prices, s1 && s1.especialidade).map(x => `<option value="${esc(x.key)}" ${x.key === want ? 'selected' : ''}>${esc(x.nome)}</option>`).join(''); }
      S._payServOnly = false;
      v = LM.priceFor(S._pay.prices, f.pservico.value, 'pacote'); payInicio(f);
    }
    f.valor.value = v === '' ? '' : String(v).replace('.', ',');
  }
  /* Sessões com o profissional escolhido que ainda não têm pagamento: o pacote começa numa delas. */
  function payInicio(f) {
    const P = S._pay, em = LM.normEmail(f.prof.value);
    const sv = f.pservico.value;
    const opts = P.sess.filter(x => x.therapists.some(t => LM.normEmail(t.email) === em) && (!x.servico || x.servico === sv) && !P.cov.bySession[x.ref] && !['justificada', 'cancelada'].includes(LM.sessionStatus(x)));
    f.inicio.innerHTML = opts.length ? opts.map(x => `<option value="${dateOf(x.start)}">${br(dateOf(x.start))} ${hhmm(x.start)} · ${ST_LABEL[LM.sessionStatus(x)]}</option>`).join('')
      : `<option value="${LM.today()}">Nenhuma sessão sem pagamento: começa na próxima que for marcada</option>`;
    payPrev();
  }
  function payPrev() {
    const f = document.querySelector('form[data-submit="pay"]'), el = document.getElementById('pay-prev'); if (!f || !el || !S._pay) return;
    const P = S._pay, s1 = P.profs.find(x => x.email === f.prof.value), n = Number(f.sessoes.value) || 0;
    if (!s1 || !n || !f.inicio.value) { el.innerHTML = ''; return; }
    const fake = { id: '_novo', tipo: 'pacote', paciente_id: P.p.id, prof_email: s1.email, area: f.pservico.value, sessoes: String(n), inicio: f.inicio.value, referencia: f.inicio.value.slice(0, 7), lancado_em: 'z', status: 'pago' };
    const pk = LM.coverage(P.sess, P.recs.concat([fake]), P.p).packs.find(x => x.rec.id === '_novo');
    const ds = pk.sessoes.map(x => br(dateOf(x.start)).slice(0, 5));
    el.innerHTML = `<div class="note info" style="margin:0">Cobre ${ds.length ? ds.join(', ') : 'nenhuma sessão marcada ainda'}${pk.fim ? `. Período: <b>${br(pk.inicio).slice(0, 5)} a ${br(pk.fim).slice(0, 5)}</b>` : ''}.${pk.faltam > 0 ? ` Faltam marcar ${pk.faltam} sessão${pk.faltam > 1 ? 'ões' : ''} pra completar.` : ''}</div>`;
  }
  async function submitPay(f) {
    const d = Object.fromEntries(new FormData(f)), P = S._pay;
    const err = m => { document.getElementById('payerr').innerHTML = `<div class="note bad">${esc(m)}</div>`; };
    const x = d.tipo === 'sessao' ? P.mine.find(y => y.ref === d.ref) : null;
    const pf = d.tipo === 'pacote' ? P.profs.find(y => y.email === d.prof) : null;
    if (x && x.pago && !confirm('Essa sessão já tem pagamento lançado. Lançar outro mesmo assim?')) return;
    if (d.status === 'pago' && !d.data) return err('Informe a data do pagamento.');
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await LM.addReceipt(S.G, cfg, { paciente_id: P.p.id, paciente_nome: P.p.nome, tipo: d.tipo, referencia: d.tipo === 'sessao' ? d.ref : '', inicio: d.inicio, area: x ? P.areaSess(x) : pf ? (d.pservico || LM.areaOf(pf.especialidade)) : 'outros',
        prof_email: pf ? pf.email : '', prof_nome: pf ? pf.nome : '', sessoes: d.sessoes,
        descricao: x ? br(dateOf(x.start)) + ' ' + hhmm(x.start) : d.descricao, valor: d.valor, forma: d.forma, data: d.data, obs: d.obs, status: d.status, vencimento: d.vencimento }, S.user.email, S.role.staff);
    } catch (e) { btn.disabled = false; return err(e.message); }
    closeModal(); toast(d.status === 'aberto' ? 'Cobrança lançada.' : 'Pagamento lançado.');
    if (S.view === 'agenda') viewAgenda().catch(fail);
    if (S.view === 'financeiro') viewFinanceiro().catch(fail);
  }

  async function viewFinanceiro() {
    S.finYm = S.finYm || ymNow(); S.finTab = S.finTab || 'resumo';
    S.role.staff = await LM.listStaff(S.G, cfg);
    let r;
    try { r = await LM.monthReport(S.G, cfg, S.finYm, S.role.staff, S.user.email); }
    catch (e) {
      if (S.view !== 'financeiro') return;
      return main(header('Financeiro') + `<div class="card pad"><div class="note warn">Não consegui abrir as planilhas do financeiro. A conta da clínica (${esc(cfg.CLINIC_ACCOUNT || '')}) precisa entrar no sistema e clicar em <b>Equipe > Sincronizar acessos</b>. Isso cria as planilhas e libera pra administradores e gerentes.</div><p class="fine">${esc(e.message)}</p></div>`);
    }
    if (S.view !== 'financeiro') return;
    S.fin = r;
    const kp = (l, v, cls, sub) => `<div class="card kpi ${cls || ''}"><div class="l">${l}</div><div class="v" style="font-size:1.35rem">${v}</div>${sub ? `<div class="fine">${sub}</div>` : ''}</div>`;
    const tab = (k, l) => `<button class="btn ${S.finTab === k ? 'primary' : ''}" data-act="fin-tab" data-t="${k}">${l}</button>`;
    main(header('Financeiro', ymLabel(S.finYm), `<button class="btn icon" data-act="fin-mes" data-n="-1" aria-label="Mês anterior">${ic('left')}</button><button class="btn" data-act="fin-mes" data-n="0">Este mês</button><button class="btn icon" data-act="fin-mes" data-n="1" aria-label="Próximo mês">${ic('right')}</button>`) + `
      <div class="kpis">${kp('Recebido', brl(r.recebido), 'k-green', r.receipts.length + ' lançamento' + (r.receipts.length === 1 ? '' : 's'))}
        ${kp('Imposto', r.imposto == null ? '<span style="font-size:1rem">configure</span>' : brl(r.imposto), '', r.imposto == null ? 'em Configurações' : 'Simples Nacional, ' + String(r.imposto_pct).replace('.', ',') + '%')}
        ${kp('Repasses', brl(r.repasses), '', r.profs.length + ' profissiona' + (r.profs.length === 1 ? 'l' : 'is'))}
        ${kp('Fica pra clínica', brl(r.resultado), r.resultado < 0 ? 'k-red' : '', 'recebido menos imposto e repasses')}</div>
      <div class="toolbar" style="gap:6px;flex-wrap:wrap">${tab('resumo', 'Recebimentos')}${tab('receber', 'A receber' + (r.pendentes.length ? ' (' + r.pendentes.length + ')' : ''))}${tab('repasses', 'Repasses')}${tab('config', 'Preços e impostos')}</div>
      <div id="finbody"></div>`);
    paintFin();
  }
  /* ---------- planilhas com senha (Excel criptografado, o mesmo do "Proteger com senha" do Excel) ---------- */
  function loadXP() {
    if (window.XlsxPopulate) return Promise.resolve(window.XlsxPopulate);
    return S._xp = S._xp || new Promise((ok, no) => {
      const sc = document.createElement('script'); sc.src = 'xlsx-populate.min.js?v=1.21.0';
      sc.onload = () => ok(window.XlsxPopulate); sc.onerror = () => { S._xp = null; no(new Error('Não consegui carregar o gerador de planilhas. Confira a internet.')); };
      document.head.appendChild(sc);
    });
  }
  const senhaRuim = v => { v = String(v || ''); return v.length < 8 ? 'A senha precisa ter pelo menos 8 caracteres.' : /^(\d)\1+$|^(12345678|123456789|senha123|password)$/i.test(v) ? 'Essa senha é fácil demais.' : ''; };
  async function xlsxSenha(nomeAba, rows, senha, opts) {
    opts = opts || {};
    const XP = await loadXP(), wb = await XP.fromBlankAsync(), sh = wb.sheet(0).name(nomeAba);
    sh.cell('A1').value(rows);
    sh.range(1, 1, 1, rows[0].length).style({ bold: true, fill: { type: 'solid', color: '14284B' }, fontColor: 'FFFFFF' });
    (opts.widths || []).forEach((w, i) => sh.column(i + 1).width(w));
    const semFundo = { type: 'pattern', pattern: 'none' };   // todo estilo leva o fundo explícito: arquivo 100% válido pro Excel
    if (rows.length > 1) sh.range(2, 1, rows.length, rows[0].length).style({ fill: semFundo });
    (opts.money || []).forEach(c => { if (rows.length > 1) sh.range(2, c, rows.length, c).style({ numberFormat: '"R$" #,##0.00', fill: semFundo }); });
    if (opts.boldLast && rows.length > 1) sh.range(rows.length, 1, rows.length, rows[0].length).style({ bold: true, fill: semFundo });
    return wb.outputAsync({ type: opts.type || 'blob', password: senha });
  }
  function baixar(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  const CONT_OPTS = { widths: [19, 30, 28, 16, 30, 46, 14, 13, 13], money: [8], boldLast: true };
  async function contadorBaixar() {
    const f = document.querySelector('form[data-submit="contador"]');
    const senha = f ? f.csenha.value : '';
    const ruim = senhaRuim(senha);
    if (ruim) return toast(ruim + ' Defina a senha do contador antes de baixar.', true);
    const rep = S._cont || await LM.contadorReport(S.G, cfg, S.finYm);
    baixar(await xlsxSenha('Recebimentos', LM.contadorRows(rep), senha, CONT_OPTS), `Recebimentos_${S.finYm}_contador.xlsx`);
    toast('Planilha baixada. Ela abre com a senha do contador.');
  }
  async function contadorForm() {
    modal('Enviar ao contador', '<div class="loading"><span class="spin"></span>Montando a lista do mês...</div>', '<button type="button" class="btn" data-act="close">Fechar</button>');
    let rep, k;
    try { [rep, k] = await Promise.all([LM.contadorReport(S.G, cfg, S.finYm), LM.getFinConf(S.G, cfg)]); }
    catch (e) { return modal('Enviar ao contador', `<div class="note bad">${esc(e.message)}</div>`, '<button type="button" class="btn" data-act="close">Fechar</button>'); }
    S._cont = rep;
    const ja = k.envio_feito_mes === S.finYm && k.envio_feito ? `<div class="note warn">Este mês já foi enviado em ${new Date(k.envio_feito).toLocaleString('pt-BR')} pra ${esc(k.envio_feito_para || '')}. Pode mandar de novo se mudou algo.</div>` : '';
    modal('Enviar ao contador · ' + ymLabel(S.finYm), `${ja}
      <div class="kpis" style="grid-template-columns:repeat(2,1fr)"><div class="card kpi"><div class="l">Pagamentos (= notas)</div><div class="v">${rep.linhas.length}</div></div><div class="card kpi k-green"><div class="l">Total</div><div class="v">${brl(rep.total)}</div></div></div>
      ${rep.semCpf.length ? `<div class="note bad">Sem CPF do responsável: <b>${rep.semCpf.map(esc).join(', ')}</b>. Dá pra enviar assim, mas o contador vai pedir. Preencha em Pacientes.</div>` : rep.linhas.length ? '<div class="note ok">Todos os pagamentos têm CPF.</div>' : ''}
      <p class="fine">Cada pagamento é uma linha e uma nota. Ex.: avulsa de R$ 80 num dia e o pacote de R$ 220 depois saem como duas notas separadas.</p>
      <div class="grid2"><div class="field"><label>Nome do contador</label><input name="cnome" value="${esc(k.contador_nome || '')}"></div>
        <div class="field"><label>E-mail do contador <span class="req">*</span></label><input type="email" name="cmail" value="${esc(k.contador_email || '')}" required></div></div>
      <div class="field"><label>Senha da planilha <span class="req">*</span></label>
        <div style="display:flex;gap:6px"><input type="password" name="csenha" value="${esc(k.contador_senha || '')}" autocomplete="new-password" minlength="8" style="flex:1"><button type="button" class="btn small" data-act="ver-senha">Mostrar</button></div>
        <div class="fine">Combine essa senha com o contador por WhatsApp ou telefone, <b>nunca por e-mail</b>. Ela fica guardada aqui e vale pros próximos meses. A Relação com CPF dos pacientes usa a mesma.</div></div>
      <div id="contres"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button type="button" class="btn" data-act="contador-csv">Baixar planilha</button><button class="btn primary" type="submit" ${rep.linhas.length ? '' : 'disabled'}>Enviar por e-mail</button>`, { form: 'contador' });
  }
  async function submitContador(f) {
    const d = Object.fromEntries(new FormData(f)), box = document.getElementById('contres'), btn = f.querySelector('button[type=submit]');
    const mail = String(d.cmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) { box.innerHTML = '<div class="note bad">Confira o e-mail do contador.</div>'; return; }
    const ruim = senhaRuim(d.csenha); if (ruim) { box.innerHTML = `<div class="note bad">${ruim}</div>`; return; }
    const c = await loadClinic();
    if (!c.emailUrl || !SCRIPT_RE.test(c.emailUrl)) { box.innerHTML = '<div class="note bad">O robô de e-mails não está ligado. Veja em Equipe > E-mails automáticos.</div>'; return; }
    btn.disabled = true; box.innerHTML = '<div class="note info"><span class="spin"></span> Protegendo a planilha e enviando...</div>';
    try {
      const arquivo = await xlsxSenha('Recebimentos', LM.contadorRows(S._cont), d.csenha, Object.assign({ type: 'base64' }, CONT_OPTS));
      await LM.setFinConf(S.G, cfg, { contador_nome: String(d.cnome || '').trim(), contador_email: mail, contador_senha: d.csenha, envio_pedido: new Date().toISOString(), envio_mes: S.finYm }, S.user.email, S.role.staff);
      const r = await (await fetch(c.emailUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'contador', m: S.finYm, arquivo, nome: `Recebimentos_${S.finYm}.xlsx` }) })).json();
      if (!r.ok) throw new Error(r.msg || 'O robô não conseguiu enviar.');
      closeModal(); toast(`Enviado pra ${r.para}: ${r.n} pagamento(s), ${brl(r.total)}. Planilha protegida por senha.`);
    } catch (e) { btn.disabled = false; box.innerHTML = `<div class="note bad">Não foi enviado: ${esc(e.message)}. Se o robô ainda não está na versão 1.7, atualize em Equipe > E-mails automáticos.</div>`; }
  }
  function paintFin() {
    const r = S.fin, el = document.getElementById('finbody'); if (!el) return;
    if (S.finTab === 'resumo') {
      const semNF = S.finSemNF ? r.receipts.filter(x => !x.nf_numero) : r.receipts;
      el.innerHTML = `<div class="toolbar"><label class="check" style="margin:0"><input type="checkbox" data-change="fin-nf" ${S.finSemNF ? 'checked' : ''}> Só os sem nota fiscal (${r.semNF})</label><span class="sp"></span>
          <button class="btn small primary" data-act="contador">Enviar ao contador</button><a class="btn small" href="https://www.nfse.gov.br/EmissorNacional" target="_blank" rel="noopener">Abrir o Emissor Nacional de NFS-e</a></div>
        <div class="card">${semNF.length ? `<table class="tbl"><thead><tr><th>Data</th><th>Paciente</th><th>O quê</th><th>Forma</th><th style="text-align:right">Valor</th><th>Nota fiscal</th><th></th></tr></thead><tbody>${semNF.map(x => { const i = r.receipts.indexOf(x); return `<tr>
          <td>${br(x.data)}</td><td><div class="n">${esc(x.paciente_nome)}</div><div class="s">por ${esc(x.lancado_por)}</div></td><td>${esc(tipoTxt(x))}${x.obs ? `<div class="s">${esc(x.obs)}</div>` : ''}</td><td>${esc(x.forma)}</td>
          <td style="text-align:right"><b>${brl(x.valor)}</b></td>
          <td>${x.nf_numero ? `<span class="chip green">nº ${esc(x.nf_numero)}</span>` : `<button class="btn small" data-act="fin-nf" data-i="${i}">Registrar nº</button>`}</td>
          <td style="text-align:right"><button class="btn small ghost" data-act="fin-undo" data-i="${i}">Excluir</button></td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Nenhum recebimento neste mês.</div>'}</div>
        <p class="fine" style="margin-top:10px">A nota é emitida no Emissor Nacional (gratuito, com o gov.br da clínica). Depois de emitir, registre o número aqui pra controlar o que falta.</p>`;
    } else if (S.finTab === 'receber') {
      el.innerHTML = `<div class="card">${r.pendentes.length ? `<table class="tbl"><thead><tr><th>Paciente</th><th>O quê</th><th style="text-align:right">Valor de tabela</th><th></th></tr></thead><tbody>${r.pendentes.map((x, i) => x.tipo === 'cobranca' ? `<tr>
          <td><div class="n">${esc(x.patientName)}</div></td><td><span class="chip amber">A pagar</span> ${esc(tipoTxt(x.rec))} · vence ${br(x.vencimento)}</td>
          <td style="text-align:right">${brl(x.valor)}</td><td style="text-align:right;white-space:nowrap"><button class="btn small primary" data-act="fin-ok" data-i="${i}">Pago</button><button class="btn small ghost" data-act="fin-del" data-i="${i}">Excluir</button></td></tr>` : `<tr>
          <td><div class="n">${esc(x.patientName)}</div></td><td>${x.tipo === 'pacote' ? 'Sem pacote com ' + esc(x.prof_nome || '') + ': ' + x.datas.map(d => br(dateOf(d)).slice(0, 5)).join(', ') : `Sessão de ${br(dateOf(x.start))} ${hhmm(x.start)} (sem lançamento)${x.status === 'falta_dia' ? ' <span class="chip st-falta">falta não justificada</span>' : ''}`}</td>
          <td style="text-align:right">${brl(x.valor)}</td><td style="text-align:right"><button class="btn small" data-act="pay-open" data-p="${esc(x.patientId)}" ${x.tipo === 'sessao' ? `data-ref="${esc(x.ref)}"` : `data-prof="${esc(x.prof_email || '')}"`}>Lançar</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nada em aberto neste mês.</div>'}</div>
        <p class="fine" style="margin-top:10px">Cobranças lançadas e ainda não pagas, sessão particular que já aconteceu (ou falta no dia) sem nenhum lançamento, e sessão de paciente de pacote que não entrou em nenhum pacote. Plano de saúde fica de fora por enquanto.</p>`;
    } else if (S.finTab === 'repasses') {
      el.innerHTML = r.profs.length ? r.profs.map((b, i) => `<div class="card pad" style="margin-bottom:12px"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <div style="flex:1;min-width:200px"><b>${esc(b.nome)}</b><div class="fine">${b.semRepasse ? 'Não recebe repasse' : b.servicos.length ? b.servicos.map(x => `${esc(x.nome)}: ${x.sessoes} × ${brl(x.unit)}${x.unit ? '' : ' <span style="color:var(--amber)">(sem valor de repasse na tabela)</span>'}`).join(' · ') : esc(LM.AREA_NOMES[b.area] || '')}</div></div>
          <div class="fine">${b.realizadas} realizada${b.realizadas === 1 ? '' : 's'} · ${b.faltas_dia} falta${b.faltas_dia === 1 ? '' : 's'} não justificada${b.faltas_dia === 1 ? '' : 's'} · ${b.justificadas} justificada${b.justificadas === 1 ? '' : 's'}${b.canceladas ? ' · ' + b.canceladas + ' cancelada' + (b.canceladas === 1 ? '' : 's') + ' (plano)' : ''}${b.futuras ? ' · ' + b.futuras + ' ainda marcada' + (b.futuras === 1 ? '' : 's') : ''}</div>
          <div style="text-align:right;min-width:120px"><b style="font-size:1.1rem">${brl(b.valor)}</b><div class="fine">${b.pago ? (b.pago >= b.valor ? '<span style="color:var(--green)">pago</span>' : 'pago ' + brl(b.pago)) : 'a pagar'}</div></div>
          <button class="btn small" data-act="rep-pay" data-i="${i}">Registrar pagamento</button><button class="btn small" data-act="rep-doc" data-i="${i}">Demonstrativo</button><button class="btn small ghost" data-act="rep-det" data-i="${i}">Ver sessões</button></div>
          <div id="repdet${i}" class="hidden" style="margin-top:10px">${b.sessoes.map(x => `<div class="fine">${br(dateOf(x.start))} ${hhmm(x.start)} · ${esc(x.patientName)} · ${esc(x.servicoNome)} · ${ST_LABEL[x.status]}${x.status === 'justificada' || x.status === 'cancelada' ? ' (não conta)' : x.status === 'futura' ? '' : ' · ' + brl(x.unit)}</div>`).join('')}
          ${b.pagamentos.map(p => `<div class="fine" style="color:var(--green)">Pago ${brl(p.valor)} em ${br(p.pago_em)}${p.comprovante ? ' · ' + esc(p.comprovante) : ''}</div>`).join('')}</div></div>`).join('') +
        '<p class="fine">Conta sessão realizada e falta não justificada. Falta justificada e falta de plano de saúde (cancelado) não contam. Sessão com 2 profissionais conta pros dois. O repasse do mês é pago no dia 5 do mês seguinte.</p>'
        : '<div class="card"><div class="empty">Nenhuma sessão neste mês.</div></div>';
    } else {
      el.innerHTML = '<div class="card pad"><span class="spin"></span> Carregando...</div>';
      Promise.all([LM.getPrices(S.G, cfg), LM.getFinConfig(S.G, cfg)]).then(([pr, fc]) => {
        if (S.finTab !== 'config' || !document.getElementById('finbody')) return;
        const num = v => v === '' || isNaN(v) ? '' : String(v).replace('.', ',');
        el.innerHTML = `<form data-submit="fincfg" novalidate><div class="card"><table class="tbl"><thead><tr><th>Serviço</th><th>Sessão avulsa</th><th>Pacote</th><th>Sessões no pacote</th><th>Repasse por sessão</th></tr></thead><tbody>${pr.map(p => {
          const rp = fc.repasses.find(x => x.area === p.area) || {};
          return `<tr><td>${LM.AREA_NOMES[p.area] ? `<b>${esc(LM.AREA_NOMES[p.area])}</b>` : `<input name="nome_${p.area}" value="${esc(p.nome)}" maxlength="60" style="max-width:220px">`}</td><td><input name="s_${p.area}" value="${num(p.sessao)}" inputmode="decimal" style="max-width:110px"></td><td><input name="p_${p.area}" value="${num(p.pacote)}" inputmode="decimal" style="max-width:110px"></td>
            <td><input name="n_${p.area}" value="${p.sessoes_pacote}" type="number" min="1" max="31" style="max-width:80px"></td><td><input name="r_${p.area}" value="${num(rp.valor_sessao)}" inputmode="decimal" style="max-width:110px"></td></tr>`;
        }).join('')}</tbody></table>
          <div class="pad" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--line)"><input id="novoserv" placeholder="Novo serviço. Ex.: Devolutiva, Avaliação fono" maxlength="60" style="max-width:320px"><button type="button" class="btn small" data-act="serv-add">Adicionar serviço</button>
            <span class="fine">Avaliação neuropsicológica só aparece pra profissional da psicologia.</span></div></div>
        <div class="card pad" style="margin-top:14px"><div class="grid2"><div class="field"><label>Imposto sobre o recebido (%)</label><input name="imposto_pct" value="${num(fc.imposto_pct === '' ? '' : Number(fc.imposto_pct))}" inputmode="decimal" placeholder="Ex.: 6">
          <div class="fine">Simples Nacional: a alíquota efetiva depende do anexo (III ou V, pelo Fator R) e do faturamento dos últimos 12 meses. Pegue o número com o contador. Deixe em branco se ainda não souber.</div></div></div>
          <div class="note info">Os preços aparecem pra recepção quando ela lança um pagamento. O repasse e o imposto só administrador e gerente veem.</div><div id="cfgerr"></div>
          <div style="text-align:right"><button class="btn primary" type="submit">Salvar</button></div></div></form>`;
        S._finCfg = { pr, fc };
      }).catch(e => { el.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; });
    }
  }
  async function submitFinCfg(f) {
    const d = Object.fromEntries(new FormData(f)), { pr, fc } = S._finCfg;
    const err = m => { document.getElementById('cfgerr').innerHTML = `<div class="note bad">${esc(m)}</div>`; };
    const nm = p => (d['nome_' + p.area] || p.nome || '').trim();
    if (pr.some(p => !LM.AREA_NOMES[p.area] && !nm(p))) return err('Dê um nome pra cada serviço.');
    const prices = pr.map(p => ({ area: p.area, nome: nm(p), sessao: d['s_' + p.area] || '', pacote: d['p_' + p.area] || '', sessoes_pacote: d['n_' + p.area] || 4 }));
    const repasses = pr.map(p => ({ area: p.area, nome: nm(p), valor_sessao: d['r_' + p.area] || '' }));
    try {
      await LM.savePrices(S.G, cfg, prices, S.user.email, S.role.staff);
      await LM.saveFinConfig(S.G, cfg, { imposto_pct: d.imposto_pct || '', repasses }, S.user.email, S.role.staff);
    } catch (e) { return err(e.message); }
    toast('Configurações salvas.'); S.finTab = 'config'; viewFinanceiro().catch(fail);
  }
  function servAdd() {
    const inp = document.getElementById('novoserv'), nome = (inp && inp.value || '').trim();
    if (!nome) return toast('Escreva o nome do serviço.', true);
    const C = S._finCfg; if (!C) return;
    if (C.pr.some(p => (p.nome || LM.AREA_NOMES[p.area] || '').toLowerCase() === nome.toLowerCase())) return toast('Esse serviço já existe.', true);
    const key = 's' + Date.now().toString(36);
    const f = document.querySelector('form[data-submit="fincfg"]');
    const keep = Object.fromEntries(new FormData(f));   // não perde o que já foi digitado
    C.pr.push({ area: key, nome, sessao: NaN, pacote: NaN, sessoes_pacote: 4 });
    const tb = f.querySelector('tbody');
    tb.insertAdjacentHTML('beforeend', `<tr><td><input name="nome_${key}" value="${esc(nome)}" maxlength="60" style="max-width:220px"></td><td><input name="s_${key}" inputmode="decimal" style="max-width:110px"></td><td><input name="p_${key}" inputmode="decimal" style="max-width:110px"></td><td><input name="n_${key}" value="4" type="number" min="1" max="31" style="max-width:80px"></td><td><input name="r_${key}" inputmode="decimal" style="max-width:110px"></td></tr>`);
    Object.entries(keep).forEach(([k, v]) => { const x = f.elements[k]; if (x) x.value = v; });
    inp.value = ''; toast('Preencha os valores e clique em Salvar.');
  }
  function repPay(i) {
    const b = S.fin.profs[i]; S._rep = b;
    const falta = Math.max(0, Math.round((b.valor - b.pago) * 100) / 100);
    modal('Pagamento de repasse', `<div class="ptbox"><b>${esc(b.nome)}</b><span>${ymLabel(S.fin.ym)} · ${b.servicos.map(x => `${x.sessoes} ${esc(x.nome)} × ${brl(x.unit)}`).join(' + ') || '0 sessões'} = ${brl(b.valor)}</span>${b.pago ? `<span>Já pago: ${brl(b.pago)}</span>` : ''}</div>
      <div class="grid2"><div class="field"><label>Valor pago <span class="req">*</span></label><input name="valor" value="${String(falta).replace('.', ',')}" inputmode="decimal"></div><div class="field"><label>Pago em</label><input type="date" name="pago_em" value="${LM.today()}"></div></div>
      <div class="field"><label>Nota fiscal ou recibo do profissional</label><input name="comprovante" placeholder="Ex.: NF 123, recibo, Pix" maxlength="120"></div><div class="field"><label>Observação</label><input name="obs" maxlength="300"></div><div id="reperr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Registrar</button>`, { form: 'rep' });
  }
  /* Demonstrativo do repasse (vai pro profissional conferir e assinar) */
  async function repDoc(i) {
    const b = S.fin.profs[i], clinic = await loadClinic();
    const st = S.role.staff.find(x => LM.normEmail(x.email) === LM.normEmail(b.email)) || {};
    const e = v => esc(v);
    const linhas = b.sessoes.filter(x => x.status !== 'futura').map(x => `<tr><td>${br(dateOf(x.start))} ${hhmm(x.start)}</td><td>${e(x.patientName)}</td><td>${e(x.servicoNome)} · ${ST_LABEL[x.status]}</td><td style="text-align:right">${x.status === 'justificada' || x.status === 'cancelada' ? '-' : brl(x.unit)}</td></tr>`).join('');
    const body = `<table class="mt"><tr><th>Profissional</th><td>${e(b.nome)}${st.registro ? ' · ' + e(st.registro) : ''}</td></tr><tr><th>Mês</th><td>${ymLabel(S.fin.ym)}</td></tr><tr><th>Valor por sessão</th><td>${b.servicos.map(x => `${e(x.nome)}: ${brl(x.unit)}`).join('<br>') || '-'}</td></tr></table>
      <h2>Sessões</h2><table class="mt"><tr><th>Data</th><th>Paciente</th><th>Situação</th><th style="text-align:right">Repasse</th></tr>${linhas}
      <tr><th colspan="3">Total (${b.contam} sessões que contam)</th><th style="text-align:right">${brl(b.valor)}</th></tr></table>
      ${b.pagamentos.length ? '<h2>Pagamentos</h2>' + b.pagamentos.map(p => `<p>${brl(p.valor)} pago em ${br(p.pago_em)}${p.comprovante ? ' · ' + e(p.comprovante) : ''}</p>`).join('') : ''}
      <p style="font-size:9pt;color:#5d6a7b">Conta sessão realizada e falta no dia. Falta avisada com 24h ou mais de antecedência não conta.</p>`;
    await window.LMDocs.output({ title: 'Demonstrativo de repasse', file: 'Repasse_' + S.fin.ym + '_' + b.nome.replace(/\W+/g, '_'), body, prof: { nome: b.nome, especialidade: st.especialidade || '', registro: st.registro || '' }, clinic, responsavel: false, blank: false }, 'pdf');
  }
  function finCsv() {
    const r = S.fin, q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['data', 'paciente', 'tipo', 'referencia', 'forma', 'valor', 'nota_fiscal', 'lancado_por']].concat(r.receipts.map(x => [x.data, x.paciente_nome, LM.TIPOS_REC[x.tipo] || x.tipo, x.referencia, x.forma, String(x.valor).replace('.', ','), x.nf_numero, x.lancado_por]));
    const blob = new Blob(['\ufeff' + rows.map(l => l.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'recebimentos_' + r.ym + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }
  async function submitRep(f) {
    const d = Object.fromEntries(new FormData(f)), b = S._rep;
    try { await LM.payRepasse(S.G, cfg, { mes: S.fin.ym, prof_email: b.email, prof_nome: b.nome, sessoes: b.contam, valor: d.valor, pago_em: d.pago_em, comprovante: d.comprovante, obs: d.obs }, S.user.email, S.role.staff); }
    catch (e) { document.getElementById('reperr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Repasse registrado.'); S.finTab = 'repasses'; viewFinanceiro().catch(fail);
  }

  /* ---------- anamnese pelo link (o responsável preenche antes da consulta) ---------- */
  function paintAnamBox(p) {
    const el = document.getElementById('anambox'); if (!el) return;
    const s = LM.anamStatus(p), dt = iso => when2(iso);
    const temMail = p.aceita_email === 'sim' && p.email1;
    let st;
    if (s.st === 'nenhum') st = `<p class="fine" style="margin:0 0 10px">O responsável recebe um link pra preencher a anamnese pelo celular antes da primeira sessão. ${temMail ? 'A anamnese vai por e-mail para ' + esc(p.email1) + ' e você também pode mandar pelo WhatsApp.' : 'Sem e-mail com aceite: você manda o link pelo WhatsApp.'}</p>`;
    else if (s.st === 'gerando') st = `<div class="note info" style="margin:0 0 10px"><span class="spin"></span> Pedido feito em ${dt(s.em)}. Gerando o link, leva alguns segundos.</div>`;
    else if (s.st === 'enviado') st = `<div class="note info" style="margin:0 0 10px">Link gerado em ${dt(s.em)}. ${s.email ? 'E-mail enviado.' : 'Sem e-mail: mande o link pelo WhatsApp.'} Aguardando o responsável preencher (o link vale 15 dias).</div>`;
    else if (s.st === 'vencido') st = `<div class="note warn" style="margin:0 0 10px">O link de ${dt(s.em)} venceu sem resposta. Mande de novo.</div>`;
    else st = `<div class="note ok" style="margin:0 0 10px">✓ Respondida em ${dt(s.em)}.${isAdmin() ? '' : ' Só administradores leem as respostas.'}</div>`;
    const b = [];
    if (s.st === 'respondida' && isAdmin()) b.push(`<button type="button" class="btn primary small" data-act="anam-resp" data-id="${esc(p.id)}">Ver respostas e encaminhar</button>`);
    if (s.link) {
      b.push(`<button type="button" class="btn small" data-act="anam-copy" data-l="${esc(s.link)}">Copiar link</button>`);
      const wa = LM.waLink(p.telefone, `Olá${p.responsavel ? ', ' + p.responsavel.split(' ')[0] : ''}! Aqui é do Espaço LivreMente. Pra gente conhecer melhor ${p.nome.split(' ')[0]} antes do atendimento, você pode preencher a ficha de anamnese por este link? Leva uns 15 minutos e dá pra fazer pelo celular: ${s.link}`);
      if (wa) b.push(`<a class="btn small" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`);
    }
    if (s.st !== 'gerando') b.push(`<button type="button" class="btn small ${s.st === 'respondida' ? 'ghost' : ''}" data-act="anam-req" data-id="${esc(p.id)}">${s.st === 'nenhum' ? 'Enviar anamnese' : s.st === 'respondida' ? 'Pedir outra anamnese' : 'Enviar de novo'}</button>`);
    if (isAdmin()) b.push(`<button type="button" class="btn small" data-act="anam-lanca" data-id="${esc(p.id)}">Lançar de papel ou arquivo</button>`);
    el.innerHTML = st + `<div class="acts2" style="display:flex;gap:8px;flex-wrap:wrap">${b.join('')}</div>`;
    if (s.st === 'gerando' && !p._poll) { p._poll = 1; setTimeout(() => refreshAnamBox(p.id, 0), 4000); }
  }
  async function refreshAnamBox(id, n) {
    if (!document.getElementById('anambox')) return;
    await ensurePatients(true);
    const p = S.patients.find(x => x.id === id); if (!p) return;
    p._poll = 1; paintAnamBox(p);
    if (LM.anamStatus(p).st === 'gerando' && n < 6) setTimeout(() => refreshAnamBox(id, n + 1), 5000);
    else if (LM.anamStatus(p).st === 'gerando') { const el = document.getElementById('anambox'); if (el) el.insertAdjacentHTML('beforeend', '<p class="fine" style="margin:8px 0 0">O link ainda não ficou pronto. Confira em Equipe > E-mails automáticos se o robô está ligado, ou abra o cadastro de novo daqui a pouco.</p>'); }
  }
  async function anamRequest(el) {
    const p = S.patients.find(x => x.id === el.dataset.id); if (!p) return;
    const c = await loadClinic();
    if (!c.emailUrl) { toast('Antes, configure os e-mails automáticos em Equipe.', true); return; }
    if (LM.anamStatus(p).st !== 'nenhum' && !confirm(LM.anamStatus(p).st === 'respondida' ? 'A anamnese desta família já foi respondida. Pedir outra mesmo assim?' : 'Mandar a anamnese de novo? O link anterior deixa de funcionar.')) return;
    el.disabled = true;
    try { p.anam_pedido = await LM.requestAnamnese(S.G, cfg, p, S.user.email); }
    catch (e) { el.disabled = false; toast(e.message, true); return; }
    p.anam_link = ''; p._poll = 0;
    pingMail('');
    paintAnamBox(p);
  }
  /* ---------- ficha de cadastro pelo link ---------- */
  const cadLink = code => location.origin + location.pathname.replace(/[^/]*$/, '') + 'c.html?c=' + code;
  async function paintCadBox(p) {
    const el = document.getElementById('cadbox'); if (!el) return;
    const s = LM.fichaStatus(p), b = [];
    let fichas = [];
    try { fichas = await LM.listFichas(S.G, cfg, p.id); } catch (e) { /* aba ainda não existe */ }
    if (!document.getElementById('cadbox')) return;
    const pend = fichas.find(f => !f.situacao), ult = fichas.find(f => f.situacao === 'aplicada');
    const pronto = !pend && ((s.st === 'recebida' && fichas[0] && fichas[0].situacao === 'aplicada') || (s.st === 'recepcao' && s.resolvido));
    const nota = (cls, t) => `<div class="note ${cls}" style="margin:0 0 10px">${t}</div>`;
    const bt = (act, t, extra) => `<button type="button" class="btn small ${extra || ''}" data-act="${act}" data-id="${esc(p.id)}">${t}</button>`;
    const segue = ult ? ' O cadastro de hoje continua valendo até você conferir a ficha nova.' : '';
    const imprime = bt('cad-print', 'Imprimir ficha (A5)');
    let st;
    if (pend) {
      st = nota('warn', `<b>Falta você conferir.</b> A família enviou a ficha em ${when2(pend.recebido_em)}. Nada mudou no cadastro ainda.`);
      b.push(`<button type="button" class="btn primary small" data-act="cad-conf" data-id="${esc(p.id)}" data-f="${esc(pend.id)}">Conferir ficha</button>`);
    } else if (pronto) {
      st = nota('ok', s.st === 'recepcao' ? '✓ <b>Concluída.</b> A família preferiu a recepção, e o cadastro já foi atualizado.' : `✓ <b>Concluída.</b> Ficha conferida em ${when2(ult.conferido_em)}. Não precisa fazer mais nada.`);
      b.push(imprime, bt('cad-pedir', 'Pedir atualização dos dados', 'ghost'));
    } else if (s.st === 'enviado') {
      const link = cadLink(s.codigo);
      st = nota('info', `<b>Aguardando a família.</b> Link criado em ${when2(s.em)}, vale ${LM.FICHA_DIAS} dias. Mande pelo WhatsApp: este link não vai por e-mail.${segue}`);
      const wa = LM.waLink(p.telefone, `Olá${p.responsavel ? ', ' + p.responsavel.split(' ')[0] : ''}! Aqui é do Espaço LivreMente. Segue a ficha de cadastro de ${p.nome.split(' ')[0]} pra você conferir e completar pelo celular. O CPF e o endereço são só pra emitir a nota fiscal. Se preferir preencher na recepção, é só avisar pelo próprio link. Ele vale ${LM.FICHA_DIAS} dias: ${link}`);
      if (wa) b.push(`<a class="btn primary small" href="${esc(wa)}" target="_blank" rel="noopener">Mandar no WhatsApp</a>`);
      b.push(`<button type="button" class="btn small" data-act="anam-copy" data-l="${esc(link)}">Copiar link</button>`, bt('cad-cancela', 'Cancelar link', 'ghost'));
    } else if (s.st === 'recepcao') {
      st = nota('warn', `<b>Vai preencher na recepção.</b> A família avisou em ${when2(s.em)}. Imprima a ficha A5 e, depois, lance os dados aqui.`);
      b.push(imprime);
    } else if (s.st === 'vencido') {
      st = nota('warn', `O link de ${when2(s.em)} venceu sem resposta.${segue}`);
      b.push(bt('cad-pedir', 'Criar outro link', 'primary'), imprime);
    } else if (s.st === 'recebida' && fichas[0]) {
      st = nota('info', `A ficha de ${when2(fichas[0].recebido_em)} foi descartada. O cadastro ficou como estava.`);
      b.push(bt('cad-pedir', 'Criar outro link', 'primary'), imprime);
    } else {
      st = '<p class="fine" style="margin:0 0 10px">A família completa os dados pelo celular: responsável, CPF e endereço de quem paga. Depois você confere, e só aí o cadastro muda.</p>';
      b.push(bt('cad-pedir', 'Criar link da ficha', 'primary'), imprime);
    }
    el.innerHTML = st + `<div style="display:flex;gap:8px;flex-wrap:wrap">${b.join('')}</div>`;
  }
  async function cadPedir(el) {
    el.disabled = true;
    try {
      await ensurePatients(true);   // outra pessoa pode ter criado o link, ou a família pode ter acabado de enviar
      const p = S.patients.find(x => x.id === el.dataset.id); if (!p) return;
      const s = LM.fichaStatus(p), fichas = await LM.listFichas(S.G, cfg, p.id);
      if (s.st === 'enviado' || fichas.some(f => !f.situacao)) { await paintCadBox(p); return toast('Já tem uma ficha em andamento pra este paciente.'); }
      if (fichas.some(f => f.situacao === 'aplicada') && !confirm('A ficha desta família já está concluída.\n\nPeça de novo só se algum dado mudou, como endereço ou telefone. O link novo já abre com nome, telefone e e-mail preenchidos.\n\nCriar o link?')) { el.disabled = false; return; }
      await LM.pedirFicha(S.G, cfg, p);
      await paintCadBox(p); toast('Link criado. Agora mande pelo WhatsApp.');
    } catch (e) { el.disabled = false; toast(e.message, true); }
  }
  async function cadCancela(el) {
    if (!confirm('Cancelar este link? Se a família abrir, vai ver que ele não vale mais. O cadastro não muda.')) return;
    el.disabled = true;
    try {
      await ensurePatients(true);
      const p = S.patients.find(x => x.id === el.dataset.id); if (!p) return;
      if (LM.fichaStatus(p).st !== 'enviado') { await paintCadBox(p); return toast('A família já respondeu este link.'); }
      await LM.cancelaFicha(S.G, cfg, p);
      await paintCadBox(p); toast('Link cancelado.');
    } catch (e) { el.disabled = false; toast(e.message, true); }
  }
  async function cadConferir(el) {
    await ensurePatients(true);
    const p = S.patients.find(x => x.id === el.dataset.id); if (!p) return;
    const f = (await LM.listFichas(S.G, cfg, p.id)).find(x => x.id === el.dataset.f && !x.situacao); if (!f) return toast('Essa ficha já foi conferida.', true);
    S._cadConf = { p, f };
    const diff = LM.fichaDiff(p, f.d), muda = diff.filter(x => x.muda);
    modal('Conferir ficha de cadastro', `<div class="ptbox"><b>${esc(p.nome)}</b><span>Enviada pela família em ${when2(f.recebido_em)}</span></div>
      ${muda.length ? `<p class="fine" style="margin:0 0 8px">Em destaque, o que vai mudar no cadastro.</p>` : '<div class="note ok" style="margin:0 0 10px">A ficha confirma o que já está no cadastro.</div>'}
      <table class="tbl"><thead><tr><th>Campo</th><th>No cadastro</th><th>Na ficha</th></tr></thead><tbody>${diff.map(x => `<tr${x.muda ? ' style="background:var(--amber-bg,#fff7e6)"' : ''}><td>${esc(x.l)}</td><td>${esc(x.antes) || '<span class="muted">-</span>'}</td><td>${x.muda ? '<b>' + (esc(x.depois) || '<span class="muted">(apagar)</span>') + '</b>' : esc(x.depois) || '<span class="muted">-</span>'}</td></tr>`).join('')}</tbody></table>
      <p class="fine" style="margin:10px 0 0">A família marcou que leu o aviso de uso dos dados (LGPD)${f.d.lgpd_em ? ' em ' + when2(f.d.lgpd_em) : ''}.</p><div id="caderr"></div>`,
      `<button type="button" class="btn danger" data-act="cad-desc">Descartar</button><span class="sp"></span><button type="button" class="btn" data-act="close">Voltar</button><button type="submit" class="btn primary">${muda.length ? 'Aplicar no cadastro' : 'Marcar como conferida'}</button>`, { form: 'cadconf', wide: true });
  }
  async function submitCadConf(form) {
    const c = S._cadConf; if (!c) return;
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Aplicando...';
    try { await LM.aplicaFicha(S.G, cfg, c.p, c.f, S.user.email); }
    catch (e) { btn.disabled = false; btn.textContent = 'Aplicar no cadastro'; document.getElementById('caderr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Cadastro atualizado. Ficha concluída.'); await ensurePatients(true);
    if (S.view === 'pacientes') { paintPatients(); paintFichasBox().catch(() => {}); }
  }
  async function cadDescartar() {
    const c = S._cadConf; if (!c || !confirm('Descartar esta ficha? O cadastro continua como está.')) return;
    try { await LM.marcaFicha(S.G, cfg, c.f, 'descartada', S.user.email); } catch (e) { return toast(e.message, true); }
    closeModal(); toast('Ficha descartada.'); if (S.view === 'pacientes') paintFichasBox().catch(() => {});
  }
  async function cadPrint(el) {
    const p = S.patients.find(x => x.id === el.dataset.id); if (!p) return;
    const clinic = await loadClinic();
    let ult = null; try { ult = (await LM.listFichas(S.G, cfg, p.id)).find(f => f.situacao === 'aplicada'); } catch (e) { /* */ }
    if (ult) { const s = (S.role.staff || []).find(x => LM.normEmail(x.email) === LM.normEmail(ult.conferido_por)); ult = Object.assign({}, ult, { conferido_por: s ? s.nome : ult.conferido_por }); }
    try { window.LMDocs.fichaCadastro(p, clinic, ult); } catch (e) { toast(e.message, true); }
  }
  /* Anamnese que a família preencheu fora do link (formulário antigo, papel, PDF, foto): cola o texto e confere. */
  function anamLanca(id) {
    const p = S.patients.find(x => x.id === id); if (!p) return;
    S._anLanca = p;
    modal('Lançar anamnese do responsável', `<div class="ptbox"><b>${esc(p.nome)}</b><span>Use quando a família preencheu fora do link: formulário antigo, papel, PDF ou foto.</span></div>
      <div class="grid2"><div class="field"><label>De onde veio</label><select name="fonte"><option value="antigo">Formulário antigo</option><option value="papel">Ficha de papel</option><option value="pdf">PDF</option><option value="foto">Foto</option></select></div>
        <div class="field"><label>Preenchida em</label><input type="date" name="preenchido_em" max="${LM.today()}"></div></div>
      <div class="field"><label>Texto da anamnese</label><textarea name="texto" rows="12" data-input="anam-txt" placeholder="Cole aqui o texto inteiro: cada pergunta numa linha, a resposta embaixo e uma linha em branco antes da próxima pergunta."></textarea>
        <div class="fine">Papel, PDF ou foto: peça ao Claude pra passar a limpo nesse formato e cole aqui. O original continua guardado na pasta da clínica.</div></div>
      <div id="anprev"></div><div id="anerr"></div>`,
      '<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit" disabled>Lançar anamnese</button>', { form: 'anamlanca', wide: true });
  }
  function anamPrev(el) {
    const f = el.form, p = S._anLanca, box = document.getElementById('anprev'); if (!f || !p || !box) return;
    const r = LM.lerAnamTexto(el.value), resp = r.itens.filter(x => String(x.r).trim()).length;
    if (r.preenchido && !f.preenchido_em.value) f.preenchido_em.value = r.preenchido;
    const n = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const partes = n(p.nome).split(/\s+/).filter(x => x.length > 2), txt = n(el.value);
    const nomeOk = !partes.length || partes.filter(x => txt.includes(x)).length >= Math.min(2, partes.length);
    f.querySelector('button[type=submit]').disabled = resp < 3;
    box.innerHTML = !el.value.trim() ? '' : (resp < 3 ? '<div class="note warn">Ainda não achei perguntas e respostas. Deixe uma linha em branco entre uma pergunta e outra.</div>'
      : `<div class="note ${nomeOk ? 'ok' : 'warn'}">${r.itens.length} perguntas, ${resp} com resposta.${r.preenchido ? ' Preenchida em ' + br(r.preenchido) + '.' : ''}${nomeOk ? '' : ` <b>O nome de ${esc(p.nome.split(' ')[0])} não aparece no texto. Confira se é a anamnese certa.</b>`}</div>
        <details style="margin:0 0 10px"><summary class="fine" style="cursor:pointer">Ver como vai ficar</summary>${anamBody({ formato: 'texto', itens: r.itens, fonte: f.fonte.options[f.fonte.selectedIndex].text.toLowerCase() })}</details>`);
  }
  async function submitAnamLanca(f) {
    const p = S._anLanca; if (!p) return;
    const d = Object.fromEntries(new FormData(f)), btn = f.querySelector('button[type=submit]');
    const ja = await LM.listAnamResponses(S.G, cfg, p.id).catch(() => []);
    if (ja.length && !confirm(`${p.nome} já tem ${ja.length === 1 ? 'uma anamnese do responsável' : ja.length + ' anamneses do responsável'} no sistema. Lançar mais esta?`)) return;
    btn.disabled = true;
    try { await LM.lancaAnamneseResp(S.G, cfg, p, d, S.user.email, S.role.staff); }
    catch (e) { btn.disabled = false; document.getElementById('anerr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Anamnese lançada. Agora é só encaminhar.');
    await ensurePatients(true);
    anamResponses(p.id).catch(fail);
  }
  async function anamResponses(id) {
    const p = S.patients.find(x => x.id === id); if (!p) return;
    const list = await LM.listAnamResponses(S.G, cfg, id);
    if (!list.length) return modal('Anamnese do responsável', '<div class="note warn">Não achei as respostas. Peça para a conta da clínica entrar no sistema (ela libera a planilha das anamneses para os administradores).</div>', '<button class="btn" data-act="close">Fechar</button>');
    S._anamResp = list[0];
    const r = list[0];
    const enc = r.enc.length ? `<div class="note info">Encaminhada para: ${r.enc.map(x => `<b>${esc(x.nome)}</b> (${br(String(x.em).slice(0, 10))})`).join(', ')}</div>` : '';
    modal(esc(p.nome), `<div class="ptbox"><b>${esc(p.nome)}</b><span>Nascimento: ${p.nascimento ? br(p.nascimento) + ' (' + age(p.nascimento) + ')' : 'não informado'}</span><span>Preenchida pelo responsável em ${r.d.formato === 'texto' ? br(String(r.respondido_em).slice(0, 10)) + ' (' + esc(r.d.fonte || 'outro formulário') + ')' : when2(r.respondido_em)}</span></div>${enc}${anamBody(r.d)}`,
      `<button class="btn" data-act="anam-resp-pdf">PDF / Imprimir</button><span class="sp"></span><button class="btn" data-act="close">Fechar</button><button class="btn primary" data-act="anam-fwd">Encaminhar</button>`, { wide: true, sub: 'Anamnese do responsável' });
  }
  function anamForward() {
    const r = S._anamResp; if (!r) return;
    const ps = atendem().filter(s => s.evoId);
    if (!ps.length) return toast('Nenhum profissional com planilha de evoluções ainda.', true);
    const ja = e => r.enc.find(x => LM.normEmail(x.email) === LM.normEmail(e));
    const quer = window.LM_ANAM.valor(r.d.terapias);
    modal('Encaminhar anamnese', `<p class="fine" style="margin-top:0">A anamnese aparece na aba <b>Anamneses</b> de cada profissional escolhido. Ele pode ler, imprimir e complementar.${quer ? '<br>O responsável marcou interesse em: <b>' + esc(quer) + '</b>.' : ''}</p>
      <div class="checks">${ps.map(s => { const j = ja(s.email); return `<label class="check"><input type="checkbox" name="fwd" value="${esc(s.email)}" ${j ? 'disabled checked' : ''}> ${esc(s.nome)}${s.especialidade ? ' · ' + esc(s.especialidade) : ''}${j ? ` <span class="chip gray">já encaminhada</span>` : ''}</label>`; }).join('')}</div><div id="fwderr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Encaminhar</button>`, { form: 'fwd' });
  }
  async function submitForward(f) {
    const r = S._anamResp;
    const emails = [...f.querySelectorAll('input[name=fwd]:checked:not(:disabled)')].map(x => x.value);
    const targets = atendem().filter(s => emails.includes(s.email)).map(s => ({ email: s.email, nome: s.nome, evoId: s.evoId }));
    const btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    try { await LM.forwardAnamnese(S.G, cfg, r, targets, S.user.email, S.role.staff); }
    catch (e) { if (btn) btn.disabled = false; document.getElementById('fwderr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast(targets.length > 1 ? 'Anamnese encaminhada para ' + targets.length + ' profissionais.' : 'Anamnese encaminhada para ' + targets[0].nome + '.');
  }
  async function anamRespPdf() {
    const r = S._anamResp; if (!r) return;
    const clinic = await loadClinic();
    const rec = { paciente_nome: r.paciente_nome, nascimento: r.nascimento, data_atendimento: String(r.respondido_em).slice(0, 10), evolucao: JSON.stringify(Object.assign({}, r.d, { origem: 'responsavel' })) };
    const doc = window.LMDocs.anamneseDoc(rec, { nome: r.enc.map(x => x.nome).join(', ') || 'ainda não encaminhada' }, clinic);
    await window.LMDocs.output(doc, 'pdf');
  }

  /* ---------- e-mails automáticos (robô no Apps Script da conta da clínica) ---------- */
  const SCRIPT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  function pingMail(seriesId, pat) {
    loadClinic().then(c => {
      if (!c.emailUrl || !SCRIPT_RE.test(c.emailUrl)) return;
      fetch(c.emailUrl + '?a=ping&s=' + encodeURIComponent(seriesId || ''), { mode: 'no-cors' }).catch(() => {});
      if (pat && pat.aceita_email === 'sim' && pat.email1) toast('Sessão marcada. O e-mail de aviso pra ' + pat.email1 + ' sai no horário comercial (seg a sex 8h às 18h, sáb 8h às 12h).');
      else if (pat && pat.email1) toast('Sessão marcada. Sem o aceite de e-mail, a família não recebe aviso. Se marcar o aceite depois, o aviso sai com as próximas sessões.');
    }).catch(() => {});
  }
  async function avisoMail(ids) {
    const c = await loadClinic();
    if (!c.emailUrl || !SCRIPT_RE.test(c.emailUrl) || !ids.length) return;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try { await fetch(c.emailUrl + '?a=aviso&ids=' + encodeURIComponent(ids.join(',')), { mode: 'no-cors', signal: ctl.signal }); }
    finally { clearTimeout(t); }
  }
  async function mailStatus(url) {
    if (!url) return null;
    try { const r = await fetch(url + '?a=status', { cache: 'no-store' }); return await r.json(); }
    catch (e) { return { unknown: true }; }
  }
  const when2 = iso => { const ms = LM.msOf(iso); return isNaN(ms) ? '' : br(LM.localParts(ms).date) + ' às ' + LM.localParts(ms).time; };
  function mailSummary(url, st) {
    if (!url) return 'Desligado. Configure para o responsável receber o aviso de agendamento e o lembrete 1 dia antes.';
    if (!st || st.unknown) return '<span class="chip">Endereço salvo</span> Não consegui checar o robô daqui. Se os e-mails não chegarem, abra Configurar.';
    if (!st.ligado) return '<span class="chip amber">Falta instalar</span> Rode a função "instalar" no Apps Script (passo 6).';
    if (st.erro) return `<span class="chip red">Atenção</span> ${esc(st.erro)}`;
    return `<span class="chip green">Ligado</span> Última verificação ${st.ultimo ? when2(st.ultimo) : 'ainda não rodou'} · ${st.cota} envios livres hoje${st.comercial === false ? ' · <span class="chip amber">fora do horário comercial: e-mails esperando</span>' : ''}${st.naFila ? ' · ' + st.naFila + ' aviso(s) na fila' : ''}`;
  }
  async function mailCode(url) {
    const r = await fetch('robo-email.gs?v=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('Não achei o arquivo robo-email.gs no site. Confira se ele foi enviado pro GitHub.');
    const conf = { URL: url || '', SITE: location.href.replace(/[?#].*$/, '').replace(/\/[^/]*$/, ''), SHEET_ID: cfg.SHEET_ID, DIRECTORY: cfg.DIRECTORY, ROOMS: cfg.ROOMS };
    return '/* Gerado pelo sistema em ' + new Date().toLocaleString('pt-BR') + ' */\nvar CONFIG = ' + JSON.stringify(conf, null, 2) + ';\n\n' + (await r.text());
  }
  async function mailSetup() {
    const c = await loadClinic(true);
    const url = c.emailUrl || '';
    const step = (n, t, b) => `<li><b>${t}</b><div>${b}</div></li>`;
    modal('E-mails automáticos', `
      <p class="fine" style="margin-top:0">Um pequeno robô do Google, que roda na conta da clínica e é gratuito. Ele manda o aviso quando a sessão é marcada, o lembrete às 8h da véspera e recebe as respostas do responsável (confirmar, reagendar ou cancelar), que aparecem na tela <b>Confirmações</b>. Só recebe quem tem e-mail no cadastro e o aceite marcado.</p>
      <div class="note info" style="margin-bottom:14px">Faça tudo logado no Google com a <b>conta da clínica</b> (${esc(cfg.CLINIC_ACCOUNT || 'sistemalivremente@gmail.com')}). É ela que envia os e-mails.</div>
      <ol class="steps">
        ${step(1, 'Crie o projeto', 'Abra <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a> (abre um projeto novo). Clique em "Projeto sem título" e dê o nome <b>LivreMente E-mails</b>.')}
        ${step(2, 'Ligue a agenda', 'Na coluna da esquerda, ao lado de <b>Serviços</b>, clique no <b>+</b>, escolha <b>Google Calendar API</b> e clique em Adicionar.')}
        ${step(3, 'Cole o código', 'Apague tudo o que estiver no editor, clique em <b>Copiar código</b> aqui embaixo, cole lá e salve (Ctrl+S).')}
        ${step(4, 'Publique', 'Clique em <b>Implantar</b> > <b>Nova implantação</b> > engrenagem > <b>App da Web</b>. Executar como: <b>Eu</b>. Quem pode acessar: <b>Qualquer pessoa</b>. Clique em Implantar e autorize (Avançado > Acessar). Copie o <b>URL do app da Web</b>.')}
        ${step(5, 'Cole o URL aqui', `<div class="toolbar" style="margin:6px 0 0"><input id="mailurl" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(url)}" style="flex:1;min-width:220px"><button class="btn primary" data-act="mail-save">Salvar URL</button></div><div id="mailurlres"></div>`)}
        ${step(6, 'Instale', 'Com o URL salvo, clique em <b>Copiar código</b> de novo, substitua o código no Apps Script e salve. No menu de cima do editor, escolha a função <b>instalar</b> e clique em <b>Executar</b>. Autorize. Chegam 2 e-mails de exemplo na conta da clínica.')}
      </ol>
      <div class="toolbar" style="margin:4px 0 8px"><button class="btn" data-act="mail-copy">Copiar código</button><button class="btn" data-act="mail-check">Verificar funcionamento</button><span class="fine" id="mailcodeinfo">${url ? 'O código já vai com o URL salvo.' : 'Ainda sem URL: depois do passo 5, copie de novo.'}</span></div>
      <div id="mailcheck"></div>
      <details class="fine" style="margin-top:12px"><summary>Bom saber</summary><ul style="margin:8px 0 0;padding-left:18px">
        <li>O Google libera cerca de 100 e-mails por dia numa conta gratuita. Dá pra uma clínica no começo.</li>
        <li>O robô nunca apaga sessão. Quando o responsável cancela, a sessão fica marcada como "Cancelou" e a recepção decide.</li>
        <li>Os links dos e-mails são assinados: só quem recebeu consegue responder por aquela sessão.</li>
        <li>A página de resposta mostra um aviso do Google no topo ("criado por um usuário do Apps Script"). Isso é do Google e não dá pra tirar na conta gratuita.</li>
        <li>Se eu mandar uma versão nova do robô: copie o código, cole, salve e em Implantar > Gerenciar implantações > lápis > Versão: Nova versão > Implantar.</li>
        <li>Para parar os envios: no Apps Script, rode a função <b>desligar</b>.</li></ul></details>`,
      `<span class="sp"></span><button class="btn" data-act="close">Fechar</button>`, { wide: true });
  }

  /* ---------- confirmações ---------- */
  const dayLabel = d => d === LM.today() ? 'Hoje' : d === LM.localParts(Date.now() + 86400000).date ? 'Amanhã' : fmtDate(d);
  async function viewConfirmacoes() {
    await ensurePatients(true);   // sempre fresco: o telefone pode ter mudado em outro aparelho
    await loadClinic().catch(() => {});
    S.confHours = S.confHours || 48;
    const items = await LM.listUpcoming(S.G, cfg, S.confHours);
    if (S.view !== 'confirmacoes') return;
    S.conf = items;
    const sel = h => `<option value="${h}" ${S.confHours === h ? 'selected' : ''}>${h === 168 ? 'Próximos 7 dias' : 'Próximas ' + h + 'h'}</option>`;
    main(header('Confirmações', 'Sessões que estão chegando e quem ainda não confirmou', `<select data-change="conf-h">${[24, 48, 72, 168].map(sel).join('')}</select><button class="btn" data-act="conf-reload">Atualizar</button>`) + `
      <div class="kpis" id="confk"></div>
      <div id="conflist"></div>
      <p class="fine" style="margin-top:10px">O botão do WhatsApp abre a conversa com a mensagem pronta. Você só aperta enviar e depois marca como confirmada aqui.</p>`);
    paintConf();
  }
  function waText(a, p) {
    const d = dateOf(a.start);
    const resp = String((p && p.responsavel) || '').trim().split(/\s+/)[0];
    return `Oi${resp ? ', ' + resp : ''}! Tudo bem? Aqui é do Espaço LivreMente Terapias. Passando pra confirmar a sessão de ${a.patientName}, ${fmtDate(d).split(',')[0].toLowerCase()} (${d.slice(8, 10)}/${d.slice(5, 7)}) às ${hhmm(a.start)}, com ${a.therapistName}. Você consegue confirmar a presença? Obrigado!`;
  }
  const cfgMail = () => !!(S.clinic && S.clinic.emailUrl);
  function confChip(conf, by) {
    const viaMail = by === 'e-mail do responsável' ? ' <span class="via">pelo e-mail</span>' : '';
    if (conf === 'confirmada') return '<span class="chip green">Confirmada</span>' + viaMail;
    if (conf === 'nao_vem') return '<span class="chip red">Não vem</span>';
    if (conf === 'cancelou') return '<span class="chip red">Cancelou</span>' + viaMail;
    if (conf === 'reagendar') return '<span class="chip amber">Quer reagendar</span>' + viaMail;
    return '<span class="chip">Pendente</span>';
  }
  function paintConf() {
    const el = document.getElementById('conflist'); if (!el) return;
    const items = S.conf || [];
    const n = f => items.filter(f).length;
    const pend = n(a => !a.conf), ok = n(a => a.conf === 'confirmada'), re = n(a => a.conf === 'reagendar'), no = n(a => a.conf === 'nao_vem' || a.conf === 'cancelou');
    const k = document.getElementById('confk');
    const kp = (l, v, cls, sub) => `<div class="card kpi ${cls}"><div class="l">${l}</div><div class="v">${v}${sub ? ` <small>${sub}</small>` : ''}</div></div>`;
    if (k) k.innerHTML = kp('Pendentes', pend, pend ? 'k-amber' : '', 'de ' + items.length) + kp('Confirmadas', ok, ok ? 'k-green' : '') + kp('Querem reagendar', re, re ? 'k-amber' : '') + kp('Não vêm / cancelaram', no, no ? 'k-red' : '');
    if (!items.length) { el.innerHTML = '<div class="card"><div class="empty">Nenhuma sessão nesse período.</div></div>'; return; }
    const days = []; items.forEach((a, i) => { const d = dateOf(a.start); let g = days.find(x => x.d === d); if (!g) days.push(g = { d, list: [] }); g.list.push(i); });
    el.innerHTML = days.map(g => `<h3 style="margin:18px 0 8px">${esc(dayLabel(g.d))}</h3><div class="card"><table class="tbl conf-tbl"><tbody>` + g.list.map(i => {
      const a = items[i], p = S.patients.find(x => x.id === a.patientId);
      const link = LM.waLink(p && p.telefone, waText(a, p));
      const chip = confChip(a.conf, a.confBy);
      const mail = a.mailSent === 'sem-email' || (!a.mailSent && (!(p && p.aceita_email === 'sim') || a.conf === 'cancelou' || a.conf === 'nao_vem' || !(cfgMail()))) ? '' :
        `<span class="mailinfo" title="E-mails automáticos">${ic('mail')}${a.remSent && a.remSent !== 'sem-email' ? 'Lembrete enviado' : a.mailSent && a.mailSent !== 'sem-email' ? 'Aviso enviado' : 'E-mail na fila'}</span>`;
      return `<tr><td style="width:72px"><b>${hhmm(a.start)}</b></td>
        <td><div class="n">${esc(a.patientName)}</div><div class="s">${esc(a.therapistName)} · ${esc(roomLabel(a.roomKey))}${p && p.responsavel ? ' · ' + esc(p.responsavel) : ''}</div>
          ${a.confObs ? `<div class="recado">“${esc(a.confObs)}”</div>` : ''}</td>
        <td>${chip}${mail ? '<div>' + mail + '</div>' : ''}</td>
        <td class="cact"><div class="acts2">
          ${link ? `<a class="btn small" href="${link}" target="_blank" rel="noopener">WhatsApp</a>` : `<button class="btn small" disabled title="Falta um telefone válido no cadastro">Sem WhatsApp</button>`}
          ${a.conf !== 'confirmada' ? `<button class="btn small" data-act="conf-set" data-i="${i}" data-s="confirmada">Confirmar</button>` : ''}
          ${a.conf !== 'nao_vem' && a.conf !== 'cancelou' ? `<button class="btn small" data-act="conf-set" data-i="${i}" data-s="nao_vem">Não vem</button>` : ''}
          ${a.conf ? `<button class="btn small ghost" data-act="conf-set" data-i="${i}" data-s="">Desfazer</button>` : ''}
          <button class="btn small danger" data-act="conf-cancel" data-i="${i}">Cancelar sessão</button></div></td></tr>`;
    }).join('') + '</tbody></table></div>').join('');
  }

  /* ---------- equipe ---------- */
  async function viewEquipe() {
    S.role.staff = await LM.listStaff(S.G, cfg);
    if (S.view !== 'equipe') return;
    const can = canManage();
    const list = S.role.staff.slice().sort((a, b) => (b.ativo - a.ativo) || LM.byName(a, b));
    main(header('Equipe', 'Quem acessa o sistema e o que cada um vê', can ? `<button class="btn" data-act="sync">${ic('sync')}Sincronizar acessos</button><button class="btn primary" data-act="new-staff">${ic('plus')}Adicionar pessoa</button>` : '') + `
      ${can ? '' : '<div class="note info">Só administradores cadastram e removem acessos. Você pode consultar a lista.</div>'}
      <div class="card"><table class="tbl"><thead><tr><th>Pessoa</th><th>Perfil</th><th>Especialidade</th><th>Atende</th><th></th></tr></thead><tbody>
      ${list.map(s => { const i = S.role.staff.indexOf(s); const edit = can && !LM.isOwner(cfg, s.email); return `<tr class="${edit ? 'click' : ''}" ${edit ? `data-act="edit-staff" data-i="${i}"` : ''}>
        <td><div class="who-cell"><span class="avatar">${esc(initials(s.nome))}</span><div><div class="n">${esc(s.nome)}${LM.normEmail(s.email) === me() ? ' <span class="chip gray">você</span>' : ''}</div><div class="s">${esc(s.email)}</div></div></div></td>
        <td>${s.ativo ? `<span class="chip ${s.perfil === 'terapeuta' ? 'violet' : ''}">${esc(LM.PROFILE_LABEL[s.perfil] || s.perfil)}</span>` : '<span class="chip red">desativado</span>'}</td>
        <td class="${s.especialidade ? '' : 'hide-m'}">${esc(s.especialidade) || '<span class="muted">-</span>'}${s.registro ? `<div class="s">${esc(s.registro)}</div>` : (s.atende ? '<div class="s" style="color:var(--amber)">sem registro</div>' : '')}</td>
        <td class="hide-m">${s.atende ? 'Sim' : '<span class="muted">Não</span>'}</td>
        <td style="text-align:right" class="hide-m">${edit ? '<span class="muted">Editar</span>' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      ${isAdmin() ? `<div class="card pad" style="margin-top:16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap"><div style="flex:1;min-width:220px"><h3 style="margin:0 0 4px">Dados da clínica</h3><div class="fine" id="clinicsum">Carregando...</div></div><button class="btn" data-act="clinic-edit">Editar dados</button></div>` : ''}
      ${isAdmin() ? `<div class="card pad" style="margin-top:16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap"><div style="flex:1;min-width:220px"><h3 style="margin:0 0 4px">E-mails automáticos</h3><div class="fine" id="mailsum">Carregando...</div></div><button class="btn" data-act="mail-setup">Configurar</button></div>` : ''}
      <div class="card pad" style="margin-top:16px"><h3>O que cada perfil vê</h3><dl class="kv">
        <dt>Administrador</dt><dd>Tudo, inclusive cadastrar pessoas e ler as evoluções de todos.</dd>
        <dt>Gerente</dt><dd>Agenda, confirmações, pacientes, financeiro e equipe (só leitura da equipe). Não vê evoluções.</dd>
        <dt>Atende pacientes</dt><dd>Quem não é terapeuta mas tem "Também atende" marcado ganha agenda e evoluções próprias, e só vê as próprias.</dd>
        <dt>Recepção</dt><dd>Agenda, confirmações, cadastro de pacientes e lançamento de pagamentos (vê só se está pago). Não vê financeiro, equipe nem evoluções.</dd>
        <dt>Terapeuta</dt><dd>A própria agenda, as salas livres e as próprias evoluções. Não vê responsável, telefone nem forma de pagamento.</dd></dl></div>`);
    if (isAdmin()) loadClinic().then(c => mailStatus(c.emailUrl).then(st => { const el = document.getElementById('mailsum'); if (el) el.innerHTML = mailSummary(c.emailUrl, st); }));
    if (isAdmin()) loadClinic().then(c => { const el = document.getElementById('clinicsum'); if (el) el.innerHTML = `${esc(c.nome)} · ${c.cnpj ? 'CNPJ ' + esc(c.cnpj) : '<span style="color:var(--red)">CNPJ não preenchido (sai nos documentos)</span>'}<br>${esc(c.endereco)}`; });
  }
  async function loadClinic(force) {
    if (force || !S.clinic) S.clinic = await LM.getClinicInfo(S.G, cfg);
    return S.clinic;
  }
  async function clinicForm() {
    const c = await loadClinic(true);
    const f = (k, l, ph) => `<div class="field"><label>${l}</label><input name="${k}" value="${esc(c[k] || '')}" placeholder="${esc(ph || '')}"></div>`;
    modal('Dados da clínica', `<p class="fine" style="margin-top:0">Saem no cabeçalho de evoluções, relatórios e anamneses.</p>
      ${f('nome', 'Nome da clínica')}<div class="grid2">${f('cnpj', 'CNPJ', '00.000.000/0001-00')}${f('cidade', 'Cidade (para a data do documento)')}</div>
      ${f('endereco', 'Endereço')}<div class="grid2">${f('telefone', 'Telefones')}${f('email', 'E-mail')}</div>${f('instagram', 'Instagram')}<div id="clinicerr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button>`, { form: 'clinic' });
  }
  async function submitClinic(f) {
    const d = Object.fromEntries(new FormData(f));
    try { S.clinic = await LM.saveClinicInfo(S.G, cfg, Object.assign({}, await loadClinic(true), d), S.user.email, S.role.staff); }
    catch (e) { document.getElementById('clinicerr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Dados da clínica salvos.'); if (S.view === 'equipe') viewEquipe();
  }
  function staffForm(s) {
    s = s || {};
    const self = s.email && LM.normEmail(s.email) === me();
    const off = s.email && !s.ativo;
    modal(off ? 'Reativar acesso' : s.email ? 'Editar acesso' : 'Adicionar pessoa', `${off ? '<div class="note warn">Esta pessoa está <b>desativada</b>. Confira os dados e clique em <b>Reativar acesso</b>: ela volta a ter a mesma agenda e as mesmas evoluções de antes.</div>' : ''}
      <div class="field"><label>E-mail Google da pessoa <span class="req">*</span></label><input type="email" name="email" value="${esc(s.email || '')}" ${s.email ? 'readonly' : ''} required autocomplete="off">${s.email && !self ? `<button type="button" class="btn small ghost" style="margin-top:6px" data-act="troca-email" data-e="${esc(s.email)}">Trocar e-mail</button>` : ''}</div>
      <div class="field"><label>Nome <span class="req">*</span></label><input name="nome" value="${esc(s.nome || '')}" required autocomplete="off"></div>
      <div class="grid2">
        <div class="field"><label>Perfil <span class="req">*</span></label><select name="perfil" data-change="perfil" data-prev="${esc(s.perfil || '')}" required ${self ? 'disabled' : ''}>
          <option value="" disabled ${s.perfil ? '' : 'selected'} hidden>Selecione o perfil</option>
          ${LM.PROFILES.map(p => `<option value="${p}" ${s.perfil === p ? 'selected' : ''}>${LM.PROFILE_LABEL[p]}</option>`).join('')}</select>
          ${self ? `<input type="hidden" name="perfil" value="${esc(s.perfil)}"><div class="fine">Seu próprio perfil só outro administrador muda.</div>` : ''}</div>
        <div class="field"><label>Especialidade</label><input name="especialidade" value="${esc(s.especialidade || '')}" placeholder="Fonoaudiologia, TO..."></div>
      </div>
      <div class="field"><label>WhatsApp</label><input type="tel" name="telefone" value="${esc(s.telefone || '')}" placeholder="(DDD) 99999-9999" autocomplete="off"><div class="fine">Usado pra mandar avisos pra pessoa, como evolução pendente.</div></div>
      <div class="field"><label>Registro profissional</label><input name="registro" value="${esc(s.registro || '')}" placeholder="Ex.: CRP 05/12345, CRFa 1-12345, CREFITO-2 123456-F"><div class="fine">Sai embaixo da assinatura nas evoluções e anamneses, pronto pro carimbo.</div></div>
      <div class="field"><label class="check"><input type="checkbox" name="semrep" value="1" ${s.semRepasse ? 'checked' : ''}> Não recebe repasse (ex.: sócia ou dona da clínica)</label></div>
      <div class="field ${s.perfil === 'terapeuta' ? 'hidden' : ''}" id="atendewrap"><label class="check"><input type="checkbox" name="atende" value="1" ${s.atende ? 'checked' : ''}> Também atende pacientes (ganha agenda e evoluções próprias)</label></div>
      <div class="note info">Lembrete: o e-mail também precisa estar em "Usuários de teste" no Google Cloud enquanto o app estiver em modo de teste.</div>
      <div id="staffres"></div>`,
      `${s.email && s.ativo && !self ? `<button type="button" class="btn danger" data-act="off-staff" data-e="${esc(s.email)}">Desativar acesso</button>` : ''}<span class="sp"></span>
       <button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">${off ? 'Reativar acesso' : 'Salvar'}</button>`, { form: 'staff' });
  }
  function syncPerfil() {
    const sel = document.querySelector('select[name=perfil]'), w = document.getElementById('atendewrap');
    if (!sel || !w) return;
    const box = w.querySelector('input[name=atende]');
    // saiu de terapeuta: começa desmarcado, pra não levar agenda e evoluções sem querer
    if (sel.dataset.prev === 'terapeuta' && sel.value !== 'terapeuta' && box) box.checked = false;
    sel.dataset.prev = sel.value;
    w.classList.toggle('hidden', sel.value === 'terapeuta');
  }
  function failureHtml(failed) {
    const sheetUrl = id => `https://docs.google.com/spreadsheets/d/${id}`;
    const files = new Map(), cals = [];
    failed.forEach(f => {
      if (f.grant.kind === 'sheet') { const k = f.grant.id; if (!files.has(k)) files.set(k, { label: f.grant.label, emails: new Set(), revoke: f.grant.revoke }); files.get(k).emails.add(f.email); }
      else cals.push(f);
    });
    let h = '';
    if (files.size) h += `<div class="note warn"><b>Falta um compartilhamento manual.</b> O Google só deixa quem criou a planilha liberar pelo sistema. Abra cada planilha abaixo, clique em <b>Compartilhar</b> e ${[...files.values()].some(x => x.revoke) ? 'ajuste' : 'adicione'} o e-mail como <b>Editor</b>:<ul>` +
      [...files.entries()].map(([id, x]) => `<li><a href="${sheetUrl(id)}" target="_blank" rel="noopener">${esc(x.label === 'planilha de cadastros' ? 'Planilha de cadastros' : 'Planilha de ' + x.label)}</a>: ${[...x.emails].map(esc).join(', ')}${x.revoke ? ' (remover)' : ''}</li>`).join('') +
      `</ul><span class="fine">Ou entre com a conta da clínica e clique em "Sincronizar acessos".</span></div>`;
    if (cals.length && cals.some(c => /usage limits|quota/i.test(c.error))) h += `<div class="note warn"><b>O Google pausou o compartilhamento de agendas por algumas horas.</b> Ele limita quantas vezes dá pra compartilhar agenda num período curto. Nada se perdeu: espere umas 2 ou 3 horas e clique em "Sincronizar acessos" de novo. Agora o sistema só mexe no que estiver faltando.<br><span class="fine">${cals.length} liberação(ões) ficaram pra depois.</span></div>`;
    else if (cals.length) h += `<div class="note bad"><b>${cals.length} liberação(ões) de agenda falharam.</b> Entre com a conta da clínica e clique em "Sincronizar acessos".<br><span class="fine">${esc(cals[0].error)}</span></div>`;
    return h;
  }
  function trocaEmailForm(email) {
    modal('Trocar e-mail', `<p style="margin-top:0">E-mail atual: <b>${esc(email)}</b></p>
      <div class="field"><label>E-mail Google novo <span class="req">*</span></label><input type="email" name="novo" required autocomplete="off"></div>
      <div class="note info">A pessoa continua com a mesma agenda, as mesmas sessões e a mesma planilha de evoluções. O e-mail antigo perde o acesso. Se o app do Google ainda estiver em teste, coloque o e-mail novo em "Usuários de teste".</div>
      <input type="hidden" name="velho" value="${esc(email)}"><div id="trocares"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Trocar</button>`, { form: 'troca' });
  }
  async function submitTroca(f) {
    const d = Object.fromEntries(new FormData(f)), box = document.getElementById('trocares'), btn = f.querySelector('button[type=submit]');
    if (!confirm(`Trocar ${d.velho} por ${d.novo}?`)) return;
    btn.disabled = true;
    let r;
    try { r = await LM.changeStaffEmail(S.G, cfg, d.velho, d.novo, S.user.email, m => { box.innerHTML = `<div class="note info"><span class="spin"></span> ${esc(m)}...</div>`; }); }
    catch (e) { btn.disabled = false; box.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    S.role.staff = null;
    if (r.failed.length) { box.innerHTML = '<div class="note ok">E-mail trocado. Alguns itens falharam:</div>' + failureHtml(r.failed) + '<div class="fine">Clique em Sincronizar acessos depois pra completar.</div>'; btn.remove(); }
    else { closeModal(); toast('E-mail trocado. Ela já pode entrar com o e-mail novo.'); }
    return viewEquipe();
  }
  async function submitStaff(f) {
    const d = Object.fromEntries(new FormData(f));
    const box = document.getElementById('staffres');
    if (!d.perfil) { box.innerHTML = '<div class="note bad">Escolha o perfil.</div>'; return; }
    box.innerHTML = '<div class="note info"><span class="spin"></span>Criando agenda e liberando acessos. Pode levar alguns segundos.</div>';
    let r;
    try { r = await LM.saveStaff(S.G, cfg, { email: d.email, nome: d.nome, perfil: d.perfil, especialidade: d.especialidade, registro: d.registro, telefone: d.telefone, atende: d.atende === '1', semRepasse: d.semrep === '1' }, S.user.email); }
    catch (e) { box.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    if (r.failed.length) box.innerHTML = '<div class="note ok">Pessoa salva.</div>' + failureHtml(r.failed);
    else { closeModal(); toast('Acesso salvo.'); }
    if (S.view === 'equipe') viewEquipe();
  }
  async function runSync(el) {
    el.disabled = true;
    modal('Sincronizar acessos', '<div id="synclog"><span class="spin"></span>Começando...</div>', '');
    const log = document.getElementById('synclog');
    try {
      const r = await LM.syncAccess(S.G, cfg, S.user.email, step => { if (log) log.innerHTML = '<span class="spin"></span>' + esc(step) + '...'; });
      log.innerHTML = r.failed.length ? failureHtml(r.failed) : '<div class="note ok">Tudo certo. Agendas, evoluções e planilha estão liberadas para quem deve.</div>';
      document.querySelector('#ov .mb').insertAdjacentHTML('afterend', '<div class="mf"><button class="btn primary" data-act="close">Fechar</button></div>');
      S.role.staff = await LM.listStaff(S.G, cfg);
      const mine = S.role.staff.find(s => LM.normEmail(s.email) === me()); if (mine) S.role.person = mine;
    } finally { el.disabled = false; }
  }

  /* ---------- evoluções ---------- */
  function evoTargets() {
    if (S.role.mode === 'terapeuta') return [myEvo()];
    const list = atendem().filter(s => s.evoId).map(s => ({ calId: s.calId, evoId: s.evoId, nome: s.nome, email: s.email, especialidade: s.especialidade, registro: s.registro }));
    if (isAdmin()) return list;
    return list.filter(t => LM.normEmail(t.email) === me());
  }
  async function viewEvolucoes() {
    if (S.role.mode === 'staff') S.role.staff = await LM.listStaff(S.G, cfg);
    const targets = evoTargets().filter(Boolean);
    const mine = myEvo();
    if (S.view !== 'evolucoes') return;
    if (!targets.length || (S.role.mode === 'terapeuta' && !S.role.evoId)) {
      main(header('Evoluções') + `<div class="card pad"><div class="note warn">${S.role.mode === 'terapeuta' ? 'Sua planilha de evoluções ainda não foi criada. Peça para um administrador abrir Equipe e clicar em "Sincronizar acessos".' : 'Nenhum profissional com planilha de evoluções ainda. Em Equipe, clique em "Sincronizar acessos".'}</div></div>`);
      return;
    }
    if (!S.evoSel || !targets.some(t => t.evoId === S.evoSel)) S.evoSel = (mine && targets.some(t => t.evoId === mine.evoId) ? mine : targets[0]).evoId;
    const multi = targets.length > 1;
    main(header('Evoluções e anamneses', PRAZO() === 1 ? 'Prazo: até 23:59 do dia seguinte à sessão' : `Prazo: até 23:59 de ${PRAZO()} dias depois da sessão`) +
      (multi ? `<div class="sec-title">Profissionais</div><div class="ovw" id="ovw">${targets.map(t => `<button class="card ${t.evoId === S.evoSel ? 'on' : ''}" data-act="evo-sel" data-id="${esc(t.evoId)}"><b>${esc(t.nome)}</b>${mine && t.evoId === mine.evoId ? ' <span class="chip gray">você</span>' : ''}<div class="nums" data-nums="${esc(t.evoId)}"><span class="fine"><span class="spin"></span></span></div></button>`).join('')}</div>` : '') +
      `<div id="evobody"><div class="loading"><span class="spin"></span>Carregando...</div></div>`);
    if (multi) targets.forEach(t => LM.pendingEvolutions(S.G, t.calId, t.evoId, { prazo: PRAZO() }).then(r => {
      const el = document.querySelector(`[data-nums="${CSS.escape(t.evoId)}"]`);
      if (el) el.innerHTML = (r.atrasadas ? `<span class="chip red">${r.atrasadas} atrasada${r.atrasadas > 1 ? 's' : ''}</span>` : '') +
        (r.pending.length - r.atrasadas ? `<span class="chip amber">${r.pending.length - r.atrasadas} no prazo</span>` : '') +
        (!r.pending.length ? '<span class="chip green">em dia</span>' : '') + `<span class="chip gray">${r.evolutions.filter(e => e.tipo === 'registro').length} registradas</span>`;
    }).catch(e => { const el = document.querySelector(`[data-nums="${CSS.escape(t.evoId)}"]`); if (el) el.innerHTML = '<span class="chip red">sem acesso</span>'; }));
    await paintEvo(targets.find(t => t.evoId === S.evoSel));
  }
  async function paintEvo(t) {
    const r = await LM.pendingEvolutions(S.G, t.calId, t.evoId, { prazo: PRAZO() });
    if (S.view !== 'evolucoes' || S.evoSel !== t.evoId) return;
    const own = LM.normEmail(t.email) === me();
    S.evo = { t, own, pending: r.pending, list: r.evolutions };
    if (own) { S.badge = r.atrasadas; }
    const regs = r.evolutions.filter(e => e.tipo === 'registro').sort((a, b) => (b.data_atendimento + b.inicio).localeCompare(a.data_atendimento + a.inicio));
    const comps = r.evolutions.filter(e => e.tipo === 'complemento');
    const today = LM.today();
    const tabs = `<div class="toolbar" style="gap:6px"><button class="btn ${S.evoTab === 'evo' ? 'primary' : ''}" data-act="evo-tab" data-t="evo">Evoluções</button><button class="btn ${S.evoTab === 'anam' ? 'primary' : ''}" data-act="evo-tab" data-t="anam">Anamneses</button>${r.evolutions.some(e => e.tipo === 'historico') ? `<button class="btn ${S.evoTab === 'hist' ? 'primary' : ''}" data-act="evo-tab" data-t="hist">Histórico recebido</button>` : ''}</div>`;
    if (S.evoTab === 'anam') { document.getElementById('evobody').innerHTML = tabs + anamList(); return; }
    if (S.evoTab === 'hist') { document.getElementById('evobody').innerHTML = tabs + histList(); return; }
    document.getElementById('evobody').innerHTML = tabs + `
      <div class="sec-title">Pendentes ${r.atrasadas ? `<span class="chip red">${r.atrasadas} atrasada${r.atrasadas > 1 ? 's' : ''}</span>` : ''}</div>
      ${r.pending.length ? `<div class="items">${r.pending.map((p, i) => {
        const d = dateOf(p.start), [, m, dd] = d.split('-');
        const venceHoje = !p.atrasada && p.prazo === today;
        return `<div class="card item ${p.atrasada ? 'late' : venceHoje ? 'soon' : ''}"><div class="when"><b>${dd}</b><span>${MES[+m - 1]}</span></div>
          <div class="g"><b>${esc(p.patientName)}</b><div class="s">${hhmm(p.start)} às ${hhmm(p.end)} · ${esc(p.room)}${p.team ? ' · com ' + esc(p.team) : ''}</div>
            <div style="margin-top:4px">${p.atrasada ? `<span class="chip red">Atrasada ${p.diasAtraso} dia${p.diasAtraso > 1 ? 's' : ''} (prazo ${br(p.prazo)})</span>` : venceHoje ? '<span class="chip amber">Prazo termina hoje</span>' : `<span class="chip gray">Prazo até ${br(p.prazo)}</span>`}</div></div>
          ${own ? `<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end"><button class="btn primary small" data-act="evo-new" data-i="${i}">Registrar</button><button class="btn small" data-act="evo-faltou" data-i="${i}">Paciente faltou</button></div>` : `<div style="text-align:right"><button class="btn small" data-act="evo-cobrar" data-i="${i}">Avisar ${esc(t.nome.split(' ')[0])}</button><div class="fine" style="margin-top:4px">Só ${esc(t.nome.split(' ')[0])} registra (é prontuário)</div></div>`}</div>`;
      }).join('')}</div>` : '<div class="card empty">Nenhuma evolução pendente nos últimos 60 dias.</div>'}
      <div class="sec-title">Registradas</div>
      <div class="toolbar"><input type="search" placeholder="Buscar paciente" data-input="evsearch"><span class="sp"></span><span class="fine">Ficha em branco:</span><button class="btn small" data-act="evo-blank" data-f="pdf">PDF</button><button class="btn small" data-act="evo-blank" data-f="word">Word</button>${regs.length ? '<button class="btn" data-act="evo-export">Exportar relatório</button>' : ''}</div>
      <div class="card" id="evlist">${evoTable(regs, comps, '')}</div>`;
    if (S.evoLink && own) {
      const i = r.pending.findIndex(p => p.apptId === S.evoLink);
      const done = regs.some(e => e.appt_id === S.evoLink);
      S.evoLink = '';
      if (i >= 0) evoForm(i); else toast(done ? 'Essa evolução já foi registrada.' : 'Não achei essa sessão nas suas pendências.');
    }
  }
  function evoTable(regs, comps, q) {
    q = (q || '').trim().toLowerCase();
    const list = regs.filter(e => !q || e.paciente_nome.toLowerCase().includes(q));
    if (!list.length) return '<div class="empty">Nenhuma evolução registrada.</div>';
    return `<table class="tbl"><thead><tr><th>Data</th><th>Paciente</th><th>Intervenção</th><th></th></tr></thead><tbody>${list.map(e => {
      const nc = comps.filter(c => c.referente_a === e.id).length;
      return `<tr class="click" data-act="evo-view" data-id="${esc(e.id)}"><td><div class="n">${br(e.data_atendimento)}</div><div class="s">${esc(e.inicio)}</div></td>
        <td><div class="n">${esc(e.paciente_nome)}</div><div class="s">${esc(e.sala)}</div></td>
        <td>${e.presenca === 'faltou' ? '<span class="chip red">Faltou</span>' : `<span class="s" style="color:var(--ink)">${esc(e.intervencao.slice(0, 90))}${e.intervencao.length > 90 ? '...' : ''}</span>`}</td>
        <td style="text-align:right">${nc ? `<span class="chip gray">+${nc} complemento${nc > 1 ? 's' : ''}</span>` : ''}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
  function estadoField(name, label) {
    return `<div class="field"><label>${label} <span class="req">*</span></label><select name="${name}" required><option value="" disabled selected hidden>Selecione</option>${LM.ESTADOS.map(e => `<option>${e}</option>`).join('')}</select>
      <input name="${name}_det" placeholder="Detalhe (opcional)" style="margin-top:6px"></div>`;
  }
  function evoForm(i) {
    const p = S.evo.pending[i]; if (!p) return;
    S._evoP = p;
    const d = dateOf(p.start);
    modal('Registrar evolução', `
      <div class="ptbox"><b>${esc(p.patientName)}</b>
        <span>Nascimento: ${p.nascimento ? br(p.nascimento) + ' (' + age(p.nascimento) + ')' : 'não informado'}</span>
        <span>Sessão: ${fmtDate(d)}, ${hhmm(p.start)} às ${hhmm(p.end)} · ${esc(p.room)}${p.team ? ' · com ' + esc(p.team) : ''}</span></div>
      <div class="field"><label>Presença</label><div class="seg">
        <label><input type="radio" name="presenca" value="compareceu" checked data-change="pres"><span>Compareceu</span></label>
        <label><input type="radio" name="presenca" value="faltou" data-change="pres"><span>Faltou</span></label></div></div>
      <div id="evo-sess">
        <div class="field"><label>Intervenção e recursos usados <span class="req">*</span></label><textarea name="intervencao" placeholder="Ex.: jogo simbólico com fantoches, treino de turnos de fala, quebra-cabeça de 12 peças."></textarea></div>
        <div class="grid2">${estadoField('como_chegou', 'Como a criança chegou')}${estadoField('como_saiu', 'Como a criança saiu')}</div>
      </div>
      <div class="field"><label>Evolução e observações</label><textarea name="evolucao" placeholder="Respostas da criança, avanços, dificuldades, orientações aos pais..."></textarea></div>
      <div class="note info">Depois de salvar, a evolução não pode ser apagada nem editada. Se precisar corrigir, use "Adicionar complemento".</div>
      <div id="evoerr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar evolução</button>`, { form: 'evo', wide: true });
  }
  async function submitEvo(f) {
    const d = Object.fromEntries(new FormData(f));
    const p = S._evoP, faltou = d.presenca === 'faltou';
    const join = (a, b) => a ? a + (b && b.trim() ? ': ' + b.trim() : '') : '';
    const input = {
      appt_id: p.apptId, data_atendimento: dateOf(p.start), inicio: hhmm(p.start), fim: hhmm(p.end), sala: p.room,
      paciente_id: p.patientId, paciente_nome: p.patientName, nascimento: p.nascimento, presenca: d.presenca,
      intervencao: d.intervencao, como_chegou: join(d.como_chegou, d.como_chegou_det), como_saiu: join(d.como_saiu, d.como_saiu_det), evolucao: d.evolucao
    };
    try { await LM.saveEvolution(S.G, S.evo.t.evoId, input, { email: S.user.email, nome: S.evo.t.nome }); }
    catch (e) { document.getElementById('evoerr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast(faltou ? 'Falta registrada.' : 'Evolução salva.');
    afterEvo(p, faltou);
    await paintEvo(S.evo.t); refreshBadge();
  }
  /* Pinta a sessão na agenda (verde ou roxo/vermelho). Se não tiver permissão, o robô pinta em instantes. */
  function afterEvo(p, faltou) {
    if (!p.team) LM.markEvo(S.G, cfg, p.roomKey, p.eventId, faltou ? 'faltou' : 'ok').catch(() => {});
    loadClinic().then(c => { if (c.emailUrl && SCRIPT_RE.test(c.emailUrl)) fetch(c.emailUrl + '?a=ping&e=1', { mode: 'no-cors' }).catch(() => {}); }).catch(() => {});
  }
  async function evoFaltou(i) {
    const p = S.evo.pending[i]; if (!p) return;
    if (!confirm(`${p.patientName} faltou na sessão de ${br(dateOf(p.start))} às ${hhmm(p.start)}?\n\nA pendência sai da sua lista e a sessão fica como falta não justificada. Se a família justificar depois, a clínica troca.`)) return;
    try {
      await LM.saveEvolution(S.G, S.evo.t.evoId, { appt_id: p.apptId, data_atendimento: dateOf(p.start), inicio: hhmm(p.start), fim: hhmm(p.end), sala: p.room,
        paciente_id: p.patientId, paciente_nome: p.patientName, nascimento: p.nascimento, presenca: 'faltou', evolucao: '' }, { email: S.user.email, nome: S.evo.t.nome });
    } catch (e) { return toast(e.message, true); }
    toast('Falta registrada.'); afterEvo(p, true);
    await paintEvo(S.evo.t); refreshBadge();
  }
  function evoView(id) {
    const e = S.evo.list.find(x => x.id === id); if (!e) return;
    const comps = S.evo.list.filter(c => c.tipo === 'complemento' && c.referente_a === id).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    const when = iso => { const ms = Date.parse(iso); return isNaN(ms) ? '' : br(LM.localParts(ms).date) + ' ' + LM.localParts(ms).time; };
    const mine = LM.normEmail(e.autor_email) === me();
    modal(esc(e.paciente_nome), `
      <div class="ptbox"><span>Nascimento: ${e.nascimento ? br(e.nascimento) + ' (' + age(e.nascimento) + ')' : 'não informado'}</span>
        <span>Sessão: ${e.data_atendimento ? fmtDate(e.data_atendimento) : ''}, ${esc(e.inicio)} às ${esc(e.fim)} · ${esc(e.sala)}</span>
        <span>Profissional: ${esc(e.autor_nome)} · registrado em ${when(e.criado_em)}</span></div>
      ${e.presenca === 'faltou' ? '<div class="note bad">Paciente faltou.</div>' : `
      <div class="evo-block"><h5>Intervenção e recursos</h5><p>${esc(e.intervencao)}</p>
        <div class="grid2"><div><h5>Como chegou</h5><p>${esc(e.como_chegou)}</p></div><div><h5>Como saiu</h5><p>${esc(e.como_saiu)}</p></div></div></div>`}
      ${e.evolucao ? `<div class="evo-block"><h5>Evolução e observações</h5><p>${esc(e.evolucao)}</p></div>` : ''}
      ${comps.map(c => `<div class="evo-block comp"><h5>Complemento · ${when(c.criado_em)} · ${esc(c.autor_nome)}</h5><p>${esc(c.evolucao)}</p></div>`).join('')}
      ${mine ? `<div id="compbox"></div>` : ''}`,
      `<button class="btn" data-act="doc-evo" data-id="${esc(id)}" data-f="pdf">PDF / Imprimir</button><button class="btn" data-act="doc-evo" data-id="${esc(id)}" data-f="word">Word</button>
       ${mine ? `<button class="btn" data-act="comp-open" data-id="${esc(id)}">Adicionar complemento</button>` : ''}<span class="sp"></span><button class="btn primary" data-act="close">Fechar</button>`, { wide: true, sub: 'Evolução' });
  }
  function compOpen(id) {
    const box = document.getElementById('compbox'); if (!box) return;
    box.innerHTML = `<div class="field"><label>Complemento</label><textarea id="comptext" placeholder="Correção ou informação nova sobre esta sessão."></textarea></div>
      <button class="btn primary small" data-act="comp-save" data-id="${esc(id)}">Salvar complemento</button>`;
    document.getElementById('comptext').focus();
  }
  async function compSave(id) {
    const e = S.evo.list.find(x => x.id === id);
    const txt = document.getElementById('comptext').value;
    await LM.saveEvolution(S.G, S.evo.t.evoId, { tipo: 'complemento', referente_a: id, appt_id: e.appt_id, data_atendimento: e.data_atendimento, paciente_id: e.paciente_id, paciente_nome: e.paciente_nome, evolucao: txt }, { email: S.user.email, nome: S.evo.t.nome });
    toast('Complemento salvo.');
    await paintEvo(S.evo.t); if (e.tipo === 'anamnese') anamView(id); else evoView(id);
  }

  /* ---------- documentos ---------- */
  const profOf = t => ({ nome: t.nome, especialidade: t.especialidade || '', registro: t.registro || '' });
  async function makeDoc(kind, fmt, arg) {
    const clinic = await loadClinic();
    const D = window.LMDocs, t = S.evo ? S.evo.t : myEvo();
    let doc;
    if (kind === 'evo-blank') doc = D.evolutionDoc(null, [], null, clinic);
    else if (kind === 'evo') {
      const e = S.evo.list.find(x => x.id === arg);
      doc = D.evolutionDoc(e, S.evo.list.filter(c => c.tipo === 'complemento' && c.referente_a === e.id), profOf(t), clinic);
    } else if (kind === 'report') {
      doc = D.reportDoc(arg.list, S.evo.list.filter(c => c.tipo === 'complemento'), arg.patient, arg.period, profOf(t), clinic);
    } else if (kind === 'anam') {
      doc = D.anamneseDoc(arg ? S.evo.list.find(x => x.id === arg) : null, profOf(t), clinic);
    }
    if (!clinic.cnpj && isAdmin()) toast('Dica: o CNPJ ainda não foi preenchido em Equipe > Dados da clínica.', true);
    await D.output(doc, fmt);
  }
  function exportForm() {
    const regs = S.evo.list.filter(e => e.tipo === 'registro');
    const pats = new Map(); regs.forEach(e => { if (!pats.has(e.paciente_nome)) pats.set(e.paciente_nome, { nome: e.paciente_nome, nascimento: e.nascimento }); });
    const names = [...pats.keys()].sort((a, b) => a.localeCompare(b, 'pt'));
    modal('Exportar relatório de evoluções', `
      <div class="field"><label>Paciente <span class="req">*</span></label><select name="pac" required><option value="" disabled selected hidden>Selecione o paciente</option>${names.map(n => `<option>${esc(n)}</option>`).join('')}</select></div>
      <div class="grid2"><div class="field"><label>De</label><input type="date" name="de"></div><div class="field"><label>Até</label><input type="date" name="ate"></div></div>
      <div class="field"><label>Formato</label><div class="seg"><label><input type="radio" name="fmt" value="pdf" checked><span>PDF / Imprimir<small>com logo e marca d'água</small></span></label><label><input type="radio" name="fmt" value="word"><span>Word (.docx)<small>pra editar depois</small></span></label></div></div>
      <div class="fine">Deixe as datas em branco pra levar todo o acompanhamento.</div><div id="experr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Gerar documento</button>`, { form: 'export' });
    S._exportPats = pats;
  }
  async function submitExport(f) {
    const d = Object.fromEntries(new FormData(f));
    if (!d.pac) { document.getElementById('experr').innerHTML = '<div class="note bad">Escolha o paciente.</div>'; return; }
    const list = S.evo.list.filter(e => e.tipo === 'registro' && e.paciente_nome === d.pac && (!d.de || e.data_atendimento >= d.de) && (!d.ate || e.data_atendimento <= d.ate));
    if (!list.length) { document.getElementById('experr').innerHTML = '<div class="note warn">Nenhuma evolução nesse período.</div>'; return; }
    await makeDoc('report', d.fmt, { list, patient: S._exportPats.get(d.pac), period: { de: d.de, ate: d.ate } });
    closeModal();
  }

  /* ---------- anamnese ---------- */
  function anamRows(list, comps, q) {
    const n = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const f = list.filter(e => !q || n(e.paciente_nome).includes(n(q)));
    if (!f.length) return `<div class="empty">${q ? 'Nenhuma anamnese com esse nome.' : 'Nenhuma anamnese registrada.'}</div>`;
    return `<table class="tbl"><thead><tr><th>Paciente</th><th>Data</th><th>Área</th><th></th></tr></thead><tbody>${f.map(e => {
      const d = LM.anamneseData(e), nc = comps.filter(c => c.referente_a === e.id).length;
      return `<tr class="click" data-act="anam-view" data-id="${esc(e.id)}"><td><div class="n">${esc(e.paciente_nome)}</div><div class="s">${e.nascimento ? age(e.nascimento) : ''}</div></td><td>${br(e.data_atendimento)}</td>
        <td>${d.origem === window.LM_ANAM.ORIGEM_RESP ? '<span class="chip violet">Do responsável</span>' : d.area ? esc((window.LMDocs.AREAS[d.area] || [d.area])[0]) : '<span class="muted">-</span>'}</td><td style="text-align:right">${nc ? `<span class="chip gray">+${nc} complemento${nc > 1 ? 's' : ''}</span>` : ''}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
  function anamList() {
    const list = S.evo.list.filter(e => e.tipo === 'anamnese').sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    const comps = S.evo.list.filter(e => e.tipo === 'complemento');
    const t = S.evo.t;
    /* pacientes da agenda desse profissional que ainda não têm anamnese (feita por ele ou encaminhada) */
    LM.professionalPatients(S.G, t.calId).then(pats => {
      const el = document.getElementById('ansem'); if (!el || S.evoTab !== 'anam' || S.evo.t !== t) return;
      const com = new Set(list.map(e => e.paciente_id));
      const sem = pats.filter(p => !com.has(p.id));
      el.innerHTML = sem.length ? `<div class="items">${sem.map(p => `<div class="card item"><div class="g"><b>${esc(p.nome)}</b><div class="s">${p.nascimento ? age(p.nascimento) : 'Paciente da agenda'}</div></div>
        ${S.evo.own ? `<button class="btn primary small" data-act="anam-new" data-p="${esc(p.id)}">Fazer anamnese</button>` : ''}</div>`).join('')}</div>` : '<div class="card empty">Todos os pacientes da agenda já têm anamnese.</div>';
    }).catch(() => { const el = document.getElementById('ansem'); if (el) el.innerHTML = '<div class="card empty">Não consegui ler a agenda agora.</div>'; });
    return `<div class="toolbar">${S.evo.own ? `<button class="btn primary" data-act="anam-new">${ic('plus')}Nova anamnese</button>` : ''}<span class="sp"></span>
        <span class="fine">Ficha em branco:</span><button class="btn small" data-act="anam-blank" data-f="pdf">PDF</button><button class="btn small" data-act="anam-blank" data-f="word">Word</button></div>
      <div class="sec-title">Pendentes <span class="fine" style="font-weight:400;text-transform:none;letter-spacing:0">pacientes da agenda sem anamnese</span></div>
      <div id="ansem"><div class="card empty"><span class="spin"></span></div></div>
      <div class="sec-title">Registradas</div>
      <div class="toolbar"><input type="search" placeholder="Buscar paciente" data-input="ansearch"></div>
      <div class="card" id="anlist">${anamRows(list, comps, '')}</div>
      <p class="fine" style="margin-top:10px">A anamnese fica junto das evoluções do profissional: só ele e os administradores conseguem abrir.${isAdmin() ? ' A ficha preenchida pelo responsável aparece aqui depois que você encaminha (em Pacientes, no cadastro, "Ver respostas e encaminhar").' : ''}</p>`;
  }
  async function anamForm(pid) {
    const t = S.evo.t;
    const pats = await LM.professionalPatients(S.G, t.calId);
    if (!pats.length) return modal('Nova anamnese', '<div class="note warn">Nenhum paciente na sua agenda ainda. A anamnese é feita para pacientes agendados com você.</div>', '<button class="btn" data-act="close">Fechar</button>');
    S._anamPats = pats;
    const D = window.LMDocs, area = D.areaFor(t.especialidade);
    const field = ([k, label, type, o]) => {
      if (type === 'multi') return `<div class="field"><label>${esc(label)}</label><div class="checks">${o.map(x => `<label class="check"><input type="checkbox" name="a_${k}" value="${esc(x)}"> ${esc(x)}</label>`).join('')}</div></div>`;
      if (type === 'opt') return `<div class="field"><label>${esc(label)}</label><div class="seg" style="grid-auto-flow:column">${o.map(x => `<label style="padding:8px 10px"><input type="radio" name="a_${k}" value="${esc(x)}"><span>${esc(x)}</span></label>`).join('')}</div></div>`;
      if (type === 'long') return `<div class="field"><label>${esc(label)}${k === 'queixa' ? ' <span class="req">*</span>' : ''}</label><textarea name="a_${k}" rows="3"></textarea></div>`;
      return `<div class="field"><label>${esc(label)}</label><input name="a_${k}" autocomplete="off"></div>`;
    };
    const secs = D.ANAM.map(sec => `<fieldset class="fs"><legend>${esc(sec.t)}</legend>
      ${sec.marcos ? `<table class="tbl" style="margin-bottom:12px"><thead><tr><th>Com que idade</th><th style="width:28%">Idade</th><th>Observação</th></tr></thead><tbody>${sec.marcos.map((m, i) => `<tr><td>${esc(m)}</td><td><input name="m_${i}_idade" placeholder="ex.: 1a 2m"></td><td><input name="m_${i}_obs"></td></tr>`).join('')}</tbody></table>` : ''}
      ${sec.f.length > 2 && sec.f.every(x => !x[2]) ? `<div class="grid2">${sec.f.map(field).join('')}</div>` : sec.f.map(field).join('')}</fieldset>`).join('');
    modal('Nova anamnese', `
      <div class="grid2"><div class="field"><label>Paciente <span class="req">*</span></label><select name="pac" required><option value="" disabled ${pid ? '' : 'selected'} hidden>Selecione o paciente</option>${pats.map(p => `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
        <div class="field"><label>Data</label><input type="date" name="data" value="${LM.today()}"></div></div>
      ${secs}
      <fieldset class="fs"><legend>Módulo da área</legend>
        <div class="field"><label>Área</label><select name="area" data-change="anam-area"><option value="">Sem módulo</option>${Object.entries(D.AREAS).map(([k, v]) => `<option value="${k}" ${k === area ? 'selected' : ''}>${esc(v[0])}</option>`).join('')}</select>
          <div class="fine" id="areaq" style="margin-top:6px">${area ? esc(D.AREAS[area][1]) : ''}</div></div>
        <div class="field"><label>Respostas do módulo</label><textarea name="modulo" rows="5"></textarea></div></fieldset>
      <div class="field"><label>Observações do profissional</label><textarea name="obs_prof" rows="3"></textarea></div>
      <div class="note info">Depois de salvar, a anamnese não pode ser apagada nem editada. Se precisar corrigir, use "Adicionar complemento".</div><div id="anamerr"></div>`,
      `<button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar anamnese</button>`, { form: 'anam', wide: true });
  }
  async function submitAnam(f) {
    const fd = new FormData(f), d = Object.fromEntries(fd);
    const err = m => { document.getElementById('anamerr').innerHTML = `<div class="note bad">${esc(m)}</div>`; };
    const p = (S._anamPats || []).find(x => x.id === d.pac);
    if (!p) return err('Escolha o paciente.');
    const dados = { area: d.area || '', modulo: d.modulo || '', obs_prof: d.obs_prof || '', marcos: [] };
    Object.keys(d).filter(k => k.startsWith('a_')).forEach(k => { dados[k.slice(2)] = d[k]; });
    window.LMDocs.ANAM.forEach(sec => sec.f.filter(x => x[2] === 'multi').forEach(([k]) => { dados[k] = fd.getAll('a_' + k); }));
    window.LMDocs.ANAM.forEach(sec => (sec.marcos || []).forEach((m, i) => dados.marcos.push({ idade: d[`m_${i}_idade`] || '', obs: d[`m_${i}_obs`] || '' })));
    try { await LM.saveAnamnese(S.G, S.evo.t.evoId, { paciente_id: p.id, paciente_nome: p.nome, nascimento: p.nascimento, data: d.data, dados }, { email: S.user.email, nome: S.evo.t.nome }); }
    catch (e) { return err(e.message); }
    closeModal(); toast('Anamnese salva.'); S.evoTab = 'anam'; await paintEvo(S.evo.t);
  }
  function anamBody(d) {
    const D = window.LMDocs, V = window.LM_ANAM.valor;
    if (d.formato === 'texto' && Array.isArray(d.itens)) {
      const grupos = []; d.itens.forEach(x => { const g = grupos[grupos.length - 1]; if (g && g.s === x.s) g.l.push(x); else grupos.push({ s: x.s, l: [x] }); });
      return `<div class="note info">Copiada de ${esc(d.fonte || 'outro formulário')}, com as palavras da família.</div>` + grupos.map(g => `<div class="evo-block">${g.s ? `<h5>${esc(g.s.charAt(0) + g.s.slice(1).toLowerCase())}</h5>` : ''}${g.l.map(x => `<p><b>${esc(x.p)}</b><br>${x.r ? esc(x.r).replace(/\n/g, '<br>') : '<span class="muted">Não informado</span>'}</p>`).join('')}</div>`).join('');
    }
    return D.ANAM.concat([D.DIA]).map(sec => {
      const rows = sec.f.filter(([k]) => V(d[k]));
      const marcos = (sec.marcos || []).map((m, i) => [m, (d.marcos || [])[i] || {}]).filter(([, r]) => r.idade || r.obs);
      if (!rows.length && !marcos.length) return '';
      return `<div class="evo-block"><h5>${esc(sec.t)}</h5>${marcos.map(([m, r]) => `<p><b>${esc(m)}:</b> ${esc(r.idade)}${r.obs ? ' · ' + esc(r.obs) : ''}</p>`).join('')}${rows.map(([k, l]) => `<p><b>${esc(l)}</b><br>${esc(V(d[k]))}</p>`).join('')}</div>`;
    }).join('');
  }
  function anamView(id) {
    const e = S.evo.list.find(x => x.id === id); if (!e) return;
    const D = window.LMDocs, d = LM.anamneseData(e);
    const comps = S.evo.list.filter(c => c.tipo === 'complemento' && c.referente_a === id).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    const mine = LM.normEmail(e.autor_email) === me() || (d.origem === window.LM_ANAM.ORIGEM_RESP && S.evo.own);
    const val = v => v ? `<p>${esc(v)}</p>` : '<p class="muted">Não informado</p>';
    const doResp = d.origem === window.LM_ANAM.ORIGEM_RESP;
    let h = `<div class="ptbox"><b>${esc(e.paciente_nome)}</b><span>Nascimento: ${e.nascimento ? br(e.nascimento) + ' (' + age(e.nascimento) + ')' : 'não informado'}</span>` +
      (doResp ? `<span>Preenchida pelo responsável em ${br(e.data_atendimento)} · encaminhada por ${esc(d.encaminhado_por || 'administrador')}</span>` : `<span>Anamnese de ${br(e.data_atendimento)} · ${esc(e.autor_nome)}</span>`) + '</div>';
    h += anamBody(d);
    if (d.modulo) h += `<div class="evo-block"><h5>Módulo: ${esc((D.AREAS[d.area] || [d.area || 'Área'])[0])}</h5>${val(d.modulo)}</div>`;
    if (d.obs_prof) h += `<div class="evo-block"><h5>Observações do profissional</h5>${val(d.obs_prof)}</div>`;
    const when = iso => { const ms = Date.parse(iso); return isNaN(ms) ? '' : br(LM.localParts(ms).date) + ' ' + LM.localParts(ms).time; };
    h += comps.map(c => `<div class="evo-block comp"><h5>Complemento · ${when(c.criado_em)} · ${esc(c.autor_nome)}</h5><p>${esc(c.evolucao)}</p></div>`).join('') + (mine ? '<div id="compbox"></div>' : '');
    modal(esc(e.paciente_nome), h,
      `<button class="btn" data-act="doc-anam" data-id="${esc(id)}" data-f="pdf">PDF / Imprimir</button><button class="btn" data-act="doc-anam" data-id="${esc(id)}" data-f="word">Word</button>
       ${mine ? `<button class="btn" data-act="comp-open" data-id="${esc(id)}" data-kind="anam">Adicionar complemento</button>` : ''}<span class="sp"></span><button class="btn primary" data-act="close">Fechar</button>`, { wide: true, sub: 'Anamnese' });
  }

  /* ---------- terapeuta ---------- */
  async function viewMinha() {
    const t = LM.today();
    const evs = await LM.therapistAgenda(S.G, S.role.calId, t, 14);
    if (S.view !== 'minha') return;
    const byDay = {};
    evs.forEach(e => { const d = dateOf(e.start); (byDay[d] = byDay[d] || []).push(e); });
    const days = Object.keys(byDay).sort();
    const late = S.badge ? `<div class="note bad" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">Você tem <b>${S.badge}</b> evolução${S.badge > 1 ? 'ões' : ''} atrasada${S.badge > 1 ? 's' : ''}.<button class="btn small" data-act="nav" data-v="evolucoes">Ver evoluções</button></div>` : '';
    main(header('Minha agenda', 'Próximos 14 dias') + late +
      (days.length ? days.map(d => `<div class="dayg"><h4>${d === t ? 'Hoje · ' : ''}${fmtDate(d)}</h4><div class="items">` + byDay[d].map(e =>
        `<div class="card item"><div class="when"><b style="font-size:1rem">${hhmm(e.start)}</b><span>${hhmm(e.end)}</span></div><div class="g"><b>${esc(e.patientName)}</b><div class="s">${esc(e.room)}${e.team ? ' · com ' + esc(e.team) : ''}${e.nascimento ? ' · ' + age(e.nascimento) : ''}</div></div></div>`).join('') + '</div></div>').join('')
        : '<div class="card empty">Nenhum atendimento marcado nos próximos 14 dias.</div>'));
  }
  async function viewSalas() {
    main(header('Salas livres', 'Horários vagos para combinar com a recepção') + `
      <div class="toolbar"><div class="datebox"><button class="btn icon" data-act="sday" data-n="-1">${ic('left')}</button><input type="date" id="sdate" value="${S.date}" data-change="sday"><button class="btn icon" data-act="sday" data-n="1">${ic('right')}</button></div>
        <button class="btn" data-act="stoday">Hoje</button><span class="daylabel">${fmtDate(S.date)}</span></div>
      <div id="sbody"><div class="loading"><span class="spin"></span>Carregando...</div></div>`);
    const av = await LM.roomAvailability(S.G, cfg, S.date, cfg.OPEN || '08:00', cfg.CLOSE || '18:00', 40);
    if (S.view !== 'salas') return;
    document.getElementById('sbody').innerHTML = '<div class="rooms">' + av.map((r, ri) =>
      `<div class="card"><h3><span class="dot c${ri}" style="width:9px;height:9px;border-radius:50%;display:inline-block"></span>${esc(r.label)}</h3>
        <div class="fine">Livre</div>${r.free.length ? r.free.map(w => `<span class="win">${hhmmMs(w.s)} às ${hhmmMs(w.e)}</span>`).join('') : '<div class="empty" style="padding:4px 0">Sem janela livre.</div>'}
        ${r.busy.length ? `<div class="fine" style="margin-top:10px">Ocupada</div>${r.busy.map(w => `<span class="win busy">${hhmmMs(w.s)} às ${hhmmMs(w.e)}</span>`).join('')}` : ''}</div>`).join('') + '</div>';
  }

  /* ---------- eventos ---------- */
  const shiftDate = n => { S.date = LM.addDays(S.date, n); };
  const ACTIONS = {
    'login-staff': () => login('staff'),
    'login-ther': () => login('ther'),
    logout: () => logout(),
    'login-continua': () => continua(),
    relogin: async () => { await requestToken(''); const b = document.getElementById('expired'); if (b) b.remove(); toast('Pronto, pode continuar.'); },
    nav: el => { closeModal(); go(el.dataset.v); },
    close: () => closeModal(),
    day: el => { shiftDate(Number(el.dataset.n)); return viewAgenda(); },
    today: () => { S.date = LM.today(); return viewAgenda(); },
    sday: el => { shiftDate(Number(el.dataset.n)); return viewSalas(); },
    stoday: () => { S.date = LM.today(); return viewSalas(); },
    'new-appt': () => newAppt(),
    'add-prof': () => addProfRow(),
    'rm-prof': el => el.closest('.prof-row').remove(),
    appt: el => apptDetail(Number(el.dataset.i)),
    'serv-add': () => servAdd(),
    'ag-mode': el => { S.agMode = el.dataset.m; return viewAgenda(); },
    'ag-dia': el => { S.agMode = 'dia'; S.date = el.dataset.d; return viewAgenda(); },
    falta: el => marcaFalta(Number(el.dataset.i), el.dataset.t),
    'do-cancel': async el => {
      const a = S.items[Number(el.dataset.i)];
      if (!confirm(el.dataset.all === '1' ? 'Cancelar esta sessão e as próximas da série?' : 'Cancelar esta sessão?')) return;
      el.disabled = true;
      const n = await LM.cancelAppointment(S.G, cfg, a, el.dataset.all === '1', avisoMail);
      avisoCancelPag();
      closeModal(); toast(n > 1 ? n + ' sessões canceladas.' : 'Sessão cancelada.'); return viewAgenda();
    },
    'del-pac': el => delPac(el),
    'pay-open': el => payOpen(el),
    'ther-swap': el => therSwap(Number(el.dataset.i)),
    'evo-cobrar': el => evoCobrar(Number(el.dataset.i)),
    cep: el => cepBusca(el.closest('form')),
    'pac-imp': () => impForm(),
    contador: () => contadorForm(),
    'pac-cpf': () => pacCpfCsv(),
    'ver-senha': el => { const i = el.parentNode.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; el.textContent = i.type === 'password' ? 'Mostrar' : 'Esconder'; },
    'contador-csv': () => contadorBaixar().catch(e => toast(e.message, true)),
    'cobrar-link': el => cobrarLink(el),
    'cobrar-copy': () => { (navigator.clipboard ? navigator.clipboard.writeText(S._cobrarTxt) : Promise.reject()).then(() => toast('Mensagem copiada.')).catch(() => prompt('Copie a mensagem:', S._cobrarTxt)); },
    'hist-open': el => histOpen(el.dataset.p),
    'hist-view': el => histView(el.dataset.p),
    'pay-ok': el => { const p = S._payPac; payOk(S._payList[Number(el.dataset.i)], async () => { await ensurePatients(true); patForm(S.patients.find(x => x.id === p.id) || p); }); },
    'pay-del': el => { const p = S._payPac; payDel(Number(el.dataset.i), S._payList, () => paintPayBox(p)); },
    'fin-ok': el => payOk(S.fin.pendentes[Number(el.dataset.i)].rec, () => viewFinanceiro().catch(fail)),
    'fin-del': el => payDel(0, [S.fin.pendentes[Number(el.dataset.i)].rec], () => viewFinanceiro().catch(fail)),
    'fin-tab': el => { S.finTab = el.dataset.t; viewFinanceiro().catch(fail); },
    'fin-mes': el => { const n = Number(el.dataset.n); S.finYm = n ? ymAdd(S.finYm || ymNow(), n) : ymNow(); viewFinanceiro().catch(fail); },
    'fin-nf': async el => {
      const x = S.fin.receipts[Number(el.dataset.i)]; const n = prompt('Número da nota fiscal emitida pra ' + x.paciente_nome + ':'); if (!n) return;
      try { await LM.setReceiptNF(S.G, cfg, x, n, LM.today(), S.user.email, S.role.staff); } catch (e) { return toast(e.message, true); }
      toast('Nota registrada.'); viewFinanceiro().catch(fail);
    },
    'fin-undo': async el => {
      const x = S.fin.receipts[Number(el.dataset.i)];
      if (!confirm('Excluir o lançamento de ' + brl(x.valor) + ' de ' + x.paciente_nome + '?')) return;
      try { await LM.cancelReceipt(S.G, cfg, x, S.user.email, S.role.staff); } catch (e) { return toast(e.message, true); }
      toast('Lançamento excluído.'); viewFinanceiro().catch(fail);
    },
    'rep-pay': el => repPay(Number(el.dataset.i)),
    'rep-doc': el => repDoc(Number(el.dataset.i)),
    'fin-csv': () => finCsv(),
    'rep-det': el => document.getElementById('repdet' + el.dataset.i).classList.toggle('hidden'),
    'cad-pedir': el => cadPedir(el),
    'cad-cancela': el => cadCancela(el),
    'cad-conf': el => cadConferir(el).catch(fail),
    'cad-desc': () => cadDescartar(),
    'cad-print': el => cadPrint(el),
    'cad-abrir': el => { const i = S.patients.findIndex(x => x.id === el.dataset.id); if (i >= 0) patForm(S.patients[i]); },
    'anam-lanca': el => anamLanca(el.dataset.id),
    'anam-req': el => anamRequest(el),
    'anam-resp': el => anamResponses(el.dataset.id),
    'anam-fwd': () => anamForward(),
    'anam-resp-pdf': () => anamRespPdf(),
    'anam-copy': el => { (navigator.clipboard ? navigator.clipboard.writeText(el.dataset.l) : Promise.reject()).then(() => toast('Link copiado.')).catch(() => prompt('Copie o link:', el.dataset.l)); },
    'mail-setup': () => mailSetup(),
    'mail-save': async el => {
      const v = document.getElementById('mailurl').value.trim(), out = document.getElementById('mailurlres');
      if (v && !SCRIPT_RE.test(v)) { out.innerHTML = '<div class="note bad" style="margin-top:8px">Esse não parece o URL do app da Web. Ele começa com https://script.google.com/macros/s/ e termina com /exec.</div>'; return; }
      el.disabled = true;
      S.clinic = await LM.saveClinicInfo(S.G, cfg, Object.assign({}, await loadClinic(true), { emailUrl: v }), S.user.email, S.role.staff);
      el.disabled = false;
      out.innerHTML = `<div class="note ${v ? 'good' : 'info'}" style="margin-top:8px">${v ? 'URL salvo. Agora copie o código de novo (passo 6).' : 'URL removido. O sistema não avisa mais o robô.'}</div>`;
      const i = document.getElementById('mailcodeinfo'); if (i) i.textContent = v ? 'O código já vai com o URL salvo.' : 'Ainda sem URL.';
    },
    'mail-copy': async () => {
      const txt = await mailCode((await loadClinic()).emailUrl);
      try { await navigator.clipboard.writeText(txt); toast('Código copiado. Cole no Apps Script.'); }
      catch (e) { modal('Copie o código', `<textarea readonly style="min-height:320px;font:12px monospace">${esc(txt)}</textarea>`, '<span class="sp"></span><button class="btn" data-act="close">Fechar</button>', { wide: true }); }
    },
    'mail-check': async () => {
      const c = await loadClinic(true), box = document.getElementById('mailcheck');
      box.innerHTML = '<div class="note info">Verificando...</div>';
      const st = await mailStatus(c.emailUrl);
      box.innerHTML = `<div class="note ${st && st.ligado && !st.erro ? 'good' : 'warn'}">${mailSummary(c.emailUrl, st)}</div>`;
    },
    'conf-reload': () => viewConfirmacoes(),
    'conf-set': async el => {
      const a = S.conf[Number(el.dataset.i)]; el.disabled = true;
      await LM.setConfirmation(S.G, cfg, a, el.dataset.s, S.user.email);
      a.conf = el.dataset.s; a.confBy = S.user.email; a.confObs = ''; paintConf();
    },
    'conf-cancel': async el => {
      const a = S.conf[Number(el.dataset.i)];
      if (!confirm('Cancelar a sessão de ' + a.patientName + '? Isso apaga a sessão da agenda.')) return;
      el.disabled = true;
      await LM.cancelAppointment(S.G, cfg, a, false, avisoMail);
      if (!avisoCancelPag()) toast('Sessão cancelada.'); return viewConfirmacoes();
    },
    'new-pac': () => patForm(null),
    'edit-pac': el => patForm(S.patients[Number(el.dataset.i)]),
    'new-staff': () => staffForm(null),
    'edit-staff': el => staffForm(S.role.staff[Number(el.dataset.i)]),
    'troca-email': el => trocaEmailForm(el.dataset.e),
    'off-staff': async el => {
      if (!confirm('Desativar o acesso desta pessoa? Ela perde a planilha e as agendas na hora.')) return;
      el.disabled = true;
      const r = await LM.deactivateStaff(S.G, cfg, el.dataset.e, S.user.email);
      if (r.failed.length) { document.getElementById('staffres').innerHTML = '<div class="note ok">Acesso desativado nas agendas.</div>' + failureHtml(r.failed); el.remove(); }
      else { closeModal(); toast('Acesso desativado.'); }
      return viewEquipe();
    },
    sync: el => runSync(el),
    'evo-sel': el => { S.evoSel = el.dataset.id; document.querySelectorAll('#ovw .card').forEach(c => c.classList.toggle('on', c === el)); document.getElementById('evobody').innerHTML = '<div class="loading"><span class="spin"></span>Carregando...</div>'; return paintEvo(evoTargets().find(t => t.evoId === S.evoSel)); },
    'evo-new': el => evoForm(Number(el.dataset.i)),
    'evo-faltou': el => evoFaltou(Number(el.dataset.i)),
    'evo-tab': el => { S.evoTab = el.dataset.t; return paintEvo(S.evo.t); },
    'evo-export': () => exportForm(),
    'doc-evo': el => makeDoc('evo', el.dataset.f, el.dataset.id),
    'doc-anam': el => makeDoc('anam', el.dataset.f, el.dataset.id),
    'anam-blank': el => makeDoc('anam', el.dataset.f, null),
    'evo-blank': el => makeDoc('evo-blank', el.dataset.f, null),
    'anam-new': el => anamForm(el.dataset.p),
    'anam-view': el => anamView(el.dataset.id),
    'clinic-edit': () => clinicForm(),
    'evo-view': el => evoView(el.dataset.id),
    'comp-open': el => { el.remove(); compOpen(el.dataset.id); },
    'comp-save': async el => { el.disabled = true; await compSave(el.dataset.id); },
    'run-setup': el => runSetup(el),
    'copy-cfg': async () => {
      const txt = document.getElementById('cfgtext').textContent;
      try { await navigator.clipboard.writeText(txt); toast('Copiado.'); }
      catch (e) { const r = document.createRange(); r.selectNodeContents(document.getElementById('cfgtext')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Selecionei o texto, use Copiar do seu aparelho.'); }
    }
  };
  const CHANGES = {
    day: el => { if (el.value) { S.date = el.value; viewAgenda().catch(fail); } },
    sday: el => { if (el.value) { S.date = el.value; viewSalas().catch(fail); } },
    prof: el => {
      const first = document.querySelector('select.prof');
      const room = document.getElementById('roomsel');
      const s = S.role.staff.find(x => LM.normEmail(x.email) === LM.normEmail(el.value));
      const sv = document.getElementById('servsel');
      if (el === first && sv && s) {
        const ops = LM.servicosPara(S._prices, s.especialidade), want = LM.areaOf(s.especialidade);
        sv.innerHTML = ops.map(x => `<option value="${esc(x.key)}" ${x.key === want ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
      }
      if (el !== first || !room || room.value) return;
      const k = LM.defaultRoomFor(s && s.especialidade);
      if (k) room.value = k;
    },
    'serv-set': el => servSet(el),
    'imp-file': el => impArquivo(el).catch(e => toast(e.message, true)),
    'imp-pac': el => { S._imp[Number(el.dataset.i)].pid = el.value; impLinha(Number(el.dataset.i)); },
    'imp-ck': () => impConta(),
    'fin-mesmo': el => { const w = document.getElementById('finnome'); w.classList.toggle('hidden', el.checked); if (el.checked) w.querySelector('input').value = ''; },
    patsel: el => {
      const p = S.patients.find(x => x.id === el.value), box = document.getElementById('patinfo');
      if (!p || !box) return;
      box.innerHTML = pagChip(p) + (p.nascimento ? ` <span class="fine">${age(p.nascimento)}</span>` : '');
      if (p.pagamento === 'pacote') LM.packageUsage(S.G, cfg, p).then(u => {
        const k = u.packs[u.packs.length - 1]; if (document.getElementById('patinfo') !== box) return;
        box.insertAdjacentHTML('beforeend', k ? ` <span class="chip ${k.faltam <= 0 ? 'amber' : 'gray'}">${k.faltam > 0 ? 'pacote: faltam marcar ' + k.faltam : 'pacote completo: lance o próximo'}</span>` : ' <span class="chip amber">sem pacote lançado</span>');
      }).catch(() => {});
    },
    pag: el => {
      document.getElementById('pag-plano').classList.toggle('hidden', el.value !== 'plano');
      document.getElementById('pag-pacote').classList.toggle('hidden', el.value !== 'pacote');
    },
    pres: el => document.getElementById('evo-sess').classList.toggle('hidden', el.value === 'faltou'),
    pfil: () => paintPatients(),
    'conf-h': el => { S.confHours = Number(el.value); viewConfirmacoes(); },
    'anam-area': el => { const q = document.getElementById('areaq'); if (q) q.textContent = el.value ? window.LMDocs.AREAS[el.value][1] : ''; },
    perfil: () => syncPerfil(),
    'pay-tipo': () => payTipo(), 'pay-ref': () => payTipo(), 'pay-area': () => payTipo(), 'pay-prev': () => payPrev(), 'pay-serv': () => { S._payServOnly = true; payTipo(); }, 'pay-st': () => { S._payStatusOnly = true; payTipo(); },
    'fin-nf': el => { S.finSemNF = el.checked; paintFin(); }
  };
  const INPUTS = {
    'pay-prev': () => payPrev(),
    pfilter: el => {
      const q = el.value.trim().toLowerCase(), sel = document.getElementById('patsel');
      let vis = [];
      Array.from(sel.options).forEach(o => { if (!o.value) return; o.hidden = !!q && !o.text.toLowerCase().includes(q); if (!o.hidden) vis.push(o); });
      if (q && vis.length === 1) { sel.value = vis[0].value; CHANGES.patsel(sel); }
    },
    'anam-txt': el => anamPrev(el),
    psearch: () => paintPatients(),
    cep: el => { const d = el.value.replace(/\D/g, ''); if (d.length > 5) el.value = d.slice(0, 5) + '-' + d.slice(5, 8); if (d.length === 8 && el.dataset.ultimo !== d) cepBusca(el.form); },
    ansearch: el => { document.getElementById('anlist').innerHTML = anamRows(S.evo.list.filter(e => e.tipo === 'anamnese').sort((a, b) => b.criado_em.localeCompare(a.criado_em)), S.evo.list.filter(e => e.tipo === 'complemento'), el.value); },
    evsearch: el => {
      const regs = S.evo.list.filter(e => e.tipo === 'registro').sort((a, b) => (b.data_atendimento + b.inicio).localeCompare(a.data_atendimento + a.inicio));
      document.getElementById('evlist').innerHTML = evoTable(regs, S.evo.list.filter(e => e.tipo === 'complemento'), el.value);
    }
  };
  const SUBMITS = { appt: submitAppt, pac: submitPac, staff: submitStaff, evo: submitEvo, clinic: submitClinic, export: submitExport, anam: submitAnam, fwd: submitForward, pay: submitPay, payok: submitPayOk, swap: submitSwap, hist: submitHist, fincfg: submitFinCfg, rep: submitRep, troca: submitTroca, contador: submitContador, imp: submitImp, anamlanca: submitAnamLanca, cadconf: submitCadConf };

  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el || !ACTIONS[el.dataset.act]) return;
    if (el.tagName === 'BUTTON' && el.type === 'submit' && el.closest('form')) return;
    e.preventDefault();
    try { await ACTIONS[el.dataset.act](el, e); } catch (err) { if (el.disabled) el.disabled = false; fail(err); }
  });
  document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && CHANGES[el.dataset.change]) CHANGES[el.dataset.change](el, e); });
  document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el && INPUTS[el.dataset.input]) INPUTS[el.dataset.input](el, e); });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('form[data-submit]');
    if (!f) return;
    e.preventDefault();
    const btn = f.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    f.querySelectorAll('#evoerr,#pacerr,#conf,#anamerr,#experr,#clinicerr').forEach(x => { x.innerHTML = ''; });
    try { await SUBMITS[f.dataset.submit](f); } catch (err) { fail(err); }
    finally { if (btn && document.body.contains(btn)) btn.disabled = false; }
  });

  retoma();
})();
