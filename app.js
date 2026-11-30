/* Espaço LivreMente - telas */
(function () {
  'use strict';
  const cfg = window.LM_CONFIG, LM = window.LM;
  const root = document.getElementById('root');
  const PRAZO = () => Number(cfg.PRAZO_EVOLUCAO || 1);   // dias depois da sessão; 1 = até 23:59 do dia seguinte

  const STAFF_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
  const THER_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/spreadsheets';

  const S = { user: null, role: null, G: null, view: '', date: LM.today(), patients: null, items: [], evo: null, evoSel: '', evoTab: 'evo', badge: 0, clinic: null };
  let token = null, tokenExp = 0, scopes = '', hint = '';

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
    x: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const ic = k => `<svg class="i" viewBox="0 0 24 24">${ICON[k] || ''}</svg>`;

  /* ---------- avisos ---------- */
  let toastTimer;
  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' err' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), bad ? 7000 : 3500);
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
    scopes = kind === 'staff' ? STAFF_SCOPES : THER_SCOPES;
    try {
      await requestToken('select_account');
      busy('Entrando...');
      S.G = LM.makeGoogle(getToken);
      const info = await S.G.userinfo();
      S.user = { email: info.email, name: info.name || info.email };
      hint = info.email;
      S.role = await LM.detectRole(S.G, cfg, info.email);
      if (S.role.mode === 'terapeuta' && !S.role.person.nome) S.role.person.nome = S.user.name;
      route();
    } catch (e) { renderLogin(e.message); }
  }

  function logout() {
    try { if (token && window.google) google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* segue */ }
    token = null; tokenExp = 0; S.user = null; S.role = null; S.G = null; S.patients = null; S.evo = null; S.badge = 0;
    const b = document.getElementById('expired'); if (b) b.remove();
    closeModal(); renderLogin();
  }

  /* ---------- estrutura ---------- */
  function busy(msg) { root.innerHTML = `<div class="login-wrap"><div class="card pad"><span class="spin"></span>${esc(msg || 'Carregando...')}</div></div>`; }

  function renderLogin(msg) {
    root.innerHTML = `<div class="login-wrap"><div class="login">
      <div class="brand"><div><img src="livremente-logo.png" alt=""><h1>Espaço LivreMente</h1><p>Agenda, pacientes e evoluções da clínica em um só lugar.</p></div>
        <div class="tag">Acesso restrito à equipe. Cada pessoa entra com a própria conta Google.</div></div>
      <div class="form"><h2>Entrar</h2><p>Escolha como você trabalha na clínica.</p>
        ${msg ? `<div class="note bad">${esc(msg)}</div>` : ''}
        <div class="stack">
          <button class="btn primary" data-act="login-staff">${ic('agenda')}<span class="t">Equipe da clínica<small>Administração, gerência e recepção</small></span></button>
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
      if (isAdmin() || S.role.perfil === 'gerente') n.push(['equipe', 'Equipe']);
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
    go(m === 'staff' ? 'agenda' : 'minha');
    if (LM.isOwner(cfg, S.user.email)) LM.syncAccess(S.G, cfg, S.user.email).then(r => { if (S.view === 'equipe') viewEquipe(); }).catch(() => {});
  }
  function go(view) {
    const ok = navItems().map(x => x[0]).concat(['setup']);
    if (S.role && S.role.mode !== 'setup' && !ok.includes(view)) view = (navItems()[0] || ['agenda'])[0];
    S.view = view;
    shell('<div class="loading"><span class="spin"></span>Carregando...</div>');
    const run = { agenda: viewAgenda, pacientes: viewPacientes, equipe: viewEquipe, minha: viewMinha, salas: viewSalas, setup: viewSetup, evolucoes: viewEvolucoes, confirmacoes: viewConfirmacoes }[view];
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
    const isToday = S.date === LM.today();
    main(header('Agenda', 'Atendimentos por sala', `<button class="btn primary" data-act="new-appt">${ic('plus')}Agendar</button>`) + `
      <div class="toolbar"><div class="datebox">
        <button class="btn icon" data-act="day" data-n="-1" aria-label="Dia anterior">${ic('left')}</button>
        <input type="date" id="dayin" value="${S.date}" data-change="day" aria-label="Dia">
        <button class="btn icon" data-act="day" data-n="1" aria-label="Próximo dia">${ic('right')}</button></div>
        <button class="btn" data-act="today" ${isToday ? 'disabled' : ''}>Hoje</button>
        <span class="daylabel">${fmtDate(S.date)}</span></div>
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
      ${schedGrid(items)}
      <div class="mlist">${LM.ROOMS.map((r, ri) => {
        const mine = items.map((a, i) => [a, i]).filter(([a]) => a.roomKey === r.key);
        return `<div class="card pad"><h3 style="display:flex;align-items:center;gap:8px"><span class="dot c${ri}" style="width:9px;height:9px;border-radius:50%;display:inline-block"></span>${esc(r.label)}<span class="sp" style="flex:1"></span><span class="chip ${mine.length ? '' : 'green'}">${mine.length ? mine.length + ' no dia' : 'livre'}</span></h3>
          ${mine.length ? mine.map(([a, i]) => evCard(a, i, ri)).join('<div style="height:8px"></div>') : '<div class="empty" style="padding:6px">Nenhum atendimento.</div>'}</div>`;
      }).join('')}</div>`;
    const body = document.querySelector('.sched .body');
    if (body) { const first = body.querySelector('.ev'); if (first) body.scrollTop = Math.max(0, first.offsetTop - 40); }
  }
  function evCard(a, i, ri) {
    if (a.manual) return `<div class="ev manual" style="position:static;padding:10px 12px"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)}</span><b>${esc(a.title)}</b><span class="pr">Criado direto no Google Agenda</span></div>`;
    return `<button class="ev c${ri}${evCls(a)}" style="position:static;width:100%;padding:10px 12px" data-act="appt" data-i="${i}"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)}${evMark(a)}</span><b>${esc(a.patientName)}</b><span class="pr">${esc(a.therapistName)}</span></button>`;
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
        return `<button class="ev c${ri}${evCls(a)}" style="top:${top}px;height:${h}px" data-act="appt" data-i="${i}" title="${esc(a.patientName + ' · ' + a.therapistName + (a.conf ? ' · ' + LM.CONF[a.conf] : ''))}"><span class="tm">${hhmm(a.start)} às ${hhmm(a.end)}${evMark(a)}</span><b>${esc(a.patientName)}</b>${h > 50 ? `<span class="pr">${esc(a.therapistName)}</span>` : ''}</button>`;
      }).join('');
      return `<div class="colr" style="height:${H}px">${lines}${nowLine}${evs}</div>`;
    }).join('');
    return `<div class="card sched"><div class="head"><div></div>${LM.ROOMS.map((r, ri) => `<div><span class="dot c${ri}"></span>${esc(r.label)}</div>`).join('')}</div>
      <div class="body"><div class="times" style="height:${H}px">${times}</div>${cols}</div></div>`;
  }

  const evCls = a => (a.conf === 'cancelou' || a.conf === 'nao_vem') ? ' off' : '';
  const evMark = a => a.conf === 'confirmada' ? ' <span class="mk ok" aria-label="confirmada">✓</span>' : a.conf === 'reagendar' ? ' <span class="mk re">reagendar</span>' : (a.conf === 'cancelou' || a.conf === 'nao_vem') ? ' <span class="mk no">' + (a.conf === 'cancelou' ? 'cancelou' : 'não vem') + '</span>' : '';
  function apptDetail(i) {
    const a = S.items[i]; if (!a || a.manual) return;
    modal(esc(a.patientName), `<dl class="kv">
        <dt>Quando</dt><dd>${fmtDate(dateOf(a.start))}, ${hhmm(a.start)} às ${hhmm(a.end)}</dd>
        <dt>Sala</dt><dd>${esc(roomLabel(a.roomKey))}</dd>
        <dt>${a.therapists.length > 1 ? 'Profissionais' : 'Profissional'}</dt><dd>${a.therapists.map(t => esc(t.nome)).join('<br>')}</dd>
        <dt>Atendimento</dt><dd>${pagChip(a.pagamento, a.pagamentoInfo) || '<span class="muted">não informado</span>'}</dd>
        <dt>Confirmação</dt><dd>${confChip(a.conf)}${a.confObs ? `<div class="recado">“${esc(a.confObs)}”</div>` : ''}</dd>
        ${a.seriesId ? '<dt>Repetição</dt><dd>Faz parte de uma série semanal</dd>' : ''}
      </dl>`,
      `<button class="btn danger" data-act="do-cancel" data-i="${i}" data-all="0">Cancelar este</button>
       ${a.seriesId ? `<button class="btn danger" data-act="do-cancel" data-i="${i}" data-all="1">Este e os próximos</button>` : ''}
       <span class="sp"></span><button class="btn" data-act="close">Fechar</button>`);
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
    modal('Agendar atendimento', `
      <div class="field"><label>Paciente <span class="req">*</span></label>
        <input type="search" placeholder="Digite para filtrar" data-input="pfilter" style="margin-bottom:6px" autocomplete="off">
        <select name="patient" id="patsel" required data-change="patsel"><option value="" disabled selected hidden>Selecione o paciente</option>${pats.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>
        <div id="patinfo" class="fine" style="margin-top:6px"></div></div>
      <div class="field"><label>Profissionais <span class="req">*</span></label>
        <div id="profrows"><div class="prof-row"><select class="prof" required data-change="prof">${profOptions(ther)}</select></div></div>
        <button type="button" class="btn small" data-act="add-prof">${ic('plus')}Adicionar profissional</button>
        <div class="fine" style="margin-top:6px">Para atendimento multidisciplinar, adicione quem atende junto.</div></div>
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
    const ths = emails.map(e => S.role.staff.find(s => LM.normEmail(s.email) === LM.normEmail(e))).map(s => ({ email: s.email, nome: s.nome, calId: s.calId }));
    const open = cfg.OPEN || '08:00', close = cfg.CLOSE || '18:00';
    const endMs = LM.msOf(LM.toISO(d.date, d.time)) + Number(d.dur) * 60000;
    if (d.time < open || hhmmMs(endMs) > close || LM.localParts(endMs).date !== d.date) {
      if (!confirm(`Esse horário fica fora do funcionamento da clínica (${open} às ${close}). Marcar mesmo assim?`)) return;
    }
    const r = await LM.bookSeries(S.G, cfg, {
      patient: pat, therapists: ths, roomKey: d.room, date: d.date, time: d.time, duration: d.dur, weeks: d.weeks, createdBy: S.user.email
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
        <label class="check" style="margin:0"><input type="checkbox" id="pinat" data-change="pfil"> Mostrar inativos</label></div>
      <div class="card" id="plist"></div>
      <p class="fine" style="margin-top:10px">O cadastro guarda só dados administrativos. Informação clínica vai nas evoluções.</p>`);
    paintPatients();
  }
  function paintPatients() {
    const q = (document.getElementById('psearch').value || '').trim().toLowerCase();
    const fil = document.getElementById('pfil').value, inat = document.getElementById('pinat').checked;
    const list = S.patients.map((p, i) => [p, i]).filter(([p]) => (!q || p.nome.toLowerCase().includes(q)) && (!fil || p.pagamento === fil) && (inat || p.ativo !== 'não'));
    document.getElementById('plist').innerHTML = list.length ? `<table class="tbl"><thead><tr><th>Paciente</th><th>Responsável</th><th>Telefone</th><th>Atendimento</th><th></th></tr></thead><tbody>` +
      list.map(([p, i]) => `<tr class="click" data-act="edit-pac" data-i="${i}">
        <td><div class="who-cell"><span class="avatar">${esc(initials(p.nome))}</span><div><div class="n">${esc(p.nome)}</div><div class="s">${p.nascimento ? br(p.nascimento) + ' · ' + age(p.nascimento) : 'Nascimento não informado'}</div></div></div></td>
        <td class="${p.responsavel ? '' : 'hide-m'}">${esc(p.responsavel) || '<span class="muted">-</span>'}</td>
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
        <div class="grid2"><div class="field"><label>Responsável</label><input name="responsavel" value="${esc(p.responsavel || '')}"></div>
          <div class="field"><label>Telefone (WhatsApp)</label><input type="tel" name="telefone" value="${esc(p.telefone || '')}" placeholder="(21) 99999-9999"></div></div>
        <div class="grid2"><div class="field"><label>E-mail 1</label><input type="email" name="email1" value="${esc(p.email1 || '')}" autocomplete="off" placeholder="responsavel@email.com"></div>
          <div class="field"><label>E-mail 2 (opcional)</label><input type="email" name="email2" value="${esc(p.email2 || '')}" autocomplete="off"></div></div>
        <label class="check"><input type="checkbox" name="aceita_email" value="1" ${p.aceita_email === 'sim' ? 'checked' : ''}> O responsável aceita receber e-mails e mensagens da clínica (agendamento, lembretes e documentos)</label>
        <p class="fine" style="margin:4px 0 0">Com e-mail e aceite, o responsável recebe o aviso quando a sessão é marcada e um lembrete na véspera, com botões pra confirmar, reagendar ou cancelar.</p>
      </fieldset>
      <fieldset class="fs"><legend>Forma de atendimento</legend>
        <div class="field"><div class="seg">${seg('particular', 'Particular', 'paga por sessão')}${seg('plano', 'Plano de saúde', 'convênio')}${seg('pacote', 'Pacote', 'sessões fechadas')}</div></div>
        <div id="pag-plano" class="${pag === 'plano' ? '' : 'hidden'}"><div class="grid3">
          <div class="field"><label>Plano de saúde <span class="req">*</span></label><input name="convenio" value="${esc(p.convenio || '')}" placeholder="Ex.: Unimed"></div>
          <div class="field"><label>Nº da carteirinha</label><input name="carteirinha" value="${esc(p.carteirinha || '')}"></div>
          <div class="field"><label>Validade</label><input type="date" name="validade_carteirinha" value="${esc(p.validade_carteirinha || '')}"></div></div></div>
        <div id="pag-pacote" class="${pag === 'pacote' ? '' : 'hidden'}"><div class="grid2">
          <div class="field"><label>Sessões no pacote <span class="req">*</span></label><input type="number" min="1" max="200" name="pacote_sessoes" value="${esc(p.pacote_sessoes || '')}"></div>
          <div class="field"><label>Início do pacote</label><input type="date" name="pacote_inicio" value="${esc(p.pacote_inicio || LM.today())}"></div></div>
          <div id="pacuso"></div></div>
      </fieldset>
      <div class="field"><label>Observações de cadastro</label><textarea name="observacoes" placeholder="Ex.: prefere horário da manhã. Não escreva informação clínica aqui.">${esc(p.observacoes || '')}</textarea></div>
      <div id="pacerr"></div>`,
      `${p.id && isAdmin() ? `<button type="button" class="btn danger" data-act="del-pac" data-id="${esc(p.id)}">Excluir cadastro</button>` : ''}<span class="sp"></span><button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button>`, { form: 'pac', wide: true });
    if (p.id && pag === 'pacote') {
      LM.packageUsage(S.G, cfg, p).then(u => {
        const el = document.getElementById('pacuso');
        if (el) el.innerHTML = `<div class="note ${u.left <= 0 ? 'bad' : u.left <= 2 ? 'warn' : 'info'}">Pacote: <b>${u.done}</b> realizadas, <b>${u.booked}</b> marcadas, <b>${Math.max(0, u.left)}</b> ${u.left === 1 ? 'restante' : 'restantes'} de ${u.total}.${u.left < 0 ? ' Passou do pacote em ' + (-u.left) + '.' : ''}</div>`;
      }).catch(() => {});
    }
  }
  async function submitPac(f) {
    const d = Object.fromEntries(new FormData(f));
    const input = Object.assign({}, d, { _row: Number(d._row) || 0 });
    if (d.id) input.ativo = d.ativo === '1';
    try { await LM.savePatient(S.G, cfg, input, S.user.email); }
    catch (e) { document.getElementById('pacerr').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    closeModal(); toast('Paciente salvo.');
    await ensurePatients(true);
    if (S.view === 'pacientes') viewPacientes();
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

  /* ---------- e-mails automáticos (robô no Apps Script da conta da clínica) ---------- */
  const SCRIPT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  function pingMail(seriesId, pat) {
    loadClinic().then(c => {
      if (!c.emailUrl || !SCRIPT_RE.test(c.emailUrl)) return;
      fetch(c.emailUrl + '?a=ping&s=' + encodeURIComponent(seriesId || ''), { mode: 'no-cors' }).catch(() => {});
      if (pat && pat.aceita_email === 'sim' && pat.email1) toast('Sessão marcada. O e-mail de aviso sai em instantes para ' + pat.email1 + '.');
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
    return `<span class="chip green">Ligado</span> Última verificação ${st.ultimo ? when2(st.ultimo) : 'ainda não rodou'} · ${st.cota} envios livres hoje`;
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
    await ensurePatients();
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
        <dt>Gerente</dt><dd>Agenda, confirmações, pacientes e equipe (só leitura da equipe). Não vê evoluções.</dd>
        <dt>Atende pacientes</dt><dd>Quem não é terapeuta mas tem "Também atende" marcado ganha agenda e evoluções próprias, e só vê as próprias.</dd>
        <dt>Recepção</dt><dd>Agenda, confirmações e cadastro de pacientes. Não vê equipe nem evoluções.</dd>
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
    modal(s.email ? 'Editar acesso' : 'Adicionar pessoa', `
      <div class="field"><label>E-mail Google da pessoa <span class="req">*</span></label><input type="email" name="email" value="${esc(s.email || '')}" ${s.email ? 'readonly' : ''} required autocomplete="off"></div>
      <div class="field"><label>Nome <span class="req">*</span></label><input name="nome" value="${esc(s.nome || '')}" required autocomplete="off"></div>
      <div class="grid2">
        <div class="field"><label>Perfil <span class="req">*</span></label><select name="perfil" data-change="perfil" data-prev="${esc(s.perfil || '')}" required ${self ? 'disabled' : ''}>
          <option value="" disabled ${s.perfil ? '' : 'selected'} hidden>Selecione o perfil</option>
          ${LM.PROFILES.map(p => `<option value="${p}" ${s.perfil === p ? 'selected' : ''}>${LM.PROFILE_LABEL[p]}</option>`).join('')}</select>
          ${self ? `<input type="hidden" name="perfil" value="${esc(s.perfil)}"><div class="fine">Seu próprio perfil só outro administrador muda.</div>` : ''}</div>
        <div class="field"><label>Especialidade</label><input name="especialidade" value="${esc(s.especialidade || '')}" placeholder="Fonoaudiologia, TO..."></div>
      </div>
      <div class="field"><label>Registro profissional</label><input name="registro" value="${esc(s.registro || '')}" placeholder="Ex.: CRP 05/12345, CRFa 1-12345, CREFITO-2 123456-F"><div class="fine">Sai embaixo da assinatura nas evoluções e anamneses, pronto pro carimbo.</div></div>
      <div class="field ${s.perfil === 'terapeuta' ? 'hidden' : ''}" id="atendewrap"><label class="check"><input type="checkbox" name="atende" value="1" ${s.atende ? 'checked' : ''}> Também atende pacientes (ganha agenda e evoluções próprias)</label></div>
      <div class="note info">Lembrete: o e-mail também precisa estar em "Usuários de teste" no Google Cloud enquanto o app estiver em modo de teste.</div>
      <div id="staffres"></div>`,
      `${s.email && s.ativo && !self ? `<button type="button" class="btn danger" data-act="off-staff" data-e="${esc(s.email)}">Desativar acesso</button>` : ''}<span class="sp"></span>
       <button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button>`, { form: 'staff' });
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
    if (cals.length) h += `<div class="note bad"><b>${cals.length} liberação(ões) de agenda falharam.</b> Entre com a conta da clínica e clique em "Sincronizar acessos".<br><span class="fine">${esc(cals[0].error)}</span></div>`;
    return h;
  }
  async function submitStaff(f) {
    const d = Object.fromEntries(new FormData(f));
    const box = document.getElementById('staffres');
    if (!d.perfil) { box.innerHTML = '<div class="note bad">Escolha o perfil.</div>'; return; }
    box.innerHTML = '<div class="note info"><span class="spin"></span>Criando agenda e liberando acessos. Pode levar alguns segundos.</div>';
    let r;
    try { r = await LM.saveStaff(S.G, cfg, { email: d.email, nome: d.nome, perfil: d.perfil, especialidade: d.especialidade, registro: d.registro, atende: d.atende === '1' }, S.user.email); }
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
    const tabs = `<div class="toolbar" style="gap:6px"><button class="btn ${S.evoTab === 'evo' ? 'primary' : ''}" data-act="evo-tab" data-t="evo">Evoluções</button><button class="btn ${S.evoTab === 'anam' ? 'primary' : ''}" data-act="evo-tab" data-t="anam">Anamneses</button></div>`;
    if (S.evoTab === 'anam') { document.getElementById('evobody').innerHTML = tabs + anamList(); return; }
    document.getElementById('evobody').innerHTML = tabs + `
      <div class="sec-title">Pendentes ${r.atrasadas ? `<span class="chip red">${r.atrasadas} atrasada${r.atrasadas > 1 ? 's' : ''}</span>` : ''}</div>
      ${r.pending.length ? `<div class="items">${r.pending.map((p, i) => {
        const d = dateOf(p.start), [, m, dd] = d.split('-');
        const venceHoje = !p.atrasada && p.prazo === today;
        return `<div class="card item ${p.atrasada ? 'late' : venceHoje ? 'soon' : ''}"><div class="when"><b>${dd}</b><span>${MES[+m - 1]}</span></div>
          <div class="g"><b>${esc(p.patientName)}</b><div class="s">${hhmm(p.start)} às ${hhmm(p.end)} · ${esc(p.room)}${p.team ? ' · com ' + esc(p.team) : ''}</div>
            <div style="margin-top:4px">${p.atrasada ? `<span class="chip red">Atrasada ${p.diasAtraso} dia${p.diasAtraso > 1 ? 's' : ''} (prazo ${br(p.prazo)})</span>` : venceHoje ? '<span class="chip amber">Prazo termina hoje</span>' : `<span class="chip gray">Prazo até ${br(p.prazo)}</span>`}</div></div>
          ${own ? `<button class="btn primary small" data-act="evo-new" data-i="${i}">Registrar</button>` : ''}</div>`;
      }).join('')}</div>` : '<div class="card empty">Nenhuma evolução pendente nos últimos 60 dias.</div>'}
      <div class="sec-title">Registradas</div>
      <div class="toolbar"><input type="search" placeholder="Buscar paciente" data-input="evsearch"><span class="sp"></span>${regs.length ? '<button class="btn" data-act="evo-export">Exportar relatório</button>' : ''}</div>
      <div class="card" id="evlist">${evoTable(regs, comps, '')}</div>`;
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
    if (kind === 'evo') {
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
  function anamList() {
    const list = S.evo.list.filter(e => e.tipo === 'anamnese').sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    const comps = S.evo.list.filter(e => e.tipo === 'complemento');
    return `<div class="toolbar">${S.evo.own ? `<button class="btn primary" data-act="anam-new">${ic('plus')}Nova anamnese</button>` : ''}<span class="sp"></span>
        <span class="fine">Ficha em branco:</span><button class="btn small" data-act="anam-blank" data-f="pdf">PDF</button><button class="btn small" data-act="anam-blank" data-f="word">Word</button></div>
      <div class="card">${list.length ? `<table class="tbl"><thead><tr><th>Paciente</th><th>Data</th><th>Área</th><th></th></tr></thead><tbody>${list.map(e => {
        const d = LM.anamneseData(e), nc = comps.filter(c => c.referente_a === e.id).length;
        return `<tr class="click" data-act="anam-view" data-id="${esc(e.id)}"><td><div class="n">${esc(e.paciente_nome)}</div><div class="s">${e.nascimento ? age(e.nascimento) : ''}</div></td><td>${br(e.data_atendimento)}</td>
          <td>${d.area ? esc((window.LMDocs.AREAS[d.area] || [d.area])[0]) : '<span class="muted">-</span>'}</td><td style="text-align:right">${nc ? `<span class="chip gray">+${nc} complemento${nc > 1 ? 's' : ''}</span>` : ''}</td></tr>`;
      }).join('')}</tbody></table>` : '<div class="empty">Nenhuma anamnese registrada.</div>'}</div>
      <p class="fine" style="margin-top:10px">A anamnese fica junto das evoluções do profissional: só ele e os administradores conseguem abrir.</p>`;
  }
  async function anamForm() {
    const t = S.evo.t;
    const pats = await LM.professionalPatients(S.G, t.calId);
    if (!pats.length) return modal('Nova anamnese', '<div class="note warn">Nenhum paciente na sua agenda ainda. A anamnese é feita para pacientes agendados com você.</div>', '<button class="btn" data-act="close">Fechar</button>');
    S._anamPats = pats;
    const D = window.LMDocs, area = D.areaFor(t.especialidade);
    const field = ([k, label, type, o]) => {
      if (type === 'opt') return `<div class="field"><label>${esc(label)}</label><div class="seg" style="grid-auto-flow:column">${o.map(x => `<label style="padding:8px 10px"><input type="radio" name="a_${k}" value="${esc(x)}"><span>${esc(x)}</span></label>`).join('')}</div></div>`;
      if (type === 'long') return `<div class="field"><label>${esc(label)}${k === 'queixa' ? ' <span class="req">*</span>' : ''}</label><textarea name="a_${k}" rows="3"></textarea></div>`;
      return `<div class="field"><label>${esc(label)}</label><input name="a_${k}" autocomplete="off"></div>`;
    };
    const secs = D.ANAM.map(sec => `<fieldset class="fs"><legend>${esc(sec.t)}</legend>
      ${sec.marcos ? `<table class="tbl" style="margin-bottom:12px"><thead><tr><th>Com que idade</th><th style="width:28%">Idade</th><th>Observação</th></tr></thead><tbody>${sec.marcos.map((m, i) => `<tr><td>${esc(m)}</td><td><input name="m_${i}_idade" placeholder="ex.: 1a 2m"></td><td><input name="m_${i}_obs"></td></tr>`).join('')}</tbody></table>` : ''}
      ${sec.f.length > 2 && sec.f.every(x => !x[2]) ? `<div class="grid2">${sec.f.map(field).join('')}</div>` : sec.f.map(field).join('')}</fieldset>`).join('');
    modal('Nova anamnese', `
      <div class="grid2"><div class="field"><label>Paciente <span class="req">*</span></label><select name="pac" required><option value="" disabled selected hidden>Selecione o paciente</option>${pats.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></div>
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
    window.LMDocs.ANAM.forEach(sec => (sec.marcos || []).forEach((m, i) => dados.marcos.push({ idade: d[`m_${i}_idade`] || '', obs: d[`m_${i}_obs`] || '' })));
    try { await LM.saveAnamnese(S.G, S.evo.t.evoId, { paciente_id: p.id, paciente_nome: p.nome, nascimento: p.nascimento, data: d.data, dados }, { email: S.user.email, nome: S.evo.t.nome }); }
    catch (e) { return err(e.message); }
    closeModal(); toast('Anamnese salva.'); S.evoTab = 'anam'; await paintEvo(S.evo.t);
  }
  function anamView(id) {
    const e = S.evo.list.find(x => x.id === id); if (!e) return;
    const D = window.LMDocs, d = LM.anamneseData(e);
    const comps = S.evo.list.filter(c => c.tipo === 'complemento' && c.referente_a === id).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    const mine = LM.normEmail(e.autor_email) === me();
    const val = v => v ? `<p>${esc(v)}</p>` : '<p class="muted">Não informado</p>';
    let h = `<div class="ptbox"><b>${esc(e.paciente_nome)}</b><span>Nascimento: ${e.nascimento ? br(e.nascimento) + ' (' + age(e.nascimento) + ')' : 'não informado'}</span><span>Anamnese de ${br(e.data_atendimento)} · ${esc(e.autor_nome)}</span></div>`;
    D.ANAM.forEach(sec => {
      const rows = sec.f.filter(([k]) => d[k]);
      const marcos = (sec.marcos || []).map((m, i) => [m, (d.marcos || [])[i] || {}]).filter(([, r]) => r.idade || r.obs);
      if (!rows.length && !marcos.length) return;
      h += `<div class="evo-block"><h5>${esc(sec.t)}</h5>${marcos.map(([m, r]) => `<p><b>${esc(m)}:</b> ${esc(r.idade)}${r.obs ? ' · ' + esc(r.obs) : ''}</p>`).join('')}${rows.map(([k, l]) => `<p><b>${esc(l)}</b><br>${esc(d[k])}</p>`).join('')}</div>`;
    });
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
    'do-cancel': async el => {
      const a = S.items[Number(el.dataset.i)];
      if (!confirm(el.dataset.all === '1' ? 'Cancelar esta sessão e as próximas da série?' : 'Cancelar esta sessão?')) return;
      el.disabled = true;
      const n = await LM.cancelAppointment(S.G, cfg, a, el.dataset.all === '1', avisoMail);
      closeModal(); toast(n > 1 ? n + ' sessões canceladas.' : 'Sessão cancelada.'); return viewAgenda();
    },
    'del-pac': el => delPac(el),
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
      toast('Sessão cancelada.'); return viewConfirmacoes();
    },
    'new-pac': () => patForm(null),
    'edit-pac': el => patForm(S.patients[Number(el.dataset.i)]),
    'new-staff': () => staffForm(null),
    'edit-staff': el => staffForm(S.role.staff[Number(el.dataset.i)]),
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
    'evo-tab': el => { S.evoTab = el.dataset.t; return paintEvo(S.evo.t); },
    'evo-export': () => exportForm(),
    'doc-evo': el => makeDoc('evo', el.dataset.f, el.dataset.id),
    'doc-anam': el => makeDoc('anam', el.dataset.f, el.dataset.id),
    'anam-blank': el => makeDoc('anam', el.dataset.f, null),
    'anam-new': () => anamForm(),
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
      if (el !== first || !room || room.value) return;
      const s = S.role.staff.find(x => LM.normEmail(x.email) === LM.normEmail(el.value));
      const k = LM.defaultRoomFor(s && s.especialidade);
      if (k) room.value = k;
    },
    patsel: el => {
      const p = S.patients.find(x => x.id === el.value), box = document.getElementById('patinfo');
      if (!p || !box) return;
      box.innerHTML = pagChip(p) + (p.nascimento ? ` <span class="fine">${age(p.nascimento)}</span>` : '');
      if (p.pagamento === 'pacote') LM.packageUsage(S.G, cfg, p).then(u => { if (document.getElementById('patinfo') === box) box.insertAdjacentHTML('beforeend', ` <span class="chip ${u.left <= 0 ? 'red' : u.left <= 2 ? 'amber' : 'gray'}">${Math.max(0, u.left)} de ${u.total} restantes</span>`); }).catch(() => {});
    },
    pag: el => {
      document.getElementById('pag-plano').classList.toggle('hidden', el.value !== 'plano');
      document.getElementById('pag-pacote').classList.toggle('hidden', el.value !== 'pacote');
    },
    pres: el => document.getElementById('evo-sess').classList.toggle('hidden', el.value === 'faltou'),
    pfil: () => paintPatients(),
    'conf-h': el => { S.confHours = Number(el.value); viewConfirmacoes(); },
    'anam-area': el => { const q = document.getElementById('areaq'); if (q) q.textContent = el.value ? window.LMDocs.AREAS[el.value][1] : ''; },
    perfil: () => syncPerfil()
  };
  const INPUTS = {
    pfilter: el => {
      const q = el.value.trim().toLowerCase(), sel = document.getElementById('patsel');
      let vis = [];
      Array.from(sel.options).forEach(o => { if (!o.value) return; o.hidden = !!q && !o.text.toLowerCase().includes(q); if (!o.hidden) vis.push(o); });
      if (q && vis.length === 1) { sel.value = vis[0].value; CHANGES.patsel(sel); }
    },
    psearch: () => paintPatients(),
    evsearch: el => {
      const regs = S.evo.list.filter(e => e.tipo === 'registro').sort((a, b) => (b.data_atendimento + b.inicio).localeCompare(a.data_atendimento + a.inicio));
      document.getElementById('evlist').innerHTML = evoTable(regs, S.evo.list.filter(e => e.tipo === 'complemento'), el.value);
    }
  };
  const SUBMITS = { appt: submitAppt, pac: submitPac, staff: submitStaff, evo: submitEvo, clinic: submitClinic, export: submitExport, anam: submitAnam };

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

  renderLogin();
})();
