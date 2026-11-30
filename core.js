/* Espaço LivreMente - núcleo (lógica sem tela).
   Fala com Google Agenda, Planilhas e Drive. Pode ser testado em Node com um fetch falso. */
(function (root) {
  'use strict';

  const TZ = 'America/Sao_Paulo';
  const OFFSET = '-03:00';              // Brasil sem horário de verão desde 2019
  const OFFSET_MS = -3 * 3600 * 1000;
  const DAY = 86400000;

  const ROOMS = [
    { key: 'psicologia', label: 'Sala Psicologia' },
    { key: 'to', label: 'Sala TO' },
    { key: 'fono', label: 'Sala Fono' },
    { key: 'psicopedagogia', label: 'Sala Psicopedagogia' }
  ];
  const PROFILES = ['admin', 'gerente', 'recepcao', 'terapeuta'];
  const PROFILE_LABEL = { admin: 'Administrador', gerente: 'Gerente', recepcao: 'Recepção', terapeuta: 'Terapeuta' };

  const PAC_HEADERS = ['id', 'nome', 'nascimento', 'responsavel', 'telefone', 'convenio', 'observacoes', 'ativo', 'criado_em', 'atualizado_em', 'criado_por',
    'pagamento', 'carteirinha', 'validade_carteirinha', 'pacote_sessoes', 'pacote_inicio', 'email1', 'email2', 'aceita_email'];
  const EQP_HEADERS = ['email', 'nome', 'perfil', 'especialidade', 'atende', 'calendario_id', 'ativo', 'evolucao_id', 'registro'];
  const EVO_HEADERS = ['id', 'tipo', 'referente_a', 'appt_id', 'data_atendimento', 'inicio', 'fim', 'sala', 'paciente_id', 'paciente_nome', 'nascimento',
    'presenca', 'intervencao', 'como_chegou', 'como_saiu', 'evolucao', 'autor_email', 'autor_nome', 'criado_em'];
  const PAGAMENTO = { particular: 'Particular', plano: 'Plano de saúde', pacote: 'Pacote' };
  const ESTADOS = ['Bem', 'Tranquila', 'Agitada', 'Chorosa', 'Sonolenta', 'Resistente', 'Outro'];
  const col = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const PAC_COL = col(PAC_HEADERS.length), EQP_COL = col(EQP_HEADERS.length), EVO_COL = col(EVO_HEADERS.length);
  const byName = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt', { sensitivity: 'base' });

  /* ---------- utilidades ---------- */
  const pad = n => String(n).padStart(2, '0');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const enc = encodeURIComponent;

  function uuid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    const b = root.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => pad(x.toString(16)).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  const eventIdFor = apptId => 'lm' + apptId.replace(/-/g, '');   // só 0-9a-f, aceito pelo Google

  async function sha256Hex(text) {
    const buf = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), x => x.toString(16).padStart(2, '0')).join('');
  }

  function normEmail(e) {
    e = String(e || '').trim().toLowerCase();
    const m = e.match(/^([^@]+)@(gmail\.com|googlemail\.com)$/);
    if (m) return m[1].split('+')[0].replace(/\./g, '') + '@gmail.com';
    return e;
  }

  function toISO(date, time) { return `${date}T${time}:00${OFFSET}`; }
  function msOf(iso) { return new Date(iso).getTime(); }
  function localParts(ms) {
    const d = new Date(ms + OFFSET_MS);
    return {
      date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
      dow: d.getUTCDay()
    };
  }
  const localISO = ms => { const p = localParts(ms); return toISO(p.date, p.time); };
  const today = () => localParts(Date.now()).date;
  function addDays(date, n) { return localParts(msOf(toISO(date, '12:00')) + n * DAY).date; }
  function dayRange(date) {
    const s = msOf(toISO(date, '00:00'));
    return { min: localISO(s), max: localISO(s + DAY) };
  }
  const overlaps = (aS, aE, bS, bE) => aS < bE && aE > bS;

  function patientLabel(nome) {
    const skip = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
    const parts = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    if (parts.length === 1) return parts[0];
    let last = parts.length - 1;
    while (last > 0 && skip.has(parts[last].toLowerCase())) last--;
    if (last === 0) return parts[0];
    return `${parts[0]} ${parts[last][0].toUpperCase()}.`;
  }

  function defaultRoomFor(especialidade) {
    const s = String(especialidade || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (/psicoped/.test(s)) return 'psicopedagogia';
    if (/fono/.test(s)) return 'fono';
    if (/ocupac|\bto\b/.test(s)) return 'to';
    if (/psicolog/.test(s)) return 'psicologia';
    return '';
  }

  function toObj(headers, row, rowNumber) {
    const o = {};
    headers.forEach((h, i) => { o[h] = row[i] === undefined ? '' : row[i]; });
    if (rowNumber) o._row = rowNumber;
    return o;
  }
  const toRow = (headers, obj) => headers.map(h => (obj[h] === undefined || obj[h] === null) ? '' : String(obj[h]));
  const yes = v => String(v).toLowerCase() === 'sim';

  /* ---------- cliente do Google ---------- */
  function makeGoogle(getToken, fetchImpl) {
    const f = fetchImpl || ((...a) => root.fetch(...a));
    const CAL = 'https://www.googleapis.com/calendar/v3';
    const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
    const DRIVE = 'https://www.googleapis.com/drive/v3';

    async function req(method, url, body) {
      let force = false;
      for (let attempt = 0; ; attempt++) {
        const token = await getToken(force); force = false;
        const res = await f(url, {
          method,
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body)
        });
        if (res.status === 204) return null;
        let data = null;
        try { data = await res.json(); } catch (e) { /* sem corpo */ }
        if (res.ok) return data;
        const reason = data && data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason;
        if (res.status === 401 && attempt < 2) { force = true; continue; }
        const throttled = res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimit/i.test(reason || ''));
        if (throttled && attempt < 3) { await sleep(600 * (attempt + 1)); continue; }
        const err = new Error((data && data.error && data.error.message) || ('Erro ' + res.status));
        err.status = res.status; err.reason = reason;
        throw err;
      }
    }

    return {
      userinfo: () => req('GET', 'https://www.googleapis.com/oauth2/v3/userinfo'),

      createCalendar: summary => req('POST', `${CAL}/calendars`, { summary, timeZone: TZ }),
      shareCalendar: async (calId, email, role) => {
        try { await req('POST', `${CAL}/calendars/${enc(calId)}/acl?sendNotifications=false`, { role, scope: { type: 'user', value: email } }); }
        catch (e) { if (e.status !== 409) throw e; await req('PATCH', `${CAL}/calendars/${enc(calId)}/acl/${enc('user:' + email)}?sendNotifications=false`, { role }); }
      },
      unshareCalendar: async (calId, email) => {
        try { await req('DELETE', `${CAL}/calendars/${enc(calId)}/acl/${enc('user:' + email)}`); }
        catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
      },
      listEvents: async (calId, timeMin, timeMax, opts) => {
        opts = opts || {};
        const out = []; let pageToken = '';
        do {
          const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '250', showDeleted: 'false' });
          if (timeMin) q.set('timeMin', timeMin);
          if (timeMax) q.set('timeMax', timeMax);
          if (opts.privateExtendedProperty) q.set('privateExtendedProperty', opts.privateExtendedProperty);
          if (pageToken) q.set('pageToken', pageToken);
          const d = await req('GET', `${CAL}/calendars/${enc(calId)}/events?${q}`);
          out.push(...(d.items || []));
          pageToken = d.nextPageToken || '';
        } while (pageToken);
        return out;
      },
      searchEvents: async (calId, text) => {
        const q = new URLSearchParams({ q: text, maxResults: '50' });
        const d = await req('GET', `${CAL}/calendars/${enc(calId)}/events?${q}`);
        return d.items || [];
      },
      patchEvent: (calId, evId, ev) => req('PATCH', `${CAL}/calendars/${enc(calId)}/events/${enc(evId)}?sendUpdates=none`, ev),
      insertEvent: (calId, ev) => req('POST', `${CAL}/calendars/${enc(calId)}/events?sendUpdates=none`, ev),
      deleteEvent: async (calId, evId) => {
        try { await req('DELETE', `${CAL}/calendars/${enc(calId)}/events/${enc(evId)}?sendUpdates=none`); }
        catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
      },
      freebusy: async (calIds, timeMin, timeMax) => {
        const d = await req('POST', `${CAL}/freeBusy`, { timeMin, timeMax, timeZone: TZ, items: calIds.map(id => ({ id })) });
        const out = {};
        calIds.forEach(id => {
          const c = (d.calendars || {})[id] || {};
          if (c.errors && c.errors.length) {
            const err = new Error('Sem acesso a uma das agendas (' + c.errors[0].reason + ').');
            err.status = 403; throw err;
          }
          out[id] = (c.busy || []).map(b => ({ s: msOf(b.start), e: msOf(b.end) }));
        });
        return out;
      },

      createSpreadsheet: (title, tabs) => req('POST', SHEETS, {
        properties: { title, locale: 'pt_BR', timeZone: TZ },
        sheets: tabs.map(t => ({ properties: { title: t } }))
      }),
      getValues: async (id, range) => {
        const d = await req('GET', `${SHEETS}/${id}/values/${enc(range)}?valueRenderOption=FORMATTED_VALUE`);
        return d.values || [];
      },
      appendValues: (id, range, values) =>
        req('POST', `${SHEETS}/${id}/values/${enc(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values }),
      updateValues: (id, range, values) =>
        req('PUT', `${SHEETS}/${id}/values/${enc(range)}?valueInputOption=RAW`, { values }),

      shareFile: async (fileId, email, role) => {
        try { await req('POST', `${DRIVE}/files/${fileId}/permissions?sendNotificationEmail=false`, { type: 'user', role, emailAddress: email }); }
        catch (e) { if (e.status !== 409) throw e; }
      },
      unshareFile: async (fileId, email) => {
        const d = await req('GET', `${DRIVE}/files/${fileId}/permissions?fields=${enc('permissions(id,emailAddress,role)')}`);
        const hit = (d.permissions || []).filter(p => p.emailAddress && normEmail(p.emailAddress) === normEmail(email) && p.role !== 'owner');
        for (const p of hit) await req('DELETE', `${DRIVE}/files/${fileId}/permissions/${p.id}`);
      }
    };
  }

  /* ---------- perfil e acesso ---------- */
  async function listStaff(G, cfg) {
    const rows = await G.getValues(cfg.SHEET_ID, `Equipe!A2:${EQP_COL}`);
    return rows.map((r, i) => {
      const o = toObj(EQP_HEADERS, r, i + 2);
      return { email: o.email, nome: o.nome, perfil: o.perfil, especialidade: o.especialidade, atende: yes(o.atende), calId: o.calendario_id,
        evoId: o.evolucao_id, registro: o.registro || '', ativo: yes(o.ativo) || o.ativo === '', _row: o._row };
    }).filter(s => s.email);
  }

  function parseDir(desc) {
    desc = String(desc || '').trim();
    try { const o = JSON.parse(desc); return { calId: o.cal || '', evoId: o.evo || '', nome: o.nome || '', especialidade: o.esp || '', registro: o.reg || '' }; }
    catch (e) { return { calId: desc, evoId: '', nome: '', especialidade: '', registro: '' }; }
  }

  /* Descobre quem entrou. Quem não consegue abrir a planilha só pode ser terapeuta. */
  async function detectRole(G, cfg, email) {
    if (!cfg.SHEET_ID) return { mode: 'setup' };
    const me = normEmail(email);
    try {
      const staff = await listStaff(G, cfg);
      const row = staff.find(s => normEmail(s.email) === me && s.ativo);
      if (row && row.perfil !== 'terapeuta') return { mode: 'staff', perfil: row.perfil, person: row, staff };
      if (row) return { mode: 'terapeuta', person: row, calId: row.calId, evoId: row.evoId, staff };
      return { mode: 'none' };
    } catch (e) {
      if (e.status !== 403 && e.status !== 404) throw e;
    }
    const hash = await sha256Hex(me);
    let found;
    try { found = await G.searchEvents(cfg.DIRECTORY, hash); }
    catch (e) { if (e.status === 403 || e.status === 404) return { mode: 'none' }; throw e; }
    const ev = found.find(x => x.summary === hash && x.description);
    if (!ev) return { mode: 'none' };
    const d = parseDir(ev.description);
    return { mode: 'terapeuta', person: { email, nome: d.nome, especialidade: d.especialidade, registro: d.registro, calId: d.calId, evoId: d.evoId }, calId: d.calId, evoId: d.evoId };
  }

  const isOwner = (cfg, email) => !!cfg.CLINIC_ACCOUNT && normEmail(email) === normEmail(cfg.CLINIC_ACCOUNT);
  function canManage(cfg, staff, who) {
    if (isOwner(cfg, who)) return true;
    const me = staff.find(s => normEmail(s.email) === normEmail(who) && s.ativo);
    return !!me && me.perfil === 'admin';
  }

  /* O que cada perfil recebe no Google. Admin vira dono das agendas para poder liberar acessos. */
  function grantsFor(person, staff, cfg) {
    const g = [];
    const roomG = role => ROOMS.forEach(r => g.push({ kind: 'cal', id: cfg.ROOMS[r.key], role, label: r.label }));
    const atendem = staff.filter(s => s.ativo && s.atende && normEmail(s.email) !== normEmail(person.email));
    if (person.perfil === 'terapeuta') {
      roomG('freeBusyReader');
      g.push({ kind: 'cal', id: cfg.DIRECTORY, role: 'reader', label: 'diretório' });
      if (person.calId) g.push({ kind: 'cal', id: person.calId, role: 'reader', label: 'agenda própria' });
      if (person.evoId) g.push({ kind: 'sheet', id: person.evoId, role: 'writer', label: 'evoluções próprias' });
      return g;
    }
    const admin = person.perfil === 'admin';
    g.push({ kind: 'sheet', id: cfg.SHEET_ID, role: 'writer', label: 'planilha de cadastros' });
    roomG(admin ? 'owner' : 'writer');
    g.push({ kind: 'cal', id: cfg.DIRECTORY, role: admin ? 'owner' : 'reader', label: 'diretório' });
    if (person.atende && person.calId) g.push({ kind: 'cal', id: person.calId, role: admin ? 'owner' : 'writer', label: 'agenda própria' });
    if (person.atende && person.evoId) g.push({ kind: 'sheet', id: person.evoId, role: 'writer', label: 'evoluções próprias' });
    atendem.forEach(s => {
      if (s.calId) g.push({ kind: 'cal', id: s.calId, role: admin ? 'owner' : 'writer', label: 'agenda de ' + s.nome });
      if (admin && s.evoId) g.push({ kind: 'sheet', id: s.evoId, role: 'writer', label: 'evoluções de ' + s.nome });
    });
    return g;
  }

  async function applyGrants(G, cfg, email, grants) {
    const failed = [];
    if (isOwner(cfg, email)) return failed;      // a conta da clínica é dona, nunca mexe na regra dela
    for (const g of grants) {
      try {
        if (g.kind === 'sheet') await G.shareFile(g.id, email, g.role);
        else await G.shareCalendar(g.id, email, g.role);
      } catch (e) { failed.push({ email, grant: g, error: e.message }); }
    }
    return failed;
  }

  /* Tira só o que a pessoa tinha e deixou de ter. */
  async function revokeDiff(G, cfg, email, oldG, newG) {
    if (isOwner(cfg, email)) return [];
    const keep = new Set(newG.map(g => g.kind + ':' + g.id));
    const failed = [];
    for (const g of oldG) {
      if (keep.has(g.kind + ':' + g.id)) continue;
      try {
        if (g.kind === 'sheet') await G.unshareFile(g.id, email);
        else await G.unshareCalendar(g.id, email);
      } catch (e) { failed.push({ email, grant: Object.assign({}, g, { revoke: true }), error: e.message }); }
    }
    return failed;
  }

  async function createEvoSheet(G, nome) {
    const sh = await G.createSpreadsheet('LivreMente · Evoluções · ' + nome, ['Evolucoes']);
    await G.updateValues(sh.spreadsheetId, `Evolucoes!A1:${EVO_COL}1`, [EVO_HEADERS]);
    return sh.spreadsheetId;
  }

  /* Diretório: é por ele que o terapeuta (sem acesso à planilha) acha a agenda e as evoluções dele. */
  async function ensureDirectory(G, cfg, person) {
    const hash = await sha256Hex(normEmail(person.email));
    const desc = JSON.stringify({ cal: person.calId, evo: person.evoId || '', nome: person.nome || '', esp: person.especialidade || '', reg: person.registro || '' });
    const found = (await G.searchEvents(cfg.DIRECTORY, hash)).filter(x => x.summary === hash);
    if (found.length && found[0].description === desc) return;
    for (const f of found) await G.deleteEvent(cfg.DIRECTORY, f.id);
    await G.insertEvent(cfg.DIRECTORY, {
      summary: hash, description: desc, start: { date: '2000-01-01' }, end: { date: '2000-01-02' },
      extendedProperties: { private: { lm: 'dir' } }
    });
  }

  async function ensureHeaders(G, cfg, tab, headers) {
    const key = '_hdr_' + tab;
    if (cfg[key]) return;
    const cur = (await G.getValues(cfg.SHEET_ID, `${tab}!A1:${col(headers.length)}1`))[0] || [];
    if (cur.length < headers.length) await G.updateValues(cfg.SHEET_ID, `${tab}!A1:${col(headers.length)}1`, [headers]);
    cfg[key] = true;
  }

  const staffRow = p => toRow(EQP_HEADERS, { email: p.email, nome: p.nome, perfil: p.perfil, especialidade: p.especialidade,
    atende: p.atende ? 'sim' : 'não', calendario_id: p.calId || '', ativo: p.ativo === false ? 'não' : 'sim', evolucao_id: p.evoId || '', registro: p.registro || '' });

  /* Cria o que falta para quem atende: agenda própria, planilha de evoluções e entrada no diretório. */
  async function provision(G, cfg, person, who) {
    const made = [];
    if (person.atende && !person.calId) { person.calId = (await G.createCalendar('Agenda · ' + person.nome)).id; made.push({ kind: 'cal', id: person.calId }); }
    if (person.atende && !person.evoId) { person.evoId = await createEvoSheet(G, person.nome); made.push({ kind: 'sheet', id: person.evoId }); }
    const failed = [];
    if (!isOwner(cfg, who)) {        // quem criou foi um admin: a conta da clínica precisa ser dona também
      for (const m of made) {
        try {
          if (m.kind === 'cal') await G.shareCalendar(m.id, cfg.CLINIC_ACCOUNT, 'owner');
          else await G.shareFile(m.id, cfg.CLINIC_ACCOUNT, 'writer');
        } catch (e) { failed.push({ email: cfg.CLINIC_ACCOUNT, grant: { kind: m.kind, id: m.id, label: 'conta da clínica' }, error: e.message }); }
      }
    }
    if (person.atende) await ensureDirectory(G, cfg, person);
    return { made, failed };
  }

  /* Cadastra ou atualiza uma pessoa da equipe. Conta da clínica e administradores podem. */
  async function saveStaff(G, cfg, input, who) {
    await ensureHeaders(G, cfg, 'Equipe', EQP_HEADERS);
    const staff = await listStaff(G, cfg);
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem cadastrar ou alterar acessos.');
    const email = String(input.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
    if (!PROFILES.includes(input.perfil)) throw new Error('Escolha o perfil.');
    if (!String(input.nome || '').trim()) throw new Error('Informe o nome.');
    if (isOwner(cfg, email)) throw new Error('A conta da clínica não pode ser alterada por aqui.');
    const existing = staff.find(s => normEmail(s.email) === normEmail(email));
    if (existing && normEmail(email) === normEmail(who) && existing.perfil !== input.perfil) throw new Error('Você não pode mudar o seu próprio perfil. Peça a outro administrador.');
    const atende = input.perfil === 'terapeuta' ? true : !!input.atende;
    const person = { email, nome: input.nome.trim(), perfil: input.perfil, especialidade: (input.especialidade || '').trim(), registro: String(input.registro || '').trim(), atende,
      calId: existing ? existing.calId : '', evoId: existing ? existing.evoId : '', ativo: true };

    const prov = await provision(G, cfg, person, who);
    if (existing) await G.updateValues(cfg.SHEET_ID, `Equipe!A${existing._row}:${EQP_COL}${existing._row}`, [staffRow(person)]);
    else await G.appendValues(cfg.SHEET_ID, `Equipe!A:${EQP_COL}`, [staffRow(person)]);

    const everyone = existing ? staff.map(s => normEmail(s.email) === normEmail(email) ? person : s) : staff.concat([person]);
    let failed = prov.failed;
    const newG = grantsFor(person, everyone, cfg);
    if (existing && existing.ativo) {
      // só mexe no que mudou: editar nome ou registro não reaplica nada
      const oldG = grantsFor(existing, staff, cfg);
      const had = new Set(oldG.map(g => g.kind + ':' + g.id + ':' + g.role));
      failed = failed.concat(await revokeDiff(G, cfg, email, oldG, newG));
      failed = failed.concat(await applyGrants(G, cfg, email, newG.filter(g => !had.has(g.kind + ':' + g.id + ':' + g.role))));
    } else failed = failed.concat(await applyGrants(G, cfg, email, newG));

    // agenda/evolução nova: o resto da equipe recebe o que o perfil dele pede
    if (prov.made.length) {
      for (const s of everyone.filter(x => x.ativo && normEmail(x.email) !== normEmail(email) && x.perfil !== 'terapeuta')) {
        const gs = grantsFor(s, everyone, cfg).filter(g => prov.made.some(m => m.id === g.id));
        failed = failed.concat(await applyGrants(G, cfg, s.email, gs));
      }
    }
    return { person, failed };
  }

  async function deactivateStaff(G, cfg, email, who) {
    const staff = await listStaff(G, cfg);
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem remover acessos.');
    if (isOwner(cfg, email)) throw new Error('A conta da clínica não pode ser desativada.');
    if (normEmail(email) === normEmail(who)) throw new Error('Você não pode desativar o seu próprio acesso.');
    const p = staff.find(s => normEmail(s.email) === normEmail(email));
    if (!p) throw new Error('Pessoa não encontrada.');
    const failed = await revokeDiff(G, cfg, p.email, grantsFor(p, staff, cfg), []);
    await G.updateValues(cfg.SHEET_ID, `Equipe!A${p._row}:${EQP_COL}${p._row}`, [staffRow(Object.assign({}, p, { ativo: false }))]);
    return { failed };
  }

  /* Reaplica tudo: cria o que falta e confere todos os compartilhamentos. */
  async function syncAccess(G, cfg, who, onStep) {
    const say = onStep || (() => {});
    await ensureHeaders(G, cfg, 'Equipe', EQP_HEADERS);
    let staff = await listStaff(G, cfg);
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem fazer isso.');
    let failed = [];
    for (const p of staff.filter(s => s.ativo && s.atende && (!s.calId || !s.evoId))) {
      say('Preparando ' + p.nome);
      const prov = await provision(G, cfg, p, who);
      failed = failed.concat(prov.failed);
      await G.updateValues(cfg.SHEET_ID, `Equipe!A${p._row}:${EQP_COL}${p._row}`, [staffRow(p)]);
    }
    for (const p of staff.filter(s => s.ativo && s.atende && s.calId)) { say('Atualizando diretório'); await ensureDirectory(G, cfg, p); }
    for (const p of staff.filter(s => s.ativo && !isOwner(cfg, s.email))) {
      say('Liberando acessos de ' + p.nome);
      failed = failed.concat(await applyGrants(G, cfg, p.email, grantsFor(p, staff, cfg)));
    }
    return { failed };
  }

  /* ---------- configuração inicial (rodar uma vez, com a conta da clínica) ---------- */
  async function setupClinic(G, clinicEmail, onStep) {
    const say = onStep || (() => {});
    say('Criando a planilha de cadastros');
    const sh = await G.createSpreadsheet('LivreMente · Dados (não apagar)', ['Pacientes', 'Equipe']);
    await G.updateValues(sh.spreadsheetId, `Pacientes!A1:${PAC_COL}1`, [PAC_HEADERS]);
    await G.updateValues(sh.spreadsheetId, `Equipe!A1:${EQP_COL}1`, [EQP_HEADERS]);
    const rooms = {};
    for (const r of ROOMS) {
      say('Criando a agenda: ' + r.label);
      rooms[r.key] = (await G.createCalendar(r.label)).id;
    }
    say('Criando o diretório de terapeutas');
    const dir = await G.createCalendar('LivreMente · Diretório (não apagar)');
    say('Cadastrando a conta da clínica como administradora');
    await G.appendValues(sh.spreadsheetId, `Equipe!A:${EQP_COL}`, [staffRow({ email: clinicEmail, nome: 'Conta da clínica', perfil: 'admin', especialidade: '', atende: false, calId: '', ativo: true })]);
    return { CLINIC_ACCOUNT: clinicEmail, SHEET_ID: sh.spreadsheetId, SHEET_URL: sh.spreadsheetUrl, ROOMS: rooms, DIRECTORY: dir.id };
  }

  /* ---------- pacientes ---------- */
  function normPatient(p) {
    if (!PAGAMENTO[p.pagamento]) p.pagamento = p.convenio ? 'plano' : 'particular';
    return p;
  }
  async function listPatients(G, cfg) {
    const rows = await G.getValues(cfg.SHEET_ID, `Pacientes!A2:${PAC_COL}`);
    return rows.map((r, i) => normPatient(toObj(PAC_HEADERS, r, i + 2))).filter(p => p.id).sort(byName);
  }

  async function savePatient(G, cfg, input, who) {
    await ensureHeaders(G, cfg, 'Pacientes', PAC_HEADERS);
    const nome = String(input.nome || '').trim();
    if (nome.length < 2) throw new Error('Informe o nome do paciente.');
    const pagamento = input.pagamento;
    if (!PAGAMENTO[pagamento]) throw new Error('Marque se é particular, plano de saúde ou pacote.');
    const t = v => String(v || '').trim();
    const mail = v => String(v || '').trim().toLowerCase();
    const okMail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    const email1 = mail(input.email1), email2 = mail(input.email2);
    if (email1 && !okMail(email1)) throw new Error('O e-mail 1 não parece certo. Confira.');
    if (email2 && !okMail(email2)) throw new Error('O e-mail 2 não parece certo. Confira.');
    if (email2 && !email1) throw new Error('Preencha o e-mail 1 antes do 2.');
    if (email1 && email1 === email2) throw new Error('Os dois e-mails são iguais.');
    const aceita = (email1 || email2) && (input.aceita_email === true || input.aceita_email === '1' || input.aceita_email === 'sim');
    if ((email1 || email2) && !aceita) throw new Error('Marque que o responsável aceita receber e-mails da clínica.');
    const base = {
      email1, email2, aceita_email: aceita ? 'sim' : '',
      nome, nascimento: input.nascimento || '', responsavel: t(input.responsavel), telefone: t(input.telefone),
      observacoes: t(input.observacoes), ativo: input.ativo === false ? 'não' : 'sim', pagamento,
      convenio: '', carteirinha: '', validade_carteirinha: '', pacote_sessoes: '', pacote_inicio: ''
    };
    if (pagamento === 'plano') {
      if (!t(input.convenio)) throw new Error('Informe o nome do plano de saúde.');
      Object.assign(base, { convenio: t(input.convenio), carteirinha: t(input.carteirinha), validade_carteirinha: input.validade_carteirinha || '' });
    }
    if (pagamento === 'pacote') {
      const n = Number(input.pacote_sessoes);
      if (!(n >= 1 && n <= 200)) throw new Error('Informe quantas sessões tem o pacote.');
      Object.assign(base, { pacote_sessoes: String(n), pacote_inicio: input.pacote_inicio || today() });
    }
    const now = new Date().toISOString();
    if (!input.id) {
      const rec = Object.assign({ id: uuid(), criado_em: now, atualizado_em: now, criado_por: who }, base);
      await G.appendValues(cfg.SHEET_ID, `Pacientes!A:${PAC_COL}`, [toRow(PAC_HEADERS, rec)]);
      return rec;
    }
    const range = `Pacientes!A${input._row}:${PAC_COL}${input._row}`;
    const cur = (await G.getValues(cfg.SHEET_ID, range))[0] || [];
    const curObj = toObj(PAC_HEADERS, cur);
    if (curObj.id !== input.id || curObj.atualizado_em !== input._version) {
      throw new Error('Outra pessoa alterou este cadastro enquanto você editava. Feche e abra de novo.');
    }
    const rec = Object.assign({}, curObj, base, { atualizado_em: now });
    await G.updateValues(cfg.SHEET_ID, range, [toRow(PAC_HEADERS, rec)]);
    return rec;
  }

  /* Histórico do paciente: sessões na agenda e evoluções. Só administrador consegue ver as evoluções de todos. */
  async function patientHistory(G, cfg, patient, staff) {
    const from = localISO(Date.now() - 800 * DAY), to = localISO(Date.now() + 800 * DAY);
    let sessions = 0;
    for (const r of ROOMS) {
      const evs = await G.listEvents(cfg.ROOMS[r.key], from, to, { privateExtendedProperty: 'patientId=' + patient.id });
      sessions += evs.filter(e => e.start && e.start.dateTime).length;
    }
    let evolutions = 0;
    for (const p of (staff || []).filter(x => x.evoId)) {
      const all = await listEvolutions(G, p.evoId);
      evolutions += all.filter(e => e.paciente_id === patient.id).length;
    }
    return { sessions, evolutions };
  }

  /* Exclusão de verdade só para cadastro sem nenhum histórico (teste, duplicado). Quem tem histórico só inativa. */
  async function deletePatient(G, cfg, patient, who, staff) {
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem excluir um cadastro.');
    const h = await patientHistory(G, cfg, patient, staff);
    if (h.sessions || h.evolutions) {
      const parts = [];
      if (h.sessions) parts.push(h.sessions + (h.sessions === 1 ? ' sessão na agenda' : ' sessões na agenda'));
      if (h.evolutions) parts.push(h.evolutions + (h.evolutions === 1 ? ' registro de evolução' : ' registros de evolução'));
      const err = new Error('Esse paciente tem ' + parts.join(' e ') + ' e por isso não pode ser excluído. Use "Inativar", que tira ele das listas e mantém o histórico.');
      err.hasHistory = true; throw err;
    }
    const range = `Pacientes!A${patient._row}:${PAC_COL}${patient._row}`;
    const cur = (await G.getValues(cfg.SHEET_ID, range))[0] || [];
    if (toObj(PAC_HEADERS, cur).id !== patient.id) throw new Error('O cadastro mudou enquanto você olhava. Feche e abra de novo.');
    await G.updateValues(cfg.SHEET_ID, range, [PAC_HEADERS.map(() => '')]);
    return true;
  }

  /* Pacote: quantas sessões já foram marcadas desde o início. */
  async function packageUsage(G, cfg, patient) {
    const from = toISO(patient.pacote_inicio || today(), '00:00');
    const to = localISO(msOf(from) + 400 * DAY);
    const now = Date.now();
    let done = 0, booked = 0;
    for (const r of ROOMS) {
      const evs = await G.listEvents(cfg.ROOMS[r.key], from, to, { privateExtendedProperty: 'patientId=' + patient.id });
      evs.forEach(e => { if (e.start && e.start.dateTime) { if (msOf(e.end.dateTime) <= now) done++; else booked++; } });
    }
    const total = Number(patient.pacote_sessoes) || 0;
    return { total, done, booked, left: total - done - booked };
  }

  /* ---------- agenda ---------- */
  const propsOf = e => (e.extendedProperties && e.extendedProperties.private) || {};
  function therOf(p) {
    if (p.ther) { try { return JSON.parse(p.ther).map(t => ({ email: t.e, nome: t.n, calId: t.c })); } catch (e) { /* formato antigo */ } }
    return p.therCal ? [{ email: p.therapistEmail, nome: p.therapistName, calId: p.therCal }] : [];
  }

  async function listDay(G, cfg, date) {
    const { min, max } = dayRange(date);
    const out = [];
    await Promise.all(ROOMS.map(async r => {
      const evs = await G.listEvents(cfg.ROOMS[r.key], min, max);
      evs.forEach(e => {
        if (!e.start || !e.start.dateTime) return;
        const p = propsOf(e);
        const base = { roomKey: r.key, start: e.start.dateTime, end: e.end.dateTime, eventId: e.id };
        if (p.lm === '1') {
          const ther = therOf(p);
          out.push(Object.assign(base, {
            apptId: p.apptId, patientName: p.patientName, patientId: p.patientId, therapists: ther,
            therapistName: ther.map(t => t.nome).join(' + '), seriesId: p.seriesId, pagamento: p.pagamento || '', pagamentoInfo: p.pagInfo || '',
            conf: CONF[p.conf] ? p.conf : '', confObs: p.confObs || ''
          }));
        } else out.push(Object.assign(base, { manual: true, title: e.summary || 'Ocupado' }));
      });
    }));
    out.sort((a, b) => msOf(a.start) - msOf(b.start));
    return out;
  }

  /* Perdeu a corrida? Vence quem foi criado primeiro (desempate pelo id). */
  async function lostRace(G, calId, mine, startISO, endISO) {
    const evs = await G.listEvents(calId, startISO, endISO);
    const mineCreated = msOf(mine.created);
    return evs.some(e => {
      if (e.id === mine.id || e.status === 'cancelled' || !e.start || !e.start.dateTime) return false;
      if (!overlaps(msOf(e.start.dateTime), msOf(e.end.dateTime), msOf(startISO), msOf(endISO))) return false;
      const c = msOf(e.created);
      return c < mineCreated || (c === mineCreated && e.id < mine.id);
    });
  }

  function pagInfoOf(p) {
    if (p.pagamento === 'plano') return p.convenio || '';
    if (p.pagamento === 'pacote') return p.pacote_sessoes ? p.pacote_sessoes + ' sessões' : '';
    return '';
  }

  async function bookOne(G, cfg, o, slot, seriesId) {
    const room = ROOMS.find(r => r.key === o.roomKey);
    const roomCal = cfg.ROOMS[o.roomKey];
    const apptId = uuid();
    const id = eventIdFor(apptId);
    const startISO = localISO(slot.s), endISO = localISO(slot.e);
    const when = { start: { dateTime: startISO, timeZone: TZ }, end: { dateTime: endISO, timeZone: TZ } };
    const created = [];
    const names = o.therapists.map(t => t.nome);
    const undo = async () => { for (const c of created.slice().reverse()) { try { await G.deleteEvent(c.cal, c.id); } catch (e) { /* segue */ } } };

    const roomEv = await G.insertEvent(roomCal, Object.assign({
      id, summary: `${o.patient.nome} · ${names.join(' + ')}`,
      description: 'Criado pelo sistema LivreMente.', location: room.label, reminders: { useDefault: false },
      extendedProperties: { private: {
        lm: '1', apptId, seriesId, patientId: o.patient.id, patientName: o.patient.nome,
        ther: JSON.stringify(o.therapists.map(t => ({ e: t.email, n: t.nome, c: t.calId }))),
        pagamento: o.patient.pagamento || '', pagInfo: pagInfoOf(o.patient), createdBy: o.createdBy
      } }
    }, when));
    created.push({ cal: roomCal, id });
    if (await lostRace(G, roomCal, roomEv, startISO, endISO)) { await undo(); return { ok: false, why: 'sala', slot }; }

    for (const t of o.therapists) {
      const others = names.filter(n => n !== t.nome).join(', ');
      const ev = await G.insertEvent(t.calId, Object.assign({
        id, summary: patientLabel(o.patient.nome), description: 'Criado pelo sistema LivreMente.' + (others ? ' Atendimento junto com: ' + others + '.' : ''),
        location: room.label,
        extendedProperties: { private: { lm: '1', apptId, seriesId, roomKey: o.roomKey, patientId: o.patient.id, patientName: o.patient.nome,
          nascimento: o.patient.nascimento || '', team: others } }
      }, when));
      created.push({ cal: t.calId, id });
      if (await lostRace(G, t.calId, ev, startISO, endISO)) { await undo(); return { ok: false, why: t.nome, slot }; }
    }
    return { ok: true, apptId, created, slot };
  }

  /* Marca uma sessão ou uma série semanal, com um ou mais profissionais. Tudo ou nada. */
  async function bookSeries(G, cfg, o) {
    if (o.therapist && !o.therapists) o.therapists = [o.therapist];
    const dur = Number(o.duration), weeks = Number(o.weeks || 1);
    if (!o.patient || !o.patient.id) throw new Error('Escolha o paciente.');
    const ther = (o.therapists || []).filter(Boolean);
    if (!ther.length) throw new Error('Escolha pelo menos um profissional.');
    if (ther.some(t => !t.calId)) throw new Error('Um dos profissionais ainda não tem agenda. Use "Sincronizar acessos" em Equipe.');
    if (new Set(ther.map(t => normEmail(t.email))).size !== ther.length) throw new Error('O mesmo profissional foi escolhido duas vezes.');
    if (ther.length > 4) throw new Error('No máximo 4 profissionais por atendimento.');
    o.therapists = ther;
    if (!cfg.ROOMS[o.roomKey]) throw new Error('Escolha a sala.');
    if (!(dur >= 10 && dur <= 240)) throw new Error('Duração inválida.');
    if (!(weeks >= 1 && weeks <= 12)) throw new Error('Repetição vai de 1 a 12 semanas.');
    const s0 = msOf(toISO(o.date, o.time));
    if (isNaN(s0)) throw new Error('Data ou hora inválida.');
    const slots = [];
    for (let i = 0; i < weeks; i++) slots.push({ s: s0 + i * 7 * DAY, e: s0 + i * 7 * DAY + dur * 60000 });

    const roomCal = cfg.ROOMS[o.roomKey];
    const ids = [roomCal].concat(ther.map(t => t.calId));
    const fb = await G.freebusy(ids, localISO(slots[0].s), localISO(slots[slots.length - 1].e));
    const conflicts = [];
    slots.forEach(sl => {
      const hit = b => overlaps(b.s, b.e, sl.s, sl.e);
      const who = [];
      if (fb[roomCal].some(hit)) who.push('sala');
      ther.forEach(t => { if (fb[t.calId].some(hit)) who.push(t.nome); });
      if (who.length) conflicts.push({ date: localParts(sl.s).date, time: localParts(sl.s).time, why: who.join(', ') + ' ocupado' + (who.length > 1 ? 's' : '') });
    });
    if (conflicts.length) return { ok: false, conflicts };

    const seriesId = uuid();
    const done = [];
    const rollback = async () => { for (const d of done) for (const c of d.created) { try { await G.deleteEvent(c.cal, c.id); } catch (e) { /* segue */ } } };
    try {
      for (const sl of slots) {
        const r = await bookOne(G, cfg, o, sl, seriesId);
        if (!r.ok) {
          await rollback();
          return { ok: false, conflicts: [{ date: localParts(sl.s).date, time: localParts(sl.s).time, why: r.why + ': alguém marcou ao mesmo tempo' }] };
        }
        done.push(r);
      }
    } catch (e) { await rollback(); throw e; }
    return { ok: true, count: done.length, seriesId };
  }

  /* ---------- confirmação das sessões (recepção, gerente, admin) ---------- */
  const CONF = { confirmada: 'Confirmada', nao_vem: 'Não vem', reagendar: 'Quer reagendar', cancelou: 'Cancelou' };
  async function listUpcoming(G, cfg, hours) {
    const now = Date.now();
    const min = localISO(now), max = localISO(now + (hours || 72) * 3600000);
    const out = [];
    await Promise.all(ROOMS.map(async r => {
      const evs = await G.listEvents(cfg.ROOMS[r.key], min, max);
      evs.forEach(e => {
        const p = propsOf(e);
        if (p.lm !== '1' || !e.start || !e.start.dateTime) return;
        const ther = therOf(p);
        out.push({
          roomKey: r.key, start: e.start.dateTime, end: e.end.dateTime, eventId: e.id, apptId: p.apptId, patientId: p.patientId, patientName: p.patientName,
          therapists: ther, therapistName: ther.map(t => t.nome).join(' + '), seriesId: p.seriesId,
          conf: CONF[p.conf] ? p.conf : '', confBy: p.confBy || '', confAt: p.confAt || '', confObs: p.confObs || '',
          mailSent: p.mailSent || '', remSent: p.remSent || ''
        });
      });
    }));
    out.sort((a, b) => msOf(a.start) - msOf(b.start));
    return out;
  }
  async function setConfirmation(G, cfg, appt, status, who) {
    if (status && !CONF[status]) throw new Error('Status inválido.');
    await G.patchEvent(cfg.ROOMS[appt.roomKey], appt.eventId, { extendedProperties: { private: { conf: status || '', confBy: status ? who : '', confAt: status ? new Date().toISOString() : '', confObs: '' } } });
    return true;
  }
  /* Link do WhatsApp com a mensagem pronta. Devolve null se o número não der pra usar. */
  function waNumber(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = d.replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return (d.startsWith('55') && (d.length === 12 || d.length === 13)) ? d : null;
  }
  function waLink(phone, text) {
    const n = waNumber(phone);
    return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(text) : null;
  }

  async function cancelAppointment(G, cfg, appt, wholeSeries, beforeDelete) {
    const roomCal = cfg.ROOMS[appt.roomKey];
    let targets = [{ eventId: appt.eventId, cals: (appt.therapists || []).map(t => t.calId) }];
    if (wholeSeries && appt.seriesId) {
      const evs = await G.listEvents(roomCal, appt.start, localISO(msOf(appt.start) + 400 * DAY), { privateExtendedProperty: 'seriesId=' + appt.seriesId });
      targets = evs.map(e => ({ eventId: e.id, cals: therOf(propsOf(e)).map(t => t.calId) }));
    }
    if (beforeDelete) { try { await beforeDelete(targets.map(t => appt.roomKey + '.' + t.eventId)); } catch (e) { /* o aviso nunca impede o cancelamento */ } }
    for (const t of targets) {
      for (const c of t.cals) if (c) await G.deleteEvent(c, t.eventId);
      await G.deleteEvent(roomCal, t.eventId);
    }
    return targets.length;
  }

  /* ---------- terapeuta ---------- */
  async function therapistAgenda(G, calId, fromDate, days) {
    const min = toISO(fromDate, '00:00');
    const max = localISO(msOf(min) + days * DAY);
    const evs = await G.listEvents(calId, min, max);
    return evs.filter(e => e.start && e.start.dateTime).map(e => {
      const p = propsOf(e);
      return {
        start: e.start.dateTime, end: e.end.dateTime, title: e.summary || '', room: e.location || '', eventId: e.id,
        apptId: p.apptId || '', patientId: p.patientId || '', patientName: p.patientName || e.summary || '',
        nascimento: p.nascimento || '', team: p.team || '', system: p.lm === '1'
      };
    });
  }

  /* ---------- evoluções (uma planilha por profissional, só ele e os administradores veem) ---------- */
  async function listEvolutions(G, evoId) {
    const rows = await G.getValues(evoId, `Evolucoes!A2:${EVO_COL}`);
    return rows.map((r, i) => toObj(EVO_HEADERS, r, i + 2)).filter(e => e.id);
  }

  async function saveEvolution(G, evoId, input, who) {
    const t = v => String(v || '').trim();
    const now = new Date().toISOString();
    if (input.tipo === 'complemento') {
      if (!t(input.referente_a)) throw new Error('Complemento sem registro de origem.');
      if (!t(input.evolucao)) throw new Error('Escreva o complemento.');
      const rec = { id: uuid(), tipo: 'complemento', referente_a: input.referente_a, appt_id: input.appt_id || '', data_atendimento: input.data_atendimento || '',
        paciente_id: input.paciente_id || '', paciente_nome: input.paciente_nome || '', evolucao: t(input.evolucao),
        autor_email: who.email, autor_nome: who.nome || who.email, criado_em: now };
      await G.appendValues(evoId, `Evolucoes!A:${EVO_COL}`, [toRow(EVO_HEADERS, rec)]);
      return rec;
    }
    if (!t(input.paciente_nome)) throw new Error('Sessão sem paciente.');
    const faltou = input.presenca === 'faltou';
    if (!faltou) {
      if (!t(input.intervencao)) throw new Error('Descreva a intervenção usada na sessão.');
      if (!t(input.como_chegou)) throw new Error('Marque como a criança chegou.');
      if (!t(input.como_saiu)) throw new Error('Marque como a criança saiu.');
    }
    if (input.appt_id) {
      const all = await listEvolutions(G, evoId);
      if (all.some(e => e.tipo === 'registro' && e.appt_id === input.appt_id)) throw new Error('Essa sessão já tem evolução. Use "Adicionar complemento".');
    }
    const rec = {
      id: uuid(), tipo: 'registro', referente_a: '', appt_id: input.appt_id || '', data_atendimento: input.data_atendimento || '',
      inicio: input.inicio || '', fim: input.fim || '', sala: input.sala || '', paciente_id: input.paciente_id || '', paciente_nome: t(input.paciente_nome),
      nascimento: input.nascimento || '', presenca: faltou ? 'faltou' : 'compareceu',
      intervencao: faltou ? '' : t(input.intervencao), como_chegou: faltou ? '' : t(input.como_chegou), como_saiu: faltou ? '' : t(input.como_saiu),
      evolucao: t(input.evolucao), autor_email: who.email, autor_nome: who.nome || who.email, criado_em: now
    };
    await G.appendValues(evoId, `Evolucoes!A:${EVO_COL}`, [toRow(EVO_HEADERS, rec)]);
    return rec;
  }

  /* Sessões que já aconteceram e ainda não têm evolução. Prazo: 23:59 do dia seguinte (padrão). */
  async function pendingEvolutions(G, calId, evoId, opts) {
    opts = opts || {};
    const days = opts.days || 60, prazo = Number(opts.prazo || 1);   // 1 = até 23:59 do dia seguinte
    const from = addDays(today(), -days);
    const [ag, evs] = await Promise.all([therapistAgenda(G, calId, from, days + 1), listEvolutions(G, evoId)]);
    const done = new Set(evs.filter(e => e.tipo === 'registro').map(e => e.appt_id));
    const now = Date.now();
    const pending = ag.filter(a => a.system && a.apptId && msOf(a.start) <= now && !done.has(a.apptId)).map(a => {
      const limite = addDays(localParts(msOf(a.start)).date, prazo);
      const fim = msOf(toISO(limite, '23:59'));
      const atraso = now > fim ? Math.ceil((now - fim) / DAY) : 0;
      return Object.assign(a, { prazo: limite, atrasada: atraso > 0, diasAtraso: atraso });
    }).sort((a, b) => msOf(a.start) - msOf(b.start));
    return { pending, evolutions: evs, atrasadas: pending.filter(p => p.atrasada).length };
  }

  /* ---------- dados da clínica (ficam no diretório: admins editam, terapeutas leem) ---------- */
  const CLINIC_DEFAULT = {
    nome: 'Espaço LivreMente Terapias', cnpj: '', endereco: 'Av. José Mariano Passos, 1408, casa 2, Centro, Belford Roxo/RJ, CEP 26130-570',
    telefone: '(21) 96607-1242 · (21) 96867-4647', email: 'espacolivrementerapias@gmail.com', instagram: '@livrementeterapias', cidade: 'Belford Roxo',
    emailUrl: ''
  };
  async function getClinicInfo(G, cfg) {
    try {
      const found = (await G.searchEvents(cfg.DIRECTORY, 'lm-clinic')).filter(e => e.summary === 'lm-clinic');
      if (found.length) return Object.assign({}, CLINIC_DEFAULT, JSON.parse(found[0].description || '{}'));
    } catch (e) { /* sem acesso ao diretório: usa o padrão */ }
    return Object.assign({}, CLINIC_DEFAULT);
  }
  async function saveClinicInfo(G, cfg, info, who, staff) {
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem alterar os dados da clínica.');
    const keys = Object.keys(CLINIC_DEFAULT), clean = {};
    keys.forEach(k => { clean[k] = String(info[k] || '').trim(); });
    if (!clean.nome) throw new Error('Informe o nome da clínica.');
    const found = (await G.searchEvents(cfg.DIRECTORY, 'lm-clinic')).filter(e => e.summary === 'lm-clinic');
    for (const f of found) await G.deleteEvent(cfg.DIRECTORY, f.id);
    await G.insertEvent(cfg.DIRECTORY, { summary: 'lm-clinic', description: JSON.stringify(clean), start: { date: '2000-01-01' }, end: { date: '2000-01-02' }, extendedProperties: { private: { lm: 'clinic' } } });
    return clean;
  }

  /* ---------- anamnese (na mesma planilha das evoluções do profissional) ---------- */
  async function saveAnamnese(G, evoId, input, who) {
    if (!String(input.paciente_nome || '').trim()) throw new Error('Escolha o paciente.');
    const dados = input.dados || {};
    if (!String(dados.queixa || '').trim()) throw new Error('Preencha a queixa principal.');
    const rec = { id: uuid(), tipo: 'anamnese', referente_a: '', data_atendimento: input.data || today(), paciente_id: input.paciente_id || '', paciente_nome: String(input.paciente_nome).trim(),
      nascimento: input.nascimento || '', evolucao: JSON.stringify(dados), autor_email: who.email, autor_nome: who.nome || who.email, criado_em: new Date().toISOString() };
    await G.appendValues(evoId, `Evolucoes!A:${EVO_COL}`, [toRow(EVO_HEADERS, rec)]);
    return rec;
  }
  function anamneseData(rec) { try { return JSON.parse(rec.evolucao || '{}'); } catch (e) { return {}; } }

  /* Pacientes que passaram (ou vão passar) pela agenda do profissional. */
  async function professionalPatients(G, calId) {
    const ag = await therapistAgenda(G, calId, addDays(today(), -365), 365 + 90);
    const map = new Map();
    ag.filter(a => a.system && a.patientId).forEach(a => { if (!map.has(a.patientId)) map.set(a.patientId, { id: a.patientId, nome: a.patientName, nascimento: a.nascimento }); else if (a.nascimento) map.get(a.patientId).nascimento = a.nascimento; });
    return [...map.values()].sort(byName);
  }

  async function roomAvailability(G, cfg, date, open, close, minMinutes) {
    const o = msOf(toISO(date, open)), c = msOf(toISO(date, close));
    const ids = ROOMS.map(r => cfg.ROOMS[r.key]);
    const fb = await G.freebusy(ids, localISO(o), localISO(c));
    return ROOMS.map(r => {
      const busy = fb[cfg.ROOMS[r.key]].map(b => ({ s: Math.max(b.s, o), e: Math.min(b.e, c) })).filter(b => b.e > b.s).sort((a, b) => a.s - b.s);
      const free = []; let cur = o;
      busy.forEach(b => { if (b.s - cur >= minMinutes * 60000) free.push({ s: cur, e: b.s }); cur = Math.max(cur, b.e); });
      if (c - cur >= minMinutes * 60000) free.push({ s: cur, e: c });
      return { key: r.key, label: r.label, busy, free };
    });
  }

  const api = {
    TZ, ROOMS, PROFILES, PROFILE_LABEL, PAC_HEADERS, EQP_HEADERS, EVO_HEADERS, PAGAMENTO, ESTADOS,
    uuid, sha256Hex, normEmail, toISO, msOf, localParts, localISO, today, addDays, dayRange, overlaps, byName,
    patientLabel, defaultRoomFor, makeGoogle, listStaff, detectRole, canManage, isOwner, saveStaff, deactivateStaff, syncAccess, setupClinic,
    listPatients, savePatient, patientHistory, deletePatient, listUpcoming, setConfirmation, waLink, waNumber, CONF, packageUsage, listDay, bookSeries, cancelAppointment, therapistAgenda, roomAvailability,
    listEvolutions, saveEvolution, pendingEvolutions, getClinicInfo, saveClinicInfo, saveAnamnese, anamneseData, professionalPatients, CLINIC_DEFAULT
  };
  root.LM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
