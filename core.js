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

  const PAC_HEADERS = ['id', 'nome', 'nascimento', 'responsavel', 'telefone', 'convenio', 'observacoes', 'ativo', 'criado_em', 'atualizado_em', 'criado_por'];
  const EQP_HEADERS = ['email', 'nome', 'perfil', 'especialidade', 'atende', 'calendario_id', 'ativo'];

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
    const rows = await G.getValues(cfg.SHEET_ID, 'Equipe!A2:G');
    return rows.map((r, i) => {
      const o = toObj(EQP_HEADERS, r, i + 2);
      return { email: o.email, nome: o.nome, perfil: o.perfil, especialidade: o.especialidade, atende: yes(o.atende), calId: o.calendario_id, ativo: yes(o.ativo) || o.ativo === '', _row: o._row };
    }).filter(s => s.email);
  }

  /* Descobre quem entrou. Quem não consegue abrir a planilha só pode ser terapeuta. */
  async function detectRole(G, cfg, email) {
    if (!cfg.SHEET_ID) return { mode: 'setup' };
    const me = normEmail(email);
    try {
      const staff = await listStaff(G, cfg);
      const row = staff.find(s => normEmail(s.email) === me && s.ativo);
      if (row && row.perfil !== 'terapeuta') return { mode: 'staff', perfil: row.perfil, person: row, staff };
      if (row) return { mode: 'terapeuta', person: row, calId: row.calId, staff };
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
    return { mode: 'terapeuta', person: { email, nome: '' }, calId: ev.description.trim() };
  }

  function grantsFor(person, staff, cfg) {
    const g = [];
    const rooms = ROOMS.map(r => cfg.ROOMS[r.key]);
    if (person.perfil === 'terapeuta') {
      rooms.forEach(id => g.push({ kind: 'cal', id, role: 'freeBusyReader' }));
      g.push({ kind: 'cal', id: cfg.DIRECTORY, role: 'reader' });
      if (person.calId) g.push({ kind: 'cal', id: person.calId, role: 'reader' });
    } else {
      g.push({ kind: 'sheet', id: cfg.SHEET_ID, role: 'writer' });
      rooms.forEach(id => g.push({ kind: 'cal', id, role: 'writer' }));
      const cals = new Set(staff.filter(s => s.atende && s.calId && s.ativo).map(s => s.calId));
      if (person.atende && person.calId) cals.add(person.calId);
      cals.forEach(id => g.push({ kind: 'cal', id, role: 'writer' }));
    }
    return g;
  }

  const isOwner = (cfg, email) => !!cfg.CLINIC_ACCOUNT && normEmail(email) === normEmail(cfg.CLINIC_ACCOUNT);

  async function applyGrants(G, cfg, email, grants) {
    const failed = [];
    if (isOwner(cfg, email)) return failed;      // a conta da clínica é dona, nunca mexe na regra dela
    for (const g of grants) {
      try {
        if (g.kind === 'sheet') await G.shareFile(g.id, email, g.role);
        else await G.shareCalendar(g.id, email, g.role);
      } catch (e) { failed.push({ grant: g, error: e.message }); }
    }
    return failed;
  }

  async function revokeAll(G, cfg, email, staff) {
    if (isOwner(cfg, email)) return [];
    const cals = new Set(ROOMS.map(r => cfg.ROOMS[r.key]));
    cals.add(cfg.DIRECTORY);
    staff.filter(s => s.calId).forEach(s => cals.add(s.calId));
    const failed = [];
    for (const id of cals) {
      try { await G.unshareCalendar(id, email); } catch (e) { failed.push({ id, error: e.message }); }
    }
    try { await G.unshareFile(cfg.SHEET_ID, email); } catch (e) { failed.push({ id: cfg.SHEET_ID, error: e.message }); }
    return failed;
  }

  /* Cadastra ou atualiza uma pessoa da equipe. Só a conta da clínica consegue compartilhar. */
  async function saveStaff(G, cfg, input, who) {
    if (!isOwner(cfg, who)) throw new Error('Só a conta da clínica pode cadastrar ou alterar acessos. Entre com ela.');
    const staff = await listStaff(G, cfg);
    const email = String(input.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
    if (!PROFILES.includes(input.perfil)) throw new Error('Perfil inválido.');
    if (!String(input.nome || '').trim()) throw new Error('Informe o nome.');
    const existing = staff.find(s => normEmail(s.email) === normEmail(email));
    const atende = input.perfil === 'terapeuta' ? true : !!input.atende;

    let calId = existing ? existing.calId : '';
    if (atende && !calId) {
      const cal = await G.createCalendar('Agenda · ' + input.nome.trim());
      calId = cal.id;
    }
    const person = { email, nome: input.nome.trim(), perfil: input.perfil, especialidade: (input.especialidade || '').trim(), atende, calId, ativo: true };

    // diretório: é por ele que o terapeuta (sem acesso à planilha) encontra a própria agenda
    if (atende) {
      const hash = await sha256Hex(normEmail(email));
      const found = await G.searchEvents(cfg.DIRECTORY, hash);
      if (!found.some(x => x.summary === hash)) {
        await G.insertEvent(cfg.DIRECTORY, {
          summary: hash, description: calId,
          start: { date: '2000-01-01' }, end: { date: '2000-01-02' },
          extendedProperties: { private: { lm: 'dir' } }
        });
      }
    }

    const row = toRow(EQP_HEADERS, { email, nome: person.nome, perfil: person.perfil, especialidade: person.especialidade, atende: atende ? 'sim' : 'não', calendario_id: calId, ativo: 'sim' });
    if (existing) await G.updateValues(cfg.SHEET_ID, `Equipe!A${existing._row}:G${existing._row}`, [row]);
    else await G.appendValues(cfg.SHEET_ID, 'Equipe!A:G', [row]);

    const everyone = existing ? staff.map(s => normEmail(s.email) === normEmail(email) ? person : s) : staff.concat([person]);
    if (existing) await revokeAll(G, cfg, email, staff);
    let failed = await applyGrants(G, cfg, email, grantsFor(person, everyone, cfg));

    // agenda nova de terapeuta: quem é da administração precisa poder escrever nela
    if (atende && (!existing || !existing.calId)) {
      for (const s of everyone.filter(x => x.ativo && x.perfil !== 'terapeuta' && normEmail(x.email) !== normEmail(email))) {
        failed = failed.concat(await applyGrants(G, cfg, s.email, [{ kind: 'cal', id: calId, role: 'writer' }]));
      }
    }
    return { person, failed };
  }

  async function deactivateStaff(G, cfg, email, who) {
    if (!isOwner(cfg, who)) throw new Error('Só a conta da clínica pode remover acessos. Entre com ela.');
    if (isOwner(cfg, email)) throw new Error('A conta da clínica não pode ser desativada.');
    const staff = await listStaff(G, cfg);
    const p = staff.find(s => normEmail(s.email) === normEmail(email));
    if (!p) throw new Error('Pessoa não encontrada.');
    const failed = await revokeAll(G, cfg, p.email, staff);
    await G.updateValues(cfg.SHEET_ID, `Equipe!A${p._row}:G${p._row}`, [toRow(EQP_HEADERS, { email: p.email, nome: p.nome, perfil: p.perfil, especialidade: p.especialidade, atende: p.atende ? 'sim' : 'não', calendario_id: p.calId, ativo: 'não' })]);
    return { failed };
  }

  /* ---------- configuração inicial (rodar uma vez, com a conta da clínica) ---------- */
  async function setupClinic(G, clinicEmail, onStep) {
    const say = onStep || (() => {});
    say('Criando a planilha de cadastros');
    const sh = await G.createSpreadsheet('LivreMente · Dados (não apagar)', ['Pacientes', 'Equipe']);
    await G.updateValues(sh.spreadsheetId, 'Pacientes!A1:K1', [PAC_HEADERS]);
    await G.updateValues(sh.spreadsheetId, 'Equipe!A1:G1', [EQP_HEADERS]);
    const rooms = {};
    for (const r of ROOMS) {
      say('Criando a agenda: ' + r.label);
      rooms[r.key] = (await G.createCalendar(r.label)).id;
    }
    say('Criando o diretório de terapeutas');
    const dir = await G.createCalendar('LivreMente · Diretório (não apagar)');
    say('Cadastrando a conta da clínica como administradora');
    await G.appendValues(sh.spreadsheetId, 'Equipe!A:G', [toRow(EQP_HEADERS, { email: clinicEmail, nome: 'Conta da clínica', perfil: 'admin', especialidade: '', atende: 'não', calendario_id: '', ativo: 'sim' })]);
    return { CLINIC_ACCOUNT: clinicEmail, SHEET_ID: sh.spreadsheetId, SHEET_URL: sh.spreadsheetUrl, ROOMS: rooms, DIRECTORY: dir.id };
  }

  /* ---------- pacientes ---------- */
  async function listPatients(G, cfg) {
    const rows = await G.getValues(cfg.SHEET_ID, 'Pacientes!A2:K');
    return rows.map((r, i) => toObj(PAC_HEADERS, r, i + 2)).filter(p => p.id);
  }

  async function savePatient(G, cfg, input, who) {
    const nome = String(input.nome || '').trim();
    if (nome.length < 2) throw new Error('Informe o nome do paciente.');
    const now = new Date().toISOString();
    const base = {
      nome, nascimento: input.nascimento || '', responsavel: (input.responsavel || '').trim(),
      telefone: (input.telefone || '').trim(), convenio: (input.convenio || '').trim(),
      observacoes: (input.observacoes || '').trim(), ativo: input.ativo === false ? 'não' : 'sim'
    };
    if (!input.id) {
      const rec = Object.assign({ id: uuid(), criado_em: now, atualizado_em: now, criado_por: who }, base);
      await G.appendValues(cfg.SHEET_ID, 'Pacientes!A:K', [toRow(PAC_HEADERS, rec)]);
      return rec;
    }
    const range = `Pacientes!A${input._row}:K${input._row}`;
    const cur = (await G.getValues(cfg.SHEET_ID, range))[0] || [];
    const curObj = toObj(PAC_HEADERS, cur);
    if (curObj.id !== input.id || curObj.atualizado_em !== input._version) {
      throw new Error('Outra pessoa alterou este cadastro enquanto você editava. Feche e abra de novo.');
    }
    const rec = Object.assign({}, curObj, base, { atualizado_em: now });
    await G.updateValues(cfg.SHEET_ID, range, [toRow(PAC_HEADERS, rec)]);
    return rec;
  }

  /* ---------- agenda ---------- */
  const propsOf = e => (e.extendedProperties && e.extendedProperties.private) || {};

  async function listDay(G, cfg, date) {
    const { min, max } = dayRange(date);
    const out = [];
    await Promise.all(ROOMS.map(async r => {
      const evs = await G.listEvents(cfg.ROOMS[r.key], min, max);
      evs.forEach(e => {
        if (!e.start || !e.start.dateTime) return;
        const p = propsOf(e);
        const base = { roomKey: r.key, start: e.start.dateTime, end: e.end.dateTime, eventId: e.id };
        if (p.lm === '1') out.push(Object.assign(base, {
          apptId: p.apptId, patientName: p.patientName, patientId: p.patientId, therapistName: p.therapistName,
          therapistEmail: p.therapistEmail, therCal: p.therCal, seriesId: p.seriesId
        }));
        else out.push(Object.assign(base, { manual: true, title: e.summary || 'Ocupado' }));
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

  async function bookOne(G, cfg, o, slot, seriesId) {
    const room = ROOMS.find(r => r.key === o.roomKey);
    const roomCal = cfg.ROOMS[o.roomKey];
    const apptId = uuid();
    const id = eventIdFor(apptId);
    const startISO = localISO(slot.s), endISO = localISO(slot.e);
    const when = { start: { dateTime: startISO, timeZone: TZ }, end: { dateTime: endISO, timeZone: TZ } };
    const created = [];

    const roomEv = await G.insertEvent(roomCal, Object.assign({
      id, summary: `${o.patient.nome} · ${o.therapist.nome}`,
      description: 'Criado pelo sistema LivreMente.', location: room.label, reminders: { useDefault: false },
      extendedProperties: { private: {
        lm: '1', apptId, seriesId, patientId: o.patient.id, patientName: o.patient.nome,
        therapistEmail: o.therapist.email, therapistName: o.therapist.nome, therCal: o.therapist.calId, createdBy: o.createdBy
      } }
    }, when));
    created.push({ cal: roomCal, id });
    if (await lostRace(G, roomCal, roomEv, startISO, endISO)) {
      await G.deleteEvent(roomCal, id);
      return { ok: false, why: 'sala', slot };
    }

    const therEv = await G.insertEvent(o.therapist.calId, Object.assign({
      id, summary: patientLabel(o.patient.nome), description: 'Criado pelo sistema LivreMente.', location: room.label,
      extendedProperties: { private: { lm: '1', apptId, seriesId, roomKey: o.roomKey } }
    }, when));
    created.push({ cal: o.therapist.calId, id });
    if (await lostRace(G, o.therapist.calId, therEv, startISO, endISO)) {
      await G.deleteEvent(o.therapist.calId, id);
      await G.deleteEvent(roomCal, id);
      return { ok: false, why: 'terapeuta', slot };
    }
    return { ok: true, apptId, created, slot };
  }

  /* Marca uma sessão ou uma série semanal. Tudo ou nada. */
  async function bookSeries(G, cfg, o) {
    const dur = Number(o.duration), weeks = Number(o.weeks || 1);
    if (!o.patient || !o.patient.id) throw new Error('Escolha o paciente.');
    if (!o.therapist || !o.therapist.calId) throw new Error('Escolha um terapeuta que tenha agenda.');
    if (!cfg.ROOMS[o.roomKey]) throw new Error('Escolha a sala.');
    if (!(dur >= 10 && dur <= 240)) throw new Error('Duração inválida.');
    if (!(weeks >= 1 && weeks <= 12)) throw new Error('Repetição vai de 1 a 12 semanas.');
    const s0 = msOf(toISO(o.date, o.time));
    if (isNaN(s0)) throw new Error('Data ou hora inválida.');
    const slots = [];
    for (let i = 0; i < weeks; i++) slots.push({ s: s0 + i * 7 * DAY, e: s0 + i * 7 * DAY + dur * 60000 });

    const roomCal = cfg.ROOMS[o.roomKey];
    const fb = await G.freebusy([roomCal, o.therapist.calId], localISO(slots[0].s), localISO(slots[slots.length - 1].e));
    const conflicts = [];
    slots.forEach(sl => {
      const hitRoom = fb[roomCal].some(b => overlaps(b.s, b.e, sl.s, sl.e));
      const hitTher = fb[o.therapist.calId].some(b => overlaps(b.s, b.e, sl.s, sl.e));
      if (hitRoom || hitTher) conflicts.push({ date: localParts(sl.s).date, time: localParts(sl.s).time, why: hitRoom && hitTher ? 'sala e terapeuta' : hitRoom ? 'sala' : 'terapeuta' });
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
          return { ok: false, conflicts: [{ date: localParts(sl.s).date, time: localParts(sl.s).time, why: r.why + ' (alguém marcou ao mesmo tempo)' }] };
        }
        done.push(r);
      }
    } catch (e) { await rollback(); throw e; }
    return { ok: true, count: done.length, seriesId };
  }

  async function cancelAppointment(G, cfg, appt, wholeSeries) {
    const roomCal = cfg.ROOMS[appt.roomKey];
    let targets = [{ eventId: appt.eventId, therCal: appt.therCal }];
    if (wholeSeries && appt.seriesId) {
      const evs = await G.listEvents(roomCal, appt.start, localISO(msOf(appt.start) + 400 * DAY), { privateExtendedProperty: 'seriesId=' + appt.seriesId });
      targets = evs.map(e => ({ eventId: e.id, therCal: propsOf(e).therCal }));
    }
    for (const t of targets) {
      if (t.therCal) await G.deleteEvent(t.therCal, t.eventId);
      await G.deleteEvent(roomCal, t.eventId);
    }
    return targets.length;
  }

  /* ---------- terapeuta ---------- */
  async function therapistAgenda(G, calId, fromDate, days) {
    const min = toISO(fromDate, '00:00');
    const max = localISO(msOf(min) + days * DAY);
    const evs = await G.listEvents(calId, min, max);
    return evs.filter(e => e.start && e.start.dateTime).map(e => ({
      start: e.start.dateTime, end: e.end.dateTime, title: e.summary || '', room: e.location || ''
    }));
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
    TZ, ROOMS, PROFILES, PROFILE_LABEL, PAC_HEADERS, EQP_HEADERS,
    uuid, sha256Hex, normEmail, toISO, msOf, localParts, localISO, today, addDays, dayRange, overlaps,
    patientLabel, defaultRoomFor, makeGoogle, listStaff, detectRole, saveStaff, deactivateStaff, setupClinic,
    listPatients, savePatient, listDay, bookSeries, cancelAppointment, therapistAgenda, roomAvailability
  };
  root.LM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
