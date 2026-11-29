/* Espaço LivreMente - telas */
(function () {
  'use strict';
  const cfg = window.LM_CONFIG, LM = window.LM;
  const root = document.getElementById('root');

  const STAFF_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
  const THER_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar.readonly';

  const S = { user: null, role: null, G: null, view: '', date: LM.today(), patients: null, items: [], expired: false };
  let token = null, tokenExp = 0, scopes = '', hint = '';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const fmtDate = d => { const [y, m, dd] = d.split('-'); return `${WD[new Date(Date.UTC(+y, +m - 1, +dd)).getUTCDay()]}, ${dd}/${m}/${y}`; };
  const hhmm = iso => LM.localParts(LM.msOf(iso)).time;
  const hhmmMs = ms => LM.localParts(ms).time;
  const isClinic = () => !!S.user && LM.normEmail(S.user.email) === LM.normEmail(cfg.CLINIC_ACCOUNT);

  /* ---------- aviso rápido ---------- */
  let toastTimer;
  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' err' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), bad ? 7000 : 3500);
  }
  function fail(e) {
    console.error(e);
    if (e && e.session) { S.expired = true; paintExpired(); return; }
    toast((e && e.message) || 'Algo deu errado.', true);
  }
  function paintExpired() {
    let b = document.getElementById('expired');
    if (!b) { b = document.createElement('div'); b.id = 'expired'; b.className = 'note warn'; b.style.cssText = 'position:fixed;top:70px;left:12px;right:12px;z-index:40;margin:0'; document.body.appendChild(b); }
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
      route();
    } catch (e) { renderLogin(e.message); }
  }

  function logout() {
    try { if (token && window.google) google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* segue */ }
    token = null; tokenExp = 0; S.user = null; S.role = null; S.G = null; S.patients = null; S.expired = false;
    const b = document.getElementById('expired'); if (b) b.remove();
    renderLogin();
  }

  /* ---------- estrutura da página ---------- */
  function busy(msg) { root.innerHTML = `<div class="center"><div class="card"><span class="spin"></span>${esc(msg || 'Carregando...')}</div></div>`; }

  function renderLogin(msg) {
    root.innerHTML = `<div class="center"><div class="card login">
      <img src="livremente-logo.png" alt="">
      <h1>Espaço LivreMente</h1>
      <p>Agenda e cadastros da clínica</p>
      ${msg ? `<div class="note bad">${esc(msg)}</div>` : ''}
      <div class="stack">
        <button class="btn primary" data-act="login-staff">Entrar: equipe da clínica</button>
        <button class="btn" data-act="login-ther">Entrar: sou terapeuta</button>
      </div>
      <p class="fine" style="margin-top:16px">Entre com a conta Google que o administrador autorizou.</p>
    </div></div>`;
  }

  function navItems() {
    if (!S.role) return [];
    if (S.role.mode === 'staff') return [['agenda', 'Agenda'], ['pacientes', 'Pacientes'], ['equipe', 'Equipe']];
    if (S.role.mode === 'terapeuta') return [['minha', 'Minha agenda'], ['salas', 'Salas livres']];
    return [];
  }
  function roleChip() {
    if (S.role.mode === 'staff') return LM.PROFILE_LABEL[S.role.perfil];
    if (S.role.mode === 'terapeuta') return 'Terapeuta';
    return '';
  }
  function shell(inner) {
    const nav = navItems().map(([k, l]) => `<button class="${S.view === k ? 'on' : ''}" data-act="nav" data-v="${k}">${l}</button>`).join('');
    root.innerHTML = `<div class="top"><img src="livremente-logo.png" alt=""><strong>Espaço LivreMente</strong><span class="sp"></span>
      <div class="who"><b>${esc(S.user.name)}</b>${esc(S.user.email)}</div>
      <span class="chip">${esc(roleChip())}</span>
      <button class="btn small" data-act="logout">Sair</button></div>
      <div class="nav">${nav}</div><main id="main">${inner}</main>`;
  }
  const main = html => { document.getElementById('main').innerHTML = html; };

  function route() {
    const m = S.role.mode;
    if (m === 'setup') {
      S.view = 'setup';
      if (!isClinic()) { shell(`<div class="card"><h2>Sistema ainda não configurado</h2><p>A configuração inicial precisa ser feita com a conta da clínica (${esc(cfg.CLINIC_ACCOUNT)}). Avise o administrador.</p></div>`); return; }
      return go('setup');
    }
    if (m === 'none') {
      S.view = '';
      shell(`<div class="card"><h2>Acesso não liberado</h2><p>O e-mail <b>${esc(S.user.email)}</b> não está na lista da clínica, ou o acesso foi desativado.</p><p class="fine">Se você é terapeuta, volte e use o botão "Entrar: sou terapeuta". Se continuar, peça ao administrador para conferir o seu e-mail.</p></div>`);
      return;
    }
    go(m === 'staff' ? 'agenda' : 'minha');
  }
  function go(view) {
    S.view = view;
    shell('<div class="card"><span class="spin"></span>Carregando...</div>');
    const run = { agenda: viewAgenda, pacientes: viewPacientes, equipe: viewEquipe, minha: viewMinha, salas: viewSalas, setup: viewSetup }[view];
    Promise.resolve(run()).catch(fail);
  }

  /* ---------- janelas ---------- */
  function modal(html) {
    closeModal();
    const o = document.createElement('div'); o.className = 'overlay'; o.id = 'ov';
    o.innerHTML = `<div class="modal">${html}</div>`;
    o.addEventListener('mousedown', e => { if (e.target === o) closeModal(); });
    document.body.appendChild(o);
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
    main(`<h2>Configuração inicial</h2><div class="card">
      <p>Esta etapa roda <b>uma vez só</b>, com a conta da clínica. Ela cria:</p>
      <ul><li>a planilha com os cadastros (pacientes e equipe);</li><li>uma agenda do Google para cada sala;</li><li>o diretório que leva cada terapeuta até a própria agenda.</li></ul>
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
    main(`<h2>Quase pronto</h2><div class="card">
      <div class="note ok">As agendas e a planilha foram criadas.</div>
      <p>Falta um passo: o sistema precisa saber os endereços delas. Copie o bloco abaixo e use ele para <b>substituir todo o conteúdo</b> do arquivo <code>config.js</code> no GitHub.</p>
      <pre class="cfg" id="cfgtext">${esc(text)}</pre>
      <div class="actions" style="justify-content:flex-start"><button class="btn primary" data-act="copy-cfg">Copiar o bloco</button>${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Abrir a planilha</a>` : ''}</div>
      <p class="fine">Depois de salvar no GitHub, espere cerca de um minuto, recarregue esta página e entre de novo. Não rode a configuração outra vez: ela criaria agendas duplicadas.</p></div>`);
  }

  /* ---------- agenda (equipe) ---------- */
  async function ensurePatients(force) {
    if (force || !S.patients) S.patients = await LM.listPatients(S.G, cfg);
    return S.patients;
  }
  async function viewAgenda() {
    main(`<h2>Agenda</h2>
      <div class="bar">
        <button class="btn small" data-act="day" data-n="-1">‹</button>
        <input type="date" id="dayin" value="${S.date}" data-change="day" aria-label="Dia">
        <button class="btn small" data-act="day" data-n="1">›</button>
        <button class="btn small" data-act="today">Hoje</button>
        <span class="sp"></span>
        <button class="btn primary" data-act="new-appt">+ Agendar</button>
      </div>
      <div class="fine" style="margin:-6px 0 12px">${fmtDate(S.date)}</div>
      <div id="agbody"><span class="spin"></span>Carregando...</div>`);
    const items = await LM.listDay(S.G, cfg, S.date);
    if (S.view !== 'agenda') return;
    S.items = items;
    document.getElementById('agbody').innerHTML = '<div class="rooms">' + LM.ROOMS.map(r => {
      const mine = items.map((a, i) => [a, i]).filter(([a]) => a.roomKey === r.key);
      return `<div class="card room"><h3>${esc(r.label)} <span class="chip ${mine.length ? '' : 'green'}">${mine.length ? mine.length + ' hoje' : 'livre'}</span></h3>` +
        (mine.length ? mine.map(([a, i]) => a.manual
          ? `<div class="appt manual"><div class="t">${hhmm(a.start)} às ${hhmm(a.end)}</div><div class="n">${esc(a.title)}</div><div class="m">Criado direto no Google Agenda</div></div>`
          : `<div class="appt"><div class="t">${hhmm(a.start)} às ${hhmm(a.end)}</div><div class="n">${esc(a.patientName)}</div><div class="m">${esc(a.therapistName)}</div><div class="x"><button class="btn small danger" data-act="cancel" data-i="${i}">Cancelar</button></div></div>`
        ).join('') : '<div class="empty">Nenhum atendimento.</div>') + '</div>';
    }).join('') + '</div>';
  }

  async function newAppt() {
    await ensurePatients(true);
    const ther = S.role.staff.filter(s => s.atende && s.ativo && s.calId);
    const pats = S.patients.filter(p => p.ativo !== 'não').sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
    if (!ther.length) return modal('<h2>Agendar</h2><div class="note warn">Ainda não há terapeuta com agenda. Peça para a conta da clínica cadastrar em Equipe.</div><div class="actions"><button class="btn" data-act="close">Fechar</button></div>');
    if (!pats.length) return modal('<h2>Agendar</h2><div class="note warn">Cadastre o paciente primeiro, na aba Pacientes.</div><div class="actions"><button class="btn" data-act="close">Fechar</button></div>');
    const first = ther[0];
    modal(`<h2>Agendar atendimento</h2>
      <form data-submit="appt">
        <div class="field"><label>Paciente</label>
          <input type="search" placeholder="Buscar pelo nome" data-input="pfilter" style="margin-bottom:6px">
          <select name="patient" id="patsel" required>${pats.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></div>
        <div class="grid2">
          <div class="field"><label>Terapeuta</label><select name="ther" id="thersel" data-change="ther" required>${ther.map(s => `<option value="${esc(s.email)}">${esc(s.nome)}${s.especialidade ? ' · ' + esc(s.especialidade) : ''}</option>`).join('')}</select></div>
          <div class="field"><label>Sala</label><select name="room" id="roomsel" required>${LM.ROOMS.map(r => `<option value="${r.key}" ${r.key === LM.defaultRoomFor(first.especialidade) ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></div>
        </div>
        <div class="grid2">
          <div class="field"><label>Dia</label><input type="date" name="date" value="${S.date}" required></div>
          <div class="field"><label>Hora</label><input type="time" name="time" value="08:00" step="300" required></div>
        </div>
        <div class="grid2">
          <div class="field"><label>Duração (minutos)</label><input type="number" name="dur" value="40" min="10" max="240" step="5" required></div>
          <div class="field"><label>Repetir toda semana, por quantas semanas</label><input type="number" name="weeks" value="1" min="1" max="12" required></div>
        </div>
        <div id="conf"></div>
        <div class="actions"><button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Marcar</button></div>
      </form>`);
  }

  async function submitAppt(f) {
    const d = Object.fromEntries(new FormData(f));
    const pat = S.patients.find(p => p.id === d.patient);
    const th = S.role.staff.find(s => LM.normEmail(s.email) === LM.normEmail(d.ther));
    const open = cfg.OPEN || '08:00', close = cfg.CLOSE || '18:00';
    const endMs = LM.msOf(LM.toISO(d.date, d.time)) + Number(d.dur) * 60000;
    if (d.time < open || hhmmMs(endMs) > close || LM.localParts(endMs).date !== d.date) {
      if (!confirm(`Esse horário fica fora do funcionamento da clínica (${open} às ${close}). Marcar mesmo assim?`)) return;
    }
    const box = document.getElementById('conf'); box.innerHTML = '';
    const r = await LM.bookSeries(S.G, cfg, {
      patient: { id: pat.id, nome: pat.nome }, therapist: { email: th.email, nome: th.nome, calId: th.calId },
      roomKey: d.room, date: d.date, time: d.time, duration: d.dur, weeks: d.weeks, createdBy: S.user.email
    });
    if (!r.ok) {
      box.innerHTML = '<div class="note bad"><b>Não marquei nada.</b> Estes horários já estão ocupados:<ul style="margin:6px 0 0">' +
        r.conflicts.map(c => `<li>${fmtDate(c.date)} às ${c.time}: ${esc(c.why)}</li>`).join('') + '</ul></div>';
      return;
    }
    closeModal(); S.date = d.date;
    toast(r.count > 1 ? `${r.count} sessões marcadas.` : 'Sessão marcada.');
    go('agenda');
  }

  function askCancel(i) {
    const a = S.items[i]; if (!a || a.manual) return;
    modal(`<h2>Cancelar atendimento</h2><p><b>${esc(a.patientName)}</b><br>${fmtDate(LM.localParts(LM.msOf(a.start)).date)}, ${hhmm(a.start)} às ${hhmm(a.end)}<br>${esc(a.therapistName)}</p>
      <div class="actions" style="justify-content:flex-start"><button class="btn danger" data-act="do-cancel" data-i="${i}" data-all="0">Cancelar só este</button>
      ${a.seriesId ? `<button class="btn danger" data-act="do-cancel" data-i="${i}" data-all="1">Este e os próximos da série</button>` : ''}
      <button class="btn" data-act="close">Voltar</button></div>`);
  }

  /* ---------- pacientes ---------- */
  async function viewPacientes() {
    await ensurePatients(true);
    if (S.view !== 'pacientes') return;
    main(`<h2>Pacientes</h2><div class="bar"><input type="search" id="psearch" placeholder="Buscar pelo nome" data-input="psearch"><span class="sp"></span><button class="btn primary" data-act="new-pac">+ Novo paciente</button></div>
      <div class="note info">Aqui vai só o cadastro (contato, responsável, convênio). Não escreva diagnóstico nem informação clínica neste campo de observações.</div>
      <div class="card list" id="plist"></div>`);
    paintPatients('');
  }
  function paintPatients(q) {
    q = q.trim().toLowerCase();
    const list = S.patients.map((p, i) => [p, i]).filter(([p]) => !q || p.nome.toLowerCase().includes(q)).sort((a, b) => a[0].nome.localeCompare(b[0].nome, 'pt'));
    document.getElementById('plist').innerHTML = list.length ? list.map(([p, i]) =>
      `<div class="row" data-act="edit-pac" data-i="${i}"><div class="g"><b>${esc(p.nome)}</b><span>${esc([p.responsavel && 'Resp.: ' + p.responsavel, p.telefone, p.convenio].filter(Boolean).join(' · ') || 'Sem contato cadastrado')}</span></div>${p.ativo === 'não' ? '<span class="chip red">inativo</span>' : ''}</div>`
    ).join('') : '<div class="row empty">Nenhum paciente.</div>';
  }
  function patForm(p) {
    p = p || {};
    modal(`<h2>${p.id ? 'Editar paciente' : 'Novo paciente'}</h2>
      <form data-submit="pac">
        <input type="hidden" name="id" value="${esc(p.id || '')}"><input type="hidden" name="_row" value="${esc(p._row || '')}"><input type="hidden" name="_version" value="${esc(p.atualizado_em || '')}">
        <div class="field"><label>Nome completo</label><input name="nome" value="${esc(p.nome || '')}" required minlength="2"></div>
        <div class="grid2">
          <div class="field"><label>Nascimento</label><input type="date" name="nascimento" value="${esc(p.nascimento || '')}"></div>
          <div class="field"><label>Telefone</label><input type="tel" name="telefone" value="${esc(p.telefone || '')}"></div>
        </div>
        <div class="field"><label>Responsável</label><input name="responsavel" value="${esc(p.responsavel || '')}"></div>
        <div class="field"><label>Convênio (deixe vazio se for particular)</label><input name="convenio" value="${esc(p.convenio || '')}"></div>
        <div class="field"><label>Observações de cadastro (sem informação clínica)</label><textarea name="observacoes">${esc(p.observacoes || '')}</textarea></div>
        ${p.id ? `<div class="field"><label><input type="checkbox" name="ativo" value="1" ${p.ativo === 'não' ? '' : 'checked'} style="width:auto;min-height:0"> Paciente ativo</label></div>` : ''}
        <div class="actions"><button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button></div>
      </form>`);
  }
  async function submitPac(f) {
    const d = Object.fromEntries(new FormData(f));
    const input = { id: d.id || '', _row: Number(d._row) || 0, _version: d._version, nome: d.nome, nascimento: d.nascimento, telefone: d.telefone, responsavel: d.responsavel, convenio: d.convenio, observacoes: d.observacoes };
    if (d.id) input.ativo = d.ativo === '1';
    await LM.savePatient(S.G, cfg, input, S.user.email);
    closeModal(); toast('Paciente salvo.');
    await ensurePatients(true);
    if (S.view === 'pacientes') viewPacientes();
  }

  /* ---------- equipe ---------- */
  async function viewEquipe() {
    S.role.staff = await LM.listStaff(S.G, cfg);
    if (S.view !== 'equipe') return;
    const can = isClinic();
    main(`<h2>Equipe</h2>
      ${can ? '' : '<div class="note info">Só a conta da clínica cadastra e remove acessos. Você pode consultar a lista.</div>'}
      <div class="bar"><span class="sp"></span>${can ? '<button class="btn primary" data-act="new-staff">+ Adicionar pessoa</button>' : ''}</div>
      <div class="card list">${S.role.staff.map((s, i) => `<div class="row" ${can && LM.normEmail(s.email) !== LM.normEmail(cfg.CLINIC_ACCOUNT) ? `data-act="edit-staff" data-i="${i}"` : ''}>
        <div class="g"><b>${esc(s.nome)}</b><span>${esc(s.email)}${s.especialidade ? ' · ' + esc(s.especialidade) : ''}${s.atende && s.perfil !== 'terapeuta' ? ' · também atende' : ''}</span></div>
        <span class="chip ${s.ativo ? '' : 'red'}">${s.ativo ? esc(LM.PROFILE_LABEL[s.perfil] || s.perfil) : 'desativado'}</span></div>`).join('')}</div>`);
  }
  function staffForm(s) {
    s = s || {};
    modal(`<h2>${s.email ? 'Editar acesso' : 'Adicionar pessoa'}</h2>
      <form data-submit="staff">
        <div class="field"><label>E-mail Google da pessoa</label><input type="email" name="email" value="${esc(s.email || '')}" ${s.email ? 'readonly' : ''} required></div>
        <div class="field"><label>Nome</label><input name="nome" value="${esc(s.nome || '')}" required></div>
        <div class="grid2">
          <div class="field"><label>Perfil</label><select name="perfil" data-change="perfil">${LM.PROFILES.map(p => `<option value="${p}" ${s.perfil === p ? 'selected' : ''}>${LM.PROFILE_LABEL[p]}</option>`).join('')}</select></div>
          <div class="field"><label>Especialidade</label><input name="especialidade" value="${esc(s.especialidade || '')}" placeholder="Fonoaudiologia, TO..."></div>
        </div>
        <div class="field" id="atendewrap"><label><input type="checkbox" name="atende" value="1" ${s.atende ? 'checked' : ''} style="width:auto;min-height:0"> Também atende pacientes (ganha uma agenda própria)</label></div>
        <div class="note info" style="margin-bottom:8px">Terapeuta vê só a própria agenda e as salas livres. Administrador, gerente e recepção veem a agenda de todos e os cadastros.</div>
        <div id="staffres"></div>
        <div class="actions">${s.email && s.ativo ? '<button type="button" class="btn danger" data-act="off-staff" data-e="' + esc(s.email) + '">Desativar acesso</button>' : ''}<span style="flex:1"></span>
          <button type="button" class="btn" data-act="close">Voltar</button><button class="btn primary" type="submit">Salvar</button></div>
      </form>`);
    syncPerfil();
  }
  function syncPerfil() {
    const sel = document.querySelector('[name=perfil]'), w = document.getElementById('atendewrap');
    if (sel && w) w.classList.toggle('hidden', sel.value === 'terapeuta');
  }
  async function submitStaff(f) {
    const d = Object.fromEntries(new FormData(f));
    const box = document.getElementById('staffres');
    box.innerHTML = '<div class="note info"><span class="spin"></span>Criando agenda e liberando acessos. Pode levar alguns segundos.</div>';
    const r = await LM.saveStaff(S.G, cfg, { email: d.email, nome: d.nome, perfil: d.perfil, especialidade: d.especialidade, atende: d.atende === '1' }, S.user.email);
    if (r.failed.length) {
      box.innerHTML = `<div class="note warn"><b>Salvei, mas ${r.failed.length} liberação(ões) falharam.</b> Abra a pessoa e salve de novo para tentar outra vez.<br><span class="fine">${esc(r.failed[0].error)}</span></div>`;
    } else { closeModal(); toast('Acesso salvo.'); }
    if (S.view === 'equipe') viewEquipe();
  }

  /* ---------- terapeuta ---------- */
  async function viewMinha() {
    const t = LM.today();
    const evs = await LM.therapistAgenda(S.G, S.role.calId, t, 14);
    if (S.view !== 'minha') return;
    const byDay = {};
    evs.forEach(e => { const d = LM.localParts(LM.msOf(e.start)).date; (byDay[d] = byDay[d] || []).push(e); });
    const days = Object.keys(byDay).sort();
    main(`<h2>Minha agenda</h2><div class="fine" style="margin:-6px 0 12px">Próximos 14 dias</div>` +
      (days.length ? days.map(d => `<div class="day"><h3>${fmtDate(d)}</h3>` + byDay[d].map(e =>
        `<div class="appt"><div class="t">${hhmm(e.start)} às ${hhmm(e.end)}</div><div class="n">${esc(e.title)}</div><div class="m">${esc(e.room)}</div></div>`).join('') + '</div>').join('')
        : '<div class="card empty">Nenhum atendimento marcado nos próximos 14 dias.</div>'));
  }
  async function viewSalas() {
    main(`<h2>Salas livres</h2>
      <div class="bar"><button class="btn small" data-act="sday" data-n="-1">‹</button><input type="date" id="sdate" value="${S.date}" data-change="sday"><button class="btn small" data-act="sday" data-n="1">›</button><button class="btn small" data-act="stoday">Hoje</button></div>
      <div id="sbody"><span class="spin"></span>Carregando...</div>`);
    const av = await LM.roomAvailability(S.G, cfg, S.date, cfg.OPEN || '08:00', cfg.CLOSE || '18:00', 40);
    if (S.view !== 'salas') return;
    document.getElementById('sbody').innerHTML = '<div class="rooms">' + av.map(r =>
      `<div class="card room"><h3>${esc(r.label)}</h3>
        <div class="fine">Livre</div>${r.free.length ? r.free.map(w => `<span class="win">${hhmmMs(w.s)} às ${hhmmMs(w.e)}</span>`).join('') : '<div class="empty">Sem janela livre.</div>'}
        ${r.busy.length ? `<div class="fine" style="margin-top:8px">Ocupada</div>${r.busy.map(w => `<span class="win busy">${hhmmMs(w.s)} às ${hhmmMs(w.e)}</span>`).join('')}` : ''}</div>`).join('') + '</div>';
  }

  /* ---------- eventos ---------- */
  const shiftDate = n => { S.date = LM.addDays(S.date, n); };
  const ACTIONS = {
    'login-staff': () => login('staff'),
    'login-ther': () => login('ther'),
    logout: () => logout(),
    relogin: async () => { await requestToken(''); S.expired = false; const b = document.getElementById('expired'); if (b) b.remove(); toast('Pronto, pode continuar.'); },
    nav: el => go(el.dataset.v),
    close: () => closeModal(),
    day: el => { shiftDate(Number(el.dataset.n)); return viewAgenda(); },
    today: () => { S.date = LM.today(); return viewAgenda(); },
    sday: el => { shiftDate(Number(el.dataset.n)); return viewSalas(); },
    stoday: () => { S.date = LM.today(); return viewSalas(); },
    'new-appt': () => newAppt(),
    cancel: el => askCancel(Number(el.dataset.i)),
    'do-cancel': async el => {
      const a = S.items[Number(el.dataset.i)];
      el.disabled = true;
      const n = await LM.cancelAppointment(S.G, cfg, a, el.dataset.all === '1');
      closeModal(); toast(n > 1 ? n + ' sessões canceladas.' : 'Sessão cancelada.'); return viewAgenda();
    },
    'new-pac': () => patForm(null),
    'edit-pac': el => patForm(S.patients[Number(el.dataset.i)]),
    'new-staff': () => staffForm(null),
    'edit-staff': el => staffForm(S.role.staff[Number(el.dataset.i)]),
    'off-staff': async el => {
      if (!confirm('Desativar o acesso desta pessoa? Ela perde a planilha e as agendas na hora.')) return;
      el.disabled = true;
      const r = await LM.deactivateStaff(S.G, cfg, el.dataset.e, S.user.email);
      closeModal(); toast(r.failed.length ? 'Desativada, mas algum compartilhamento não saiu. Confira no Google.' : 'Acesso desativado.', r.failed.length > 0);
      return viewEquipe();
    },
    'run-setup': el => runSetup(el),
    'copy-cfg': async el => {
      const txt = document.getElementById('cfgtext').textContent;
      try { await navigator.clipboard.writeText(txt); toast('Copiado.'); }
      catch (e) { const r = document.createRange(); r.selectNodeContents(document.getElementById('cfgtext')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Selecionei o texto, use Copiar do seu aparelho.'); }
    }
  };
  const CHANGES = {
    day: el => { if (el.value) { S.date = el.value; viewAgenda().catch(fail); } },
    sday: el => { if (el.value) { S.date = el.value; viewSalas().catch(fail); } },
    ther: el => {
      const s = S.role.staff.find(x => LM.normEmail(x.email) === LM.normEmail(el.value));
      const room = LM.defaultRoomFor(s && s.especialidade);
      if (room) document.getElementById('roomsel').value = room;
    },
    perfil: () => syncPerfil()
  };
  const INPUTS = {
    pfilter: el => {
      const q = el.value.trim().toLowerCase(), sel = document.getElementById('patsel');
      Array.from(sel.options).forEach(o => { o.hidden = !!q && !o.text.toLowerCase().includes(q); });
      const first = Array.from(sel.options).find(o => !o.hidden);
      if (first && sel.selectedOptions[0] && sel.selectedOptions[0].hidden) sel.value = first.value;
    },
    psearch: el => paintPatients(el.value)
  };
  const SUBMITS = { appt: submitAppt, pac: submitPac, staff: submitStaff };

  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el || !ACTIONS[el.dataset.act]) return;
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
    try { await SUBMITS[f.dataset.submit](f); } catch (err) { fail(err); }
    finally { if (btn) btn.disabled = false; }
  });

  renderLogin();
})();
