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
    'pagamento', 'carteirinha', 'validade_carteirinha', 'pacote_sessoes', 'pacote_inicio', 'email1', 'email2', 'aceita_email',
    'anam_pedido', 'anam_pedido_por', 'anam_link', 'anam_enviado', 'anam_respondida', 'resp_cpf', 'resp_endereco', 'resp_fin',
    'resp_cep', 'resp_rua', 'resp_numero', 'resp_compl', 'resp_bairro', 'resp_cidade', 'resp_uf', 'cad_codigo', 'cad_pedido', 'cad_recebida'];
  const ANR_HEADERS = ['id', 'paciente_id', 'paciente_nome', 'nascimento', 'pedido_em', 'respondido_em', 'dados', 'encaminhado'];
  const EQP_HEADERS = ['email', 'nome', 'perfil', 'especialidade', 'atende', 'calendario_id', 'ativo', 'evolucao_id', 'registro', 'telefone', 'repasse'];
  const EVO_HEADERS = ['id', 'tipo', 'referente_a', 'appt_id', 'data_atendimento', 'inicio', 'fim', 'sala', 'paciente_id', 'paciente_nome', 'nascimento',
    'presenca', 'intervencao', 'como_chegou', 'como_saiu', 'evolucao', 'autor_email', 'autor_nome', 'criado_em'];
  const PAGAMENTO = { particular: 'Particular', plano: 'Plano de saúde', pacote: 'Pacote' };
  const ESTADOS = ['Bem', 'Tranquila', 'Agitada', 'Chorosa', 'Sonolenta', 'Resistente', 'Outro'];
  const col = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const ANR_COL = col(ANR_HEADERS.length);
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
      /* Só escreve se faltar ou mudar: o Google limita quantas vezes dá pra compartilhar agenda por hora. */
      shareCalendar: async (calId, email, role) => {
        let cur = null;
        try { cur = await req('GET', `${CAL}/calendars/${enc(calId)}/acl/${enc('user:' + email)}`); }
        catch (e) { if (e.status !== 404) throw e; }
        if (cur && cur.role === role) return 'ok';
        if (cur) { await req('PATCH', `${CAL}/calendars/${enc(calId)}/acl/${enc('user:' + email)}?sendNotifications=false`, { role }); return 'changed'; }
        try { await req('POST', `${CAL}/calendars/${enc(calId)}/acl?sendNotifications=false`, { role, scope: { type: 'user', value: email } }); }
        catch (e) { if (e.status !== 409) throw e; await req('PATCH', `${CAL}/calendars/${enc(calId)}/acl/${enc('user:' + email)}?sendNotifications=false`, { role }); }
        return 'added';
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
      /* Grava linhas novas logo abaixo da última linha com algo na coluna A.
         Não usa o "append" do Google: ele adivinha onde a tabela começa e, se alguém mexeu na planilha à mão,
         pode gravar deslocado pro lado (o sistema não acha). Aqui a linha vai sempre na coluna A, e confere depois. */
      appendValues: async (id, range, values) => {
        const tab = range.slice(0, range.indexOf('!')), last = range.split(':').pop().replace(/[0-9]/g, '');
        const get = async r => ((await req('GET', `${SHEETS}/${id}/values/${enc(r)}?valueRenderOption=UNFORMATTED_VALUE`)).values || []);
        const vazio = rows => !rows.some(r => (r || []).some(c => String(c == null ? '' : c).trim()));
        const put = async (r) => {
          try { return await req('PUT', `${SHEETS}/${id}/values/${enc(r)}?valueInputOption=RAW`, { values }); }
          catch (e) {
            if (e.status !== 400 || !/grid|limit|exceed/i.test(e.message || '')) throw e;
            const meta = await req('GET', `${SHEETS}/${id}?fields=${enc('sheets.properties(sheetId,title)')}`);
            const sh = (meta.sheets || []).find(x => x.properties.title === tab);
            await req('POST', `${SHEETS}/${id}:batchUpdate`, { requests: [{ appendDimension: { sheetId: sh.properties.sheetId || 0, dimension: 'ROWS', length: 500 } }] });
            return req('PUT', `${SHEETS}/${id}/values/${enc(r)}?valueInputOption=RAW`, { values });
          }
        };
        let start = (await get(`${tab}!A:A`)).length + 1;
        for (let t = 0; t < 30; t++, start++) {
          const end = start + values.length - 1, alvo = `${tab}!A${start}:${last}${end}`;
          if (!vazio(await get(alvo))) continue;   // linha ocupada (sobra de edição manual ou gravação ao mesmo tempo): tenta a de baixo
          await put(alvo);
          const chk = await get(`${tab}!A${start}:A${end}`);
          if (values.every((v, i) => String((chk[i] || [])[0] == null ? '' : chk[i][0]) === String(v[0]))) return { updates: { updatedRange: alvo } };
        }
        throw new Error('Não consegui gravar na planilha. Tente de novo em alguns segundos.');
      },
      updateValues: (id, range, values) =>
        req('PUT', `${SHEETS}/${id}/values/${enc(range)}?valueInputOption=RAW`, { values }),
      sheetMeta: id => req('GET', `${SHEETS}/${id}?fields=${enc('sheets(properties(sheetId,title),protectedRanges(protectedRangeId,description,range,editors))')}`),
      sheetsBatch: (id, requests) => req('POST', `${SHEETS}/${id}:batchUpdate`, { requests }),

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
        evoId: o.evolucao_id, registro: o.registro || '', telefone: o.telefone || '', semRepasse: o.repasse === 'não', ativo: yes(o.ativo) || o.ativo === '', _row: o._row };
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
    if (admin && cfg.ANAM_ID) g.push({ kind: 'sheet', id: cfg.ANAM_ID, role: 'writer', label: 'anamneses dos responsáveis' });
    if (cfg.REC_ID) g.push({ kind: 'sheet', id: cfg.REC_ID, role: 'writer', label: 'recebimentos' });
    if ((admin || person.perfil === 'gerente') && cfg.FIN_ID) g.push({ kind: 'sheet', id: cfg.FIN_ID, role: 'writer', label: 'financeiro' });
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
    atende: p.atende ? 'sim' : 'não', calendario_id: p.calId || '', ativo: p.ativo === false ? 'não' : 'sim', evolucao_id: p.evoId || '', registro: p.registro || '', telefone: p.telefone || '', repasse: p.semRepasse ? 'não' : '' });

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
    if (cfg.ANAM_ID === undefined || cfg.REC_ID === undefined) { const ci = await getClinicInfo(G, cfg); cfg.ANAM_ID = ci.anamId || ''; cfg.REC_ID = ci.recId || ''; cfg.FIN_ID = ci.finId || ''; }
    const email = String(input.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
    if (!PROFILES.includes(input.perfil)) throw new Error('Escolha o perfil.');
    if (!String(input.nome || '').trim()) throw new Error('Informe o nome.');
    if (isOwner(cfg, email)) throw new Error('A conta da clínica não pode ser alterada por aqui.');
    const existing = staff.find(s => normEmail(s.email) === normEmail(email));
    if (existing && normEmail(email) === normEmail(who) && existing.perfil !== input.perfil) throw new Error('Você não pode mudar o seu próprio perfil. Peça a outro administrador.');
    const atende = input.perfil === 'terapeuta' ? true : !!input.atende;
    const fone = phoneProblem(input.telefone);
    if (fone) throw new Error(fone);
    await ensureHeaders(G, cfg, 'Equipe', EQP_HEADERS);
    const person = { email, nome: input.nome.trim(), perfil: input.perfil, especialidade: (input.especialidade || '').trim(), registro: String(input.registro || '').trim(), telefone: String(input.telefone || '').trim(), atende,
      semRepasse: input.semRepasse === undefined ? !!(existing && existing.semRepasse) : !!input.semRepasse,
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
    if ((existing && existing.perfil === 'admin') !== (person.perfil === 'admin')) {   // virou ou deixou de ser admin: atualiza quem edita a aba Equipe
      try { await protectEquipe(G, cfg, everyone); } catch (e) { failed.push({ email, grant: { kind: 'sheet', id: cfg.SHEET_ID, label: 'proteção da aba Equipe' }, error: e.message }); }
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
    if (p.perfil === 'admin') { try { await protectEquipe(G, cfg, staff.map(s => s === p ? Object.assign({}, p, { ativo: false }) : s)); } catch (e) { /* refeito no próximo Sincronizar */ } }
    return { failed };
  }

  /* Troca o e-mail de quem já está na equipe, sem perder nada: mesma agenda, mesma planilha de evoluções.
     Passa os acessos pro e-mail novo, tira do antigo e atualiza as sessões e os lançamentos que guardam o e-mail. */
  async function changeStaffEmail(G, cfg, oldEmail, newEmail, who, say) {
    say = say || (() => {});
    const staff = await listStaff(G, cfg);
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem trocar e-mail.');
    if (cfg.ANAM_ID === undefined || cfg.REC_ID === undefined) { const ci = await getClinicInfo(G, cfg); cfg.ANAM_ID = ci.anamId || ''; cfg.REC_ID = ci.recId || ''; cfg.FIN_ID = ci.finId || ''; }
    const de = normEmail(oldEmail), para = String(newEmail || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(para)) throw new Error('E-mail novo inválido.');
    if (de === para) throw new Error('O e-mail novo é igual ao atual.');
    if (isOwner(cfg, de) || isOwner(cfg, para)) throw new Error('A conta da clínica não pode ser usada aqui.');
    if (de === normEmail(who)) throw new Error('Você não pode trocar o seu próprio e-mail. Peça a outro administrador.');
    const p = staff.find(x => normEmail(x.email) === de);
    if (!p) throw new Error('Pessoa não encontrada.');
    if (staff.some(x => normEmail(x.email) === para)) throw new Error('Esse e-mail já está na equipe.');
    const novo = Object.assign({}, p, { email: para });
    const staff2 = staff.map(x => x === p ? novo : x);
    let failed = [];
    say('Liberando os acessos pro e-mail novo');
    failed = failed.concat(await applyGrants(G, cfg, para, grantsFor(novo, staff2, cfg)));
    say('Gravando o e-mail novo na equipe');
    await G.updateValues(cfg.SHEET_ID, `Equipe!A${p._row}:${EQP_COL}${p._row}`, [staffRow(novo)]);
    if (p.atende && p.calId) {
      say('Atualizando o diretório');
      await ensureDirectory(G, cfg, novo);
      try { const h = await sha256Hex(de); for (const f of (await G.searchEvents(cfg.DIRECTORY, h)).filter(x => x.summary === h)) await G.deleteEvent(cfg.DIRECTORY, f.id); } catch (e) { /* segue */ }
      say('Atualizando as sessões dela');
      /* as sessões dela estão na agenda dela (cópias) e na da sala (onde fica quem atende) */
      const ini = toISO(addDays(today(), -400), '00:00'), fim = toISO(addDays(today(), 400), '00:00');
      const meus = new Set((await G.listEvents(p.calId, ini, fim, { privateExtendedProperty: 'lm=1' })).filter(e => e.status !== 'cancelled').map(e => e.id));
      for (const r of ROOMS) {
        if (!meus.size) break;
        const evs = await G.listEvents(cfg.ROOMS[r.key], ini, fim, { privateExtendedProperty: 'lm=1' });
        for (const e of evs) {
          if (e.status === 'cancelled' || !meus.has(e.id)) continue;
          const pr = propsOf(e), fix = {};
          if (pr.ther) {
            let arr; try { arr = JSON.parse(pr.ther); } catch (x) { arr = null; }
            if (arr && arr.some(t => normEmail(t.e) === de)) fix.ther = JSON.stringify(arr.map(t => normEmail(t.e) === de ? Object.assign({}, t, { e: para }) : t));
          }
          if (normEmail(pr.therapistEmail || '') === de) fix.therapistEmail = para;
          if (!Object.keys(fix).length) continue;
          try { await G.patchEvent(cfg.ROOMS[r.key], e.id, { extendedProperties: { private: fix } }); }
          catch (x) { failed.push({ email: para, grant: { kind: 'cal', id: cfg.ROOMS[r.key], label: 'sessão de ' + String((e.start || {}).dateTime || '').slice(0, 10) }, error: x.message }); }
        }
      }
    }
    /* lançamentos que guardam o e-mail do profissional (pacotes e repasses pagos) */
    const trocaCol = async (id, tab, headers) => {
      if (!id) return;
      const rows = await G.getValues(id, `${tab}!A1:${col(headers.length)}`).catch(() => []);
      const ci = (rows[0] || []).indexOf('prof_email'); if (ci < 0) return;
      for (let i = 1; i < rows.length; i++) if (normEmail(rows[i][ci] || '') === de) await G.updateValues(id, `${tab}!${col(ci + 1)}${i + 1}`, [[para]]);
    };
    say('Atualizando os lançamentos');
    try { await trocaCol(cfg.REC_ID, 'Recebimentos', REC_HEADERS); } catch (e) { failed.push({ email: para, grant: { kind: 'sheet', id: cfg.REC_ID, label: 'recebimentos' }, error: e.message }); }
    try { await trocaCol(cfg.FIN_ID, 'Pagos', PAGO_HEADERS); } catch (e) { failed.push({ email: para, grant: { kind: 'sheet', id: cfg.FIN_ID, label: 'repasses pagos' }, error: e.message }); }
    say('Tirando o acesso do e-mail antigo');
    failed = failed.concat(await revokeDiff(G, cfg, de, grantsFor(p, staff, cfg), []));
    if (p.perfil === 'admin') { try { await protectEquipe(G, cfg, staff2); } catch (e) { /* refeito no próximo Sincronizar */ } }
    return { failed, person: novo };
  }

  /* Planilha das anamneses que o responsável preenche pelo link. Só a conta da clínica cria (o robô roda nela). */
  async function ensureAnamSheet(G, cfg, who, staff, say) {
    const info = await getClinicInfo(G, cfg);
    if (info.anamId) { cfg.ANAM_ID = info.anamId; return info.anamId; }
    if (!isOwner(cfg, who)) return '';
    (say || (() => {}))('Criando a planilha de anamneses dos responsáveis');
    const sh = await G.createSpreadsheet('LivreMente · Anamneses dos responsáveis (não apagar)', ['Anamneses']);
    await G.updateValues(sh.spreadsheetId, `Anamneses!A1:${ANR_COL}1`, [ANR_HEADERS]);
    await saveClinicInfo(G, cfg, Object.assign({}, info, { anamId: sh.spreadsheetId }), who, staff);
    cfg.ANAM_ID = sh.spreadsheetId;
    return sh.spreadsheetId;
  }

  /* Reaplica tudo: cria o que falta e confere todos os compartilhamentos. */
  async function syncAccess(G, cfg, who, onStep) {
    const say = onStep || (() => {});
    await ensureHeaders(G, cfg, 'Equipe', EQP_HEADERS);
    let staff = await listStaff(G, cfg);
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem fazer isso.');
    let failed = [];
    await ensureAnamSheet(G, cfg, who, staff, say);
    await ensureFinance(G, cfg, who, staff, say);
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
    say('Protegendo a lista da equipe');
    try { await protectEquipe(G, cfg, staff); }
    catch (e) { failed.push({ email: who, grant: { kind: 'sheet', id: cfg.SHEET_ID, label: 'proteção da aba Equipe' }, error: e.message }); }
    return { failed };
  }

  /* A aba Equipe guarda o perfil de cada um. Recepção e gerente editam a planilha (pacientes),
     mas só administradores e a conta da clínica podem mexer nessa aba. */
  async function protectEquipe(G, cfg, staff) {
    const meta = await G.sheetMeta(cfg.SHEET_ID);
    const aba = (meta.sheets || []).find(x => x.properties && x.properties.title === 'Equipe');
    if (!aba) throw new Error('Aba Equipe não encontrada.');
    const users = [...new Set(staff.filter(x => x.ativo && x.perfil === 'admin').map(x => normEmail(x.email)).concat(cfg.CLINIC_ACCOUNT ? [normEmail(cfg.CLINIC_ACCOUNT)] : []))];
    const old = (aba.protectedRanges || []).find(r => r.description === 'lm-equipe');
    const pr = { range: { sheetId: aba.properties.sheetId }, description: 'lm-equipe', warningOnly: false, editors: { users } };
    if (old) {
      const atual = ((old.editors || {}).users || []).map(normEmail).sort().join(',');
      if (atual === users.slice().sort().join(',')) return false;
      await G.sheetsBatch(cfg.SHEET_ID, [{ updateProtectedRange: { protectedRange: Object.assign({ protectedRangeId: old.protectedRangeId }, pr), fields: 'editors,warningOnly' } }]);
    } else await G.sheetsBatch(cfg.SHEET_ID, [{ addProtectedRange: { protectedRange: pr } }]);
    return true;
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
  /* CPF: confere os dois dígitos verificadores */
  function cpfOk(v) {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
  }
  const fmtCpf = v => { const d = String(v || '').replace(/\D/g, ''); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : v; };
  function normPatient(p) {
    if (!PAGAMENTO[p.pagamento]) p.pagamento = p.convenio ? 'plano' : 'particular';
    return p;
  }
  async function listPatients(G, cfg) {
    const rows = await G.getValues(cfg.SHEET_ID, `Pacientes!A2:${PAC_COL}`);
    return rows.map((r, i) => normPatient(toObj(PAC_HEADERS, r, i + 2))).filter(p => p.id).sort(byName);
  }

  /* Endereço por partes (CEP, rua, número...). A linha completa vai em resp_endereco, que é o que o contador lê.
     Cadastro antigo, só com a linha de texto, continua valendo até alguém preencher pelo CEP. */
  function endereco(input) {
    const t = v => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const cepD = String(input.resp_cep || '').replace(/\D/g, '');
    const e = { cep: '', rua: t(input.resp_rua), numero: t(input.resp_numero).slice(0, 20), compl: t(input.resp_compl).slice(0, 60), bairro: t(input.resp_bairro), cidade: t(input.resp_cidade), uf: t(input.resp_uf).toUpperCase().slice(0, 2) };
    if (cepD && cepD.length !== 8) throw new Error('O CEP tem 8 números. Confira.');
    if (e.uf && !/^[A-Z]{2}$/.test(e.uf)) throw new Error('A UF tem 2 letras. Ex.: RJ.');
    e.cep = cepD ? cepD.slice(0, 5) + '-' + cepD.slice(5) : '';
    const partes = e.rua || e.numero || e.bairro || e.cidade || e.cep;
    if (!partes) return Object.assign(e, { linha: t(input.resp_endereco_antigo) });
    if (!e.rua) throw new Error('Preencha a rua do endereço (ou apague o endereço todo).');
    if (!e.numero) throw new Error('Preencha o número do endereço. Sem número, escreva s/n.');
    e.linha = [[e.rua, e.numero].join(', ') + (e.compl ? ' - ' + e.compl : ''), e.bairro, [e.cidade, e.uf].filter(Boolean).join('/'), e.cep ? 'CEP ' + e.cep : ''].filter(Boolean).join(' - ');
    return e;
  }
  async function buscaCep(cep, fetchFn) {
    const d = String(cep || '').replace(/\D/g, '');
    if (d.length !== 8) throw new Error('O CEP tem 8 números.');
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), 7000) : null;
    let j;
    try { const r = await (fetchFn || fetch)('https://viacep.com.br/ws/' + d + '/json/', ctl ? { signal: ctl.signal } : {}); if (!r.ok) throw new Error(); j = await r.json(); }
    catch (e) { throw new Error('Não consegui buscar o CEP agora. Preencha o endereço na mão.'); }
    finally { if (tm) clearTimeout(tm); }
    if (!j || j.erro) throw new Error('CEP não encontrado. Confira os números ou preencha na mão.');
    return { rua: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '', compl: j.complemento || '' };
  }

  /* Importação de responsáveis financeiros (arquivo CSV com ;). Só preenche o que está vazio; o que já existe e é diferente vira aviso ou conflito. */
  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function lerCsvResp(texto) {
    const linhas = String(texto || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    if (linhas.length < 2) throw new Error('O arquivo está vazio.');
    const sep = linhas[0].includes(';') ? ';' : ',';
    const cel = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); };
    const head = cel(linhas[0]).map(semAcento);
    const idx = k => head.findIndex(h => h === k);
    if (idx('nome') < 0 || idx('cpf') < 0) throw new Error('O arquivo precisa das colunas nome e cpf.');
    return linhas.slice(1).map(l => { const v = cel(l), g = k => (idx(k) >= 0 ? v[idx(k)] || '' : ''); return { nome: g('nome'), cpf: g('cpf'), cep: g('cep'), rua: g('rua'), numero: g('numero'), compl: g('complemento'), bairro: g('bairro'), cidade: g('cidade'), uf: g('uf'), telefone: g('telefone'), email: g('email') }; }).filter(r => r.nome);
  }
  function achaPaciente(patients, r) {
    const cpf = String(r.cpf || '').replace(/\D/g, ''), n = semAcento(r.nome);
    return patients.find(p => cpf && String(p.resp_cpf || '').replace(/\D/g, '') === cpf) || patients.find(p => n && (semAcento(p.resp_fin) === n || semAcento(p.responsavel) === n)) || null;
  }
  function mesclaResponsavel(p, r) {
    const conflitos = [], avisos = [], dig = v => String(v || '').replace(/\D/g, '');
    if (!cpfOk(r.cpf)) conflitos.push('CPF do arquivo não confere.');
    if (p.resp_cpf && dig(p.resp_cpf) !== dig(r.cpf)) conflitos.push('O cadastro já tem outro CPF: ' + p.resp_cpf + '.');
    const igual = semAcento(r.nome) === semAcento(p.responsavel);
    if (p.resp_fin && semAcento(p.resp_fin) !== semAcento(r.nome)) conflitos.push('O cadastro já tem outro responsável financeiro: ' + p.resp_fin + '.');
    const input = Object.assign({}, p, {
      _row: p._row, _version: p.atualizado_em, ativo: p.ativo !== 'não', aceita_email: p.aceita_email,
      responsavel: p.responsavel || r.nome, fin_mesmo: (igual || !p.responsavel) ? '1' : '', resp_fin: (igual || !p.responsavel) ? '' : r.nome,
      resp_cpf: r.cpf, resp_cep: r.cep, resp_rua: r.rua, resp_numero: r.numero, resp_compl: r.compl, resp_bairro: r.bairro, resp_cidade: r.cidade, resp_uf: r.uf, resp_endereco_antigo: ''
    });
    let novo = ''; try { novo = endereco(input).linha; } catch (e) { conflitos.push(e.message); }
    if (p.resp_rua || p.resp_endereco) { if (semAcento(novo) !== semAcento(p.resp_endereco)) avisos.push('Endereço trocado. Antes: ' + (p.resp_endereco || '-') + '.'); }
    if (r.telefone) { if (!p.telefone) input.telefone = r.telefone; else if (dig(p.telefone).slice(-9) !== dig(r.telefone).slice(-9)) avisos.push('Telefone mantido (' + p.telefone + '). O do arquivo é ' + r.telefone + '.'); }
    if (r.email) { const e = r.email.trim().toLowerCase(); if (!p.email1) { input.email1 = e; avisos.push('E-mail preenchido. Nada é enviado até marcar o aceite.'); } else if (p.email1 !== e && p.email2 !== e) avisos.push('E-mail mantido (' + p.email1 + ').'); }
    if (!igual && p.responsavel) avisos.push('Vai como responsável financeiro (o responsável de contato continua ' + p.responsavel + ').');
    return { input, conflitos, avisos };
  }

  /* ---------- Ficha de cadastro pelo link ----------
     A equipe gera um código aleatório e grava no cadastro. A família abre c.html?c=CÓDIGO, o robô confere o código
     e guarda as respostas na aba Fichas. Nada entra no cadastro sem alguém da equipe conferir e aplicar. */
  const FIC_HEADERS = ['id', 'paciente_id', 'paciente_nome', 'pedido_em', 'recebido_em', 'dados', 'situacao', 'conferido_por', 'conferido_em'];
  const FIC_COL = col(FIC_HEADERS.length), FICHA_DIAS = 15;
  function codigoFicha() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', b = new Uint8Array(16);
    (globalThis.crypto || require('crypto').webcrypto).getRandomValues(b);
    return Array.from(b, x => abc[x % abc.length]).join('');
  }
  async function pedirFicha(G, cfg, patient) {
    await ensureHeaders(G, cfg, 'Pacientes', PAC_HEADERS);
    const cur = toObj(PAC_HEADERS, (await G.getValues(cfg.SHEET_ID, `Pacientes!A${patient._row}:${PAC_COL}${patient._row}`))[0] || []);
    if (cur.id !== patient.id) throw new Error('O cadastro mudou enquanto você olhava. Feche e abra de novo.');
    const codigo = codigoFicha(), now = new Date(Date.now()).toISOString();
    await G.updateValues(cfg.SHEET_ID, `Pacientes!${pacCol('cad_codigo')}${patient._row}:${pacCol('cad_pedido')}${patient._row}`, [[codigo, now]]);
    Object.assign(patient, { cad_codigo: codigo, cad_pedido: now });
    return codigo;
  }
  /* Tira o link do ar. O que já foi conferido continua no cadastro. */
  async function cancelaFicha(G, cfg, patient) {
    const cur = toObj(PAC_HEADERS, (await G.getValues(cfg.SHEET_ID, `Pacientes!A${patient._row}:${PAC_COL}${patient._row}`))[0] || []);
    if (cur.id !== patient.id) throw new Error('O cadastro mudou enquanto você olhava. Feche e abra de novo.');
    await G.updateValues(cfg.SHEET_ID, `Pacientes!${pacCol('cad_codigo')}${patient._row}:${pacCol('cad_pedido')}${patient._row}`, [['', '']]);
    Object.assign(patient, { cad_codigo: '', cad_pedido: '' });
  }
  function fichaStatus(p) {
    const ped = Date.parse(p.cad_pedido || ''), rc = /^recepcao (.+)$/.exec(p.cad_recebida || ''), rec = rc ? NaN : Date.parse(p.cad_recebida || '');
    if (!isNaN(rec) && (isNaN(ped) || rec >= ped)) return { st: 'recebida', em: p.cad_recebida };
    if (isNaN(ped) || !p.cad_codigo) return { st: 'nenhum' };
    if (rc && Date.parse(rc[1]) >= ped) return { st: 'recepcao', em: rc[1], codigo: p.cad_codigo, resolvido: Date.parse(p.atualizado_em || '') > Date.parse(rc[1]) };
    if (Date.now() - ped > FICHA_DIAS * DAY) return { st: 'vencido', em: p.cad_pedido };
    return { st: 'enviado', em: p.cad_pedido, codigo: p.cad_codigo };
  }
  async function listFichas(G, cfg, patientId) {
    let rows = [];
    try { rows = await G.getValues(cfg.SHEET_ID, `Fichas!A2:${FIC_COL}`); } catch (e) { if (/unable to parse range|bad range|not found/i.test(String(e && e.message))) return []; throw e; }
    return rows.map((r, i) => toObj(FIC_HEADERS, r, i + 2)).filter(r => r.id && (!patientId || r.paciente_id === patientId))
      .map(r => { let d = {}; try { d = JSON.parse(r.dados || '{}'); } catch (e) { /* */ } return Object.assign(r, { d }); })
      .sort((a, b) => String(b.recebido_em).localeCompare(String(a.recebido_em)));
  }
  const FICHA_CAMPOS = [['nome', 'Nome da criança'], ['nascimento', 'Nascimento'], ['responsavel', 'Responsável'], ['telefone', 'WhatsApp'], ['email1', 'E-mail 1'], ['email2', 'E-mail 2'],
    ['aceita_email', 'Aceita e-mails'], ['resp_fin', 'Responsável financeiro'], ['resp_cpf', 'CPF'], ['resp_cep', 'CEP'], ['resp_rua', 'Rua'], ['resp_numero', 'Número'], ['resp_compl', 'Complemento'],
    ['resp_bairro', 'Bairro'], ['resp_cidade', 'Cidade'], ['resp_uf', 'UF']];
  /* O que a ficha muda no cadastro. Campo em branco na ficha não apaga o que já existe (menos complemento e e-mail 2, que a família pode tirar). */
  function fichaInput(p, d) {
    const v = k => String(d[k] == null ? '' : d[k]).trim();
    const pega = k => v(k) || p[k] || '';
    const mesmo = v('fin_mesmo') === '1';
    const input = Object.assign({}, p, {
      _row: p._row, _version: p.atualizado_em, ativo: p.ativo !== 'não',
      nome: pega('nome'), nascimento: pega('nascimento'), responsavel: pega('responsavel'), telefone: pega('telefone'), email1: pega('email1'), email2: v('email2'),
      aceita_email: v('aceita_email') === '1' ? 'sim' : '', fin_mesmo: mesmo ? '1' : '', resp_fin: mesmo ? '' : pega('resp_fin'), resp_cpf: pega('resp_cpf'),
      resp_cep: pega('resp_cep'), resp_rua: pega('resp_rua'), resp_numero: pega('resp_numero'), resp_compl: v('resp_compl'), resp_bairro: pega('resp_bairro'), resp_cidade: pega('resp_cidade'), resp_uf: pega('resp_uf'),
      resp_endereco_antigo: p.resp_rua ? '' : (p.resp_endereco || '')
    });
    if (input.email2.toLowerCase() === String(input.email1).trim().toLowerCase()) input.email2 = '';
    if (input.email2 && !input.email1) { input.email1 = input.email2; input.email2 = ''; }
    return input;
  }
  function fichaDiff(p, d) {
    const n = fichaInput(p, d), fmt = (k, x) => k === 'aceita_email' ? (x === 'sim' ? 'Sim' : 'Não') : k === 'nascimento' ? String(x || '').split('-').reverse().join('/') : String(x || '');
    const norm = (k, x) => k === 'resp_cpf' || k === 'telefone' || k === 'resp_cep' ? String(x || '').replace(/\D/g, '') : String(x || '').trim().toLowerCase();
    return FICHA_CAMPOS.map(([k, l]) => ({ k, l, antes: fmt(k, p[k]), depois: fmt(k, n[k]), muda: norm(k, p[k]) !== norm(k, n[k]) }));
  }
  async function aplicaFicha(G, cfg, p, ficha, who) {
    const rec = await savePatient(G, cfg, fichaInput(p, ficha.d), who);
    await marcaFicha(G, cfg, ficha, 'aplicada', who);
    return rec;
  }
  async function marcaFicha(G, cfg, ficha, situacao, who) {
    const a = FIC_HEADERS.indexOf('situacao') + 1;
    await G.updateValues(cfg.SHEET_ID, `Fichas!${col(a)}${ficha._row}:${col(a + 2)}${ficha._row}`, [[situacao, who, new Date(Date.now()).toISOString()]]);
    ficha.situacao = situacao;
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
    const email1 = mail(input.email1), email2 = mail(input.email2) === email1 ? '' : mail(input.email2);   // repetido: fica um só
    if (email1 && !okMail(email1)) throw new Error('O e-mail 1 não parece certo. Confira.');
    if (email2 && !okMail(email2)) throw new Error('O e-mail 2 não parece certo. Confira.');
    if (email2 && !email1) throw new Error('Preencha o e-mail 1 antes do 2.');
    const aceita = (email1 || email2) && (input.aceita_email === true || input.aceita_email === '1' || input.aceita_email === 'sim');
    // e-mail sem o aceite: fica guardado, mas o robô não manda nada (só manda pra quem aceitou)
    const fone = phoneProblem(input.telefone);
    if (fone) throw new Error(fone);
    const cpf = String(input.resp_cpf || '').replace(/\D/g, '');
    if (cpf && !cpfOk(cpf)) throw new Error('O CPF do responsável não confere. Confira os números.');
    const end = endereco(input);
    const base = {
      resp_cpf: cpf ? fmtCpf(cpf) : '', resp_endereco: end.linha, resp_cep: end.cep, resp_rua: end.rua, resp_numero: end.numero, resp_compl: end.compl, resp_bairro: end.bairro, resp_cidade: end.cidade, resp_uf: end.uf, resp_fin: input.fin_mesmo === '1' ? '' : t(input.resp_fin),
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
    if (input.acertaAgenda || rec.nome !== curObj.nome || rec.nascimento !== curObj.nascimento) {
      try { rec._agenda = await atualizaAgendaPaciente(G, cfg, rec); } catch (e) { rec._agenda = { erro: e.message }; }
    }
    return rec;
  }

  /* Nome e nascimento vão copiados pra cada sessão (a terapeuta não lê o cadastro). Quando o cadastro muda,
     acerta as sessões da sala e as cópias na agenda de quem atende. Só mexe no que está diferente, então pode rodar de novo. */
  async function atualizaAgendaPaciente(G, cfg, p) {
    const from = localISO(Date.now() - 800 * DAY), to = localISO(Date.now() + 800 * DAY);
    const nasc = p.nascimento || '', r = { sessoes: 0, falhas: 0 };
    for (const room of ROOMS) {
      const evs = await G.listEvents(cfg.ROOMS[room.key], from, to, { privateExtendedProperty: 'patientId=' + p.id });
      for (const e of evs.filter(x => x.status !== 'cancelled' && x.start && x.start.dateTime)) {
        const pr = propsOf(e);
        if (pr.patientName === p.nome && (pr.nasc || '') === nasc && pr.nascOk === '1') continue;
        r.sessoes++;
        const antigo = pr.patientName || '', resumo = String(e.summary || '');
        const sum = antigo && antigo !== p.nome && resumo.startsWith(antigo) ? p.nome + resumo.slice(antigo.length) : null;
        let ther = []; try { ther = JSON.parse(pr.ther || '[]'); } catch (x) { /* segue */ }
        let ok = true;
        for (const t of ther.filter(x => x && x.c)) {
          try {
            await G.patchEvent(t.c, e.id, Object.assign({ extendedProperties: { private: { patientName: p.nome, nascimento: nasc } } }, antigo !== p.nome ? { summary: patientLabel(p.nome) } : {}));
          } catch (x) { if (!/404|410|not ?found|deleted/i.test(String(x && x.message))) ok = false; }
        }
        try { await G.patchEvent(cfg.ROOMS[room.key], e.id, Object.assign({ extendedProperties: { private: { patientName: p.nome, nasc, nascOk: ok ? '1' : '' } } }, sum ? { summary: sum } : {})); }
        catch (x) { ok = false; }
        if (!ok) r.falhas++;
      }
    }
    return r;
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

  /* ---------- pagamento de cada sessão: avulsa, pacote ou sem pagamento ----------
     Pacote = N sessões com um profissional, a partir da sessão em que começa (pode passar de um mês pro outro).
     Sessão paga avulsa fica fora. Falta justificada e cancelada (plano) não gastam sessão: viram reposição.
     Pacote antigo (lançado por mês, sem início) começa no dia 1 daquele mês. */
  function pacoteInicio(r) { return r.inicio || ((r.referencia || '').length === 7 ? r.referencia + '-01' : String(r.referencia || '').slice(0, 10)); }
  function coverage(sessions, receipts, patient, now) {
    now = now || Date.now();
    const out = {}, avulsa = new Set(receipts.filter(r => r.tipo === 'sessao').map(r => r.referencia));
    const mine = sessions.filter(s => s.patientId === patient.id).sort((a, b) => msOf(a.start) - msOf(b.start));
    mine.forEach(s => { if (avulsa.has(s.ref) || s.pago) out[s.ref] = { kind: 'avulsa', rec: receipts.find(r => r.tipo === 'sessao' && r.referencia === s.ref) || null }; });
    const pacs = receipts.filter(r => r.tipo === 'pacote').map(r => Object.assign({}, r, { _ini: pacoteInicio(r) })).sort((a, b) => (a._ini + a.lancado_em).localeCompare(b._ini + b.lancado_em));
    const packs = pacs.map(r => {
      const total = Number(r.sessoes) || Number(patient.pacote_sessoes) || 4;
      const itens = [];
      for (const s of mine) {
        if (itens.length >= total) break;
        if (out[s.ref] || s.start.slice(0, 10) < r._ini) continue;
        if (r.prof_email && !s.therapists.some(t => normEmail(t.email) === normEmail(r.prof_email))) continue;
        if (s.servico && r.area && s.servico !== r.area) continue;   // avaliação não gasta pacote de terapia
        const st = sessionStatus(s, now);
        if (st === 'justificada' || st === 'cancelada') continue;
        itens.push(s); out[s.ref] = { kind: 'pacote', rec: r, n: itens.length, total };
      }
      const feitas = itens.filter(s => sessionStatus(s, now) !== 'futura').length;
      return { rec: r, inicio: r._ini, prof_email: r.prof_email || '', prof_nome: r.prof_nome || '', total, valor: r.valor, pago: r.status === 'pago',
        sessoes: itens, feitas, marcadas: itens.length - feitas, faltam: total - itens.length, fim: itens.length === total ? itens[itens.length - 1].start.slice(0, 10) : '' };
    });
    return { bySession: out, packs };
  }
  /* Sessões de um paciente (todas as salas) num período. */
  async function patientSessions(G, cfg, patientId, from, to) {
    const min = toISO(from, '00:00'), max = toISO(addDays(to, 1), '00:00'), out = [];
    await Promise.all(ROOMS.map(async r => {
      const evs = await G.listEvents(cfg.ROOMS[r.key], min, max, { privateExtendedProperty: 'patientId=' + patientId });
      evs.forEach(e => { if (e.start && e.start.dateTime && e.status !== 'cancelled' && propsOf(e).lm === '1') out.push(sessionOf(r.key, e)); });
    }));
    return out.sort((a, b) => msOf(a.start) - msOf(b.start));
  }
  /* Pacotes do paciente (últimos 4 meses) e como está cada um. */
  async function packageUsage(G, cfg, patient) {
    const from = addDays(today(), -120), to = addDays(today(), 120);
    const [sess, recs] = await Promise.all([patientSessions(G, cfg, patient.id, from, to), listReceipts(G, cfg, { patientId: patient.id }).catch(() => [])]);
    const cov = coverage(sess, recs, patient);
    const semPag = sess.filter(s => !cov.bySession[s.ref] && s.pagamento !== 'plano' && contaRepasse(sessionStatus(s)));
    return { packs: cov.packs.filter(p => !p.fim || p.fim >= addDays(today(), -45)), semPagamento: semPag, sessions: sess, coverage: cov };
  }
  /* Pagamento de uma sessão da agenda. */
  async function sessionPayment(G, cfg, appt, patient) {
    if (appt.pagamento === 'plano' || (patient && patient.pagamento === 'plano')) return { kind: 'plano' };
    const d = appt.start.slice(0, 10);
    const [sess, recs] = await Promise.all([patientSessions(G, cfg, appt.patientId, addDays(d, -120), addDays(d, 60)), listReceipts(G, cfg, { patientId: appt.patientId })]);
    const ref = appt.roomKey + '|' + appt.eventId;
    const c = coverage(sess, recs, patient || { id: appt.patientId }).bySession[ref];
    if (!c) return { kind: 'nada' };
    if (c.kind === 'avulsa') return { kind: 'avulsa', aberto: c.rec && c.rec.status === 'aberto' };
    const pk = coverage(sess, recs, patient || { id: appt.patientId }).packs.find(p => p.rec.id === c.rec.id);
    return { kind: 'pacote', n: c.n, total: c.total, aberto: c.rec.status === 'aberto', inicio: pk.inicio, fim: pk.fim, prof_nome: c.rec.prof_nome || '' };
  }

  /* ---------- agenda ---------- */
  const propsOf = e => (e.extendedProperties && e.extendedProperties.private) || {};
  function therOf(p) {
    if (p.ther) { try { return JSON.parse(p.ther).map(t => ({ email: t.e, nome: t.n, calId: t.c })); } catch (e) { /* formato antigo */ } }
    return p.therCal ? [{ email: p.therapistEmail, nome: p.therapistName, calId: p.therCal }] : [];
  }

  async function listDay(G, cfg, date, days) {
    const { min } = dayRange(date);
    const max = days > 1 ? toISO(addDays(date, days), '00:00') : dayRange(date).max;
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
            conf: CONF[p.conf] ? p.conf : '', confObs: p.confObs || '', confAt: p.confAt || '', pago: p.pago || '',
            evo: p.evo || '', falta: p.falta || '', servico: p.servico || ''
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
        pagamento: o.patient.pagamento || '', pagInfo: pagInfoOf(o.patient), createdBy: o.createdBy, servico: o.servico || ''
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
    await G.patchEvent(cfg.ROOMS[appt.roomKey], appt.eventId, { extendedProperties: { private: { conf: status || '', confBy: status ? who : '', confAt: status ? new Date(Date.now()).toISOString() : '', confObs: '' } } });
    const sem = ['nao_vem', 'cancelou', 'reagendar'].includes(status) ? '1' : '';
    for (const t of appt.therapists || []) if (t.calId) { try { await G.patchEvent(t.calId, appt.eventId, { extendedProperties: { private: { semEvo: sem } } }); } catch (e) { /* segue */ } }
    return true;
  }
  /* Link do WhatsApp com a mensagem pronta. Devolve null se o número não der pra usar. */
  /* Número pro WhatsApp. Aceita qualquer DDD; com + na frente, aceita número de outro país.
     Se tiver mais de um telefone no campo ("(21) 9... / (24) 9..."), usa o primeiro. */
  function waNumber(phone) {
    const first = String(phone || '').split(/\s*(?:\/|,|;|\bou\b|\be\b)\s*/i).find(x => /\d/.test(x)) || '';
    let d = first.replace(/\D/g, '');
    if (/^\s*\+/.test(first) && !d.startsWith('55')) return d.length >= 8 && d.length <= 15 ? d : null;
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = d.replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return (d.startsWith('55') && (d.length === 12 || d.length === 13)) ? d : null;
  }
  /* Telefone sem DDD não serve pro WhatsApp: avisa na hora de salvar. */
  function phoneProblem(phone) {
    const v = String(phone || '').trim();
    if (!v) return '';
    if (waNumber(v)) return '';
    const d = v.replace(/\D/g, '');
    if (d.length === 8 || d.length === 9) return 'Coloque o DDD no telefone. Ex.: (21) 99999-9999 ou (24) 98888-7777.';
    return 'Confira o telefone. Use o DDD e o número, ex.: (21) 99999-9999. Número de outro país: comece com + e o código do país.';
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
    if (beforeDelete) {
      try {
        /* marca na agenda que foi a equipe que pediu: o robô só avisa a família se achar essa marca */
        const ped = new Date(Date.now()).toISOString();
        for (const t of targets) await G.patchEvent(roomCal, t.eventId, { extendedProperties: { private: { avisoPed: ped } } });
        await beforeDelete(targets.map(t => appt.roomKey + '.' + t.eventId));
      } catch (e) { /* o aviso nunca impede o cancelamento */ }
    }
    for (const t of targets) {
      for (const c of t.cals) if (c) await G.deleteEvent(c, t.eventId);
      await G.deleteEvent(roomCal, t.eventId);
    }
    cancelAppointment.last = await receiptsAfterCancel(G, cfg, targets.map(t => appt.roomKey + '|' + t.eventId)).catch(() => ({ removidas: [], pagas: [] }));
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
        nascimento: p.nascimento || '', team: p.team || '', system: p.lm === '1', roomKey: p.roomKey || '', semEvo: p.semEvo === '1'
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
    const pending = ag.filter(a => a.system && a.apptId && !a.semEvo && msOf(a.start) <= now && !done.has(a.apptId)).map(a => {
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
    emailUrl: '', anamId: '', recId: '', finId: ''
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

  /* ---------- anamnese pelo link (o responsável preenche antes da consulta) ---------- */
  const pacCol = k => col(PAC_HEADERS.indexOf(k) + 1);
  async function requestAnamnese(G, cfg, patient, who) {
    await ensureHeaders(G, cfg, 'Pacientes', PAC_HEADERS);
    const cur = (await G.getValues(cfg.SHEET_ID, `Pacientes!A${patient._row}:${PAC_COL}${patient._row}`))[0] || [];
    if (toObj(PAC_HEADERS, cur).id !== patient.id) throw new Error('O cadastro mudou enquanto você olhava. Feche e abra de novo.');
    const now = new Date(Date.now()).toISOString();
    await G.updateValues(cfg.SHEET_ID, `Pacientes!${pacCol('anam_pedido')}${patient._row}:${pacCol('anam_pedido_por')}${patient._row}`, [[now, who]]);
    return now;
  }
  /* Situação do pedido, pelo que está no cadastro. */
  function anamStatus(p) {
    const ped = Date.parse(p.anam_pedido || ''), resp = Date.parse(p.anam_respondida || '');
    if (!isNaN(resp) && (isNaN(ped) || resp >= ped)) return { st: 'respondida', em: p.anam_respondida };
    if (isNaN(ped)) return { st: 'nenhum' };
    if (Date.now() - ped > ANAM_VALIDADE) return { st: 'vencido', em: p.anam_pedido };
    const env = Date.parse(String(p.anam_enviado || '').replace(/^sem-email\s*/, ''));
    const pronto = !!p.anam_link && !isNaN(env) && env >= ped;
    return { st: pronto ? 'enviado' : 'gerando', em: p.anam_pedido, link: pronto ? p.anam_link : '', email: String(p.anam_enviado || '').startsWith('sem-email') ? '' : p.anam_enviado };
  }
  const ANAM_VALIDADE = 15 * DAY;
  /* Anamnese que a família preencheu fora do sistema (formulário antigo, papel, PDF, foto): o texto é colado,
     vira perguntas e respostas sem reescrever nada, e entra como anamnese do responsável (dá pra encaminhar igual). */
  function lerAnamTexto(texto) {
    const blocos = String(texto || '').replace(/\r/g, '').split(/\n\s*\n/).map(b => b.split('\n').map(l => l.trim()).filter(Boolean)).filter(b => b.length);
    const maiusc = l => /[A-ZÀ-Ý]/.test(l) && l === l.toUpperCase() && !/[?]$/.test(l);
    const itens = []; let secao = '', preenchido = '';
    const dataBr = s => { const m = String(s).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
    blocos.forEach((b, i) => {
      let ls = b.slice();
      while (ls.length && (maiusc(ls[0]) || /^preenchid[ao] em/i.test(ls[0]))) {
        if (/^preenchid[ao] em/i.test(ls[0])) preenchido = dataBr(ls[0]) || preenchido;
        else if (itens.length || i > 0 || ls.length === 1 || !/anamnese|terapias/i.test(ls[0])) secao = ls[0];
        ls.shift();
      }
      if (!ls.length) return;
      if (i === blocos.length - 1 && ls.length === 1 && /^informa[çc][õo]es destinadas/i.test(ls[0])) return;
      if (ls.length === 1 && !/[?]$/.test(ls[0]) && itens.length) { const u = itens[itens.length - 1]; u.r = (u.r ? u.r + '\n' : '') + ls[0]; return; }
      itens.push({ s: secao, p: ls[0], r: ls.slice(1).join('\n') });
    });
    return { itens, preenchido };
  }
  async function lancaAnamneseResp(G, cfg, patient, input, who, staff) {
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem lançar anamnese do responsável.');
    const { itens, preenchido } = lerAnamTexto(input.texto);
    const respondidas = itens.filter(x => String(x.r).trim()).length;
    if (respondidas < 3) throw new Error('Não achei as perguntas e respostas no texto. Cole a anamnese inteira, com uma linha em branco entre uma pergunta e outra.');
    const data = input.preenchido_em || preenchido;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) throw new Error('Informe em que dia a família preencheu.');
    if (data > today()) throw new Error('A data de preenchimento não pode ser no futuro.');
    if (!cfg.ANAM_ID) cfg.ANAM_ID = (await getClinicInfo(G, cfg)).anamId || '';
    if (!cfg.ANAM_ID) throw new Error('A planilha das anamneses ainda não existe. Peça para a conta da clínica entrar no sistema uma vez.');
    const fontes = { antigo: 'formulário antigo', papel: 'ficha de papel', pdf: 'PDF', foto: 'foto' };
    const respondido = data + 'T12:00:00.000Z';
    const d = { formato: 'texto', itens, fonte: fontes[input.fonte] || 'formulário antigo', lancado_por: who, lancado_em: new Date(Date.now()).toISOString() };
    await G.appendValues(cfg.ANAM_ID, `Anamneses!A:${ANR_COL}`, [toRow(ANR_HEADERS, { id: uuid(), paciente_id: patient.id, paciente_nome: patient.nome, nascimento: patient.nascimento || '', pedido_em: '', respondido_em: respondido, dados: JSON.stringify(d), encaminhado: '[]' })]);
    const cur = toObj(PAC_HEADERS, (await G.getValues(cfg.SHEET_ID, `Pacientes!A${patient._row}:${PAC_COL}${patient._row}`))[0] || []);
    if (cur.id === patient.id && !(Date.parse(cur.anam_respondida || '') >= Date.parse(respondido))) {
      await ensureHeaders(G, cfg, 'Pacientes', PAC_HEADERS);
      await G.updateValues(cfg.SHEET_ID, `Pacientes!${pacCol('anam_respondida')}${patient._row}`, [[respondido]]);
    }
    return { itens: itens.length, respondidas, data };
  }
  async function listAnamResponses(G, cfg, patientId) {
    if (!cfg.ANAM_ID) cfg.ANAM_ID = (await getClinicInfo(G, cfg)).anamId || '';
    if (!cfg.ANAM_ID) return [];
    const rows = await G.getValues(cfg.ANAM_ID, `Anamneses!A2:${ANR_COL}`);
    return rows.map((r, i) => toObj(ANR_HEADERS, r, i + 2)).filter(r => r.id && (!patientId || r.paciente_id === patientId))
      .map(r => { let d = {}, enc = []; try { d = JSON.parse(r.dados || '{}'); } catch (e) { /* */ } try { enc = JSON.parse(r.encaminhado || '[]'); } catch (e) { /* */ } return Object.assign(r, { d, enc }); })
      .sort((a, b) => String(b.respondido_em).localeCompare(String(a.respondido_em)));
  }
  /* Copia a anamnese do responsável para a planilha de cada profissional escolhido. Lá ela aparece na aba Anamneses. */
  async function forwardAnamnese(G, cfg, resp, targets, who, staff) {
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores podem encaminhar anamneses.');
    if (!targets.length) throw new Error('Escolha pelo menos um profissional.');
    const me = staff.find(s => normEmail(s.email) === normEmail(who));
    const now = new Date().toISOString();
    const enc = (resp.enc || []).slice();
    for (const t of targets) {
      if (!t.evoId) throw new Error(t.nome + ' ainda não tem planilha de evoluções. Em Equipe, clique em "Sincronizar acessos".');
      if (enc.some(x => normEmail(x.email) === normEmail(t.email))) continue;
      const dados = Object.assign({}, resp.d, { origem: 'responsavel', respondido_em: resp.respondido_em, encaminhado_por: (me && me.nome) || who, resp_id: resp.id });
      const rec = { id: uuid(), tipo: 'anamnese', referente_a: '', data_atendimento: String(resp.respondido_em || now).slice(0, 10), paciente_id: resp.paciente_id, paciente_nome: resp.paciente_nome,
        nascimento: resp.nascimento || '', evolucao: JSON.stringify(dados), autor_email: '', autor_nome: 'Responsável (pelo link)', criado_em: now };
      await G.appendValues(t.evoId, `Evolucoes!A:${EVO_COL}`, [toRow(EVO_HEADERS, rec)]);
      enc.push({ email: t.email, nome: t.nome, em: now, por: (me && me.nome) || who });
    }
    await G.updateValues(cfg.ANAM_ID, `Anamneses!${col(ANR_HEADERS.indexOf('encaminhado') + 1)}${resp._row}`, [[JSON.stringify(enc)]]);
    resp.enc = enc;
    return enc;
  }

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

  /* Troca o(s) profissional(is) de UMA sessão (substituição, marcou errado). Não deixa tirar quem já registrou evolução dela. */
  async function changeTherapists(G, cfg, appt, newTher, staff) {
    const ther = (newTher || []).filter(Boolean);
    if (!ther.length) throw new Error('Escolha pelo menos um profissional.');
    if (ther.some(t => !t.calId)) throw new Error('Um dos profissionais ainda não tem agenda. Use "Sincronizar acessos" em Equipe.');
    if (new Set(ther.map(t => normEmail(t.email))).size !== ther.length) throw new Error('O mesmo profissional foi escolhido duas vezes.');
    if (ther.length > 4) throw new Error('No máximo 4 profissionais por atendimento.');
    const roomCal = cfg.ROOMS[appt.roomKey];
    const evs = await G.listEvents(roomCal, appt.start, appt.end);
    const ev = evs.find(e => e.id === appt.eventId);
    if (!ev) throw new Error('Não achei essa sessão. Atualize a agenda.');
    const p = propsOf(ev), old = therOf(p);
    const has = (list, t) => list.some(x => normEmail(x.email) === normEmail(t.email));
    const add = ther.filter(t => !has(old, t)), rem = old.filter(t => !has(ther, t));
    if (!add.length && !rem.length) return { changed: false };
    /* quem sai não pode ter registrado evolução desta sessão */
    for (const t of rem) {
      /* só admin consegue ler as evoluções; pra recepção a checagem não roda (o registro feito continua com quem escreveu) */
      const st = staff.find(x => normEmail(x.email) === normEmail(t.email));
      const done = st && st.evoId ? (await listEvolutions(G, st.evoId).catch(() => [])).some(e => e.tipo === 'registro' && e.appt_id === p.apptId) : false;
      if (done) throw new Error(t.nome + ' já registrou a evolução desta sessão. Não dá pra tirar da sessão.');
    }
    if (add.length) {
      const fb = await G.freebusy(add.map(t => t.calId), ev.start.dateTime, ev.end.dateTime);
      const busy = add.filter(t => (fb[t.calId] || []).some(b => overlaps(b.s, b.e, msOf(ev.start.dateTime), msOf(ev.end.dateTime))));
      if (busy.length) throw new Error(busy.map(t => t.nome).join(', ') + (busy.length > 1 ? ' estão ocupados' : ' está ocupado(a)') + ' nesse horário.');
    }
    const names = ther.map(t => t.nome);
    const room = ROOMS.find(r => r.key === appt.roomKey);
    const when = { start: ev.start, end: ev.end };
    const nasc = add.length ? ((await listPatients(G, cfg)).find(x => x.id === p.patientId) || {}).nascimento || '' : '';
    for (const t of add) {
      const others = names.filter(n => n !== t.nome).join(', ');
      const body = Object.assign({ summary: patientLabel(p.patientName), description: 'Criado pelo sistema LivreMente.' + (others ? ' Atendimento junto com: ' + others + '.' : ''), location: room ? room.label : '',
        extendedProperties: { private: { lm: '1', apptId: p.apptId, seriesId: p.seriesId || '', roomKey: appt.roomKey, patientId: p.patientId, patientName: p.patientName, nascimento: nasc, team: others } } }, when);
      try { await G.insertEvent(t.calId, Object.assign({ id: ev.id }, body)); }
      catch (e) { if (e.status !== 409) throw e; await G.patchEvent(t.calId, ev.id, Object.assign({}, body, { status: 'confirmed' })); }   // id já usado antes nessa agenda
    }
    for (const t of rem) if (t.calId) await G.deleteEvent(t.calId, ev.id);
    for (const t of ther.filter(t => !has(add, t))) {
      const others = names.filter(n => n !== t.nome).join(', ');
      try { await G.patchEvent(t.calId, ev.id, { extendedProperties: { private: { team: others } } }); } catch (e) { /* só o texto da equipe */ }
    }
    await G.patchEvent(roomCal, ev.id, { summary: `${p.patientName} · ${names.join(' + ')}`, extendedProperties: { private: { ther: JSON.stringify(ther.map(t => ({ e: t.email, n: t.nome, c: t.calId }))) } } });
    return { changed: true, add: add.map(t => t.nome), rem: rem.map(t => t.nome) };
  }

  /* Histórico do paciente (anamneses e evoluções de outros profissionais) liberado pelo admin pra leitura de outro profissional.
     Vai uma cópia só pra leitura, marcada com quem escreveu e quem liberou. */
  async function patientHistory2(G, cfg, patientId, staff) {
    const out = [];
    for (const s of staff.filter(x => x.evoId)) {
      const list = await listEvolutions(G, s.evoId).catch(() => []);
      list.filter(e => e.paciente_id === patientId && ['registro', 'anamnese', 'complemento'].includes(e.tipo)).forEach(e => out.push(Object.assign({}, e, { _de: s })));
    }
    return out;
  }
  async function forwardHistory(G, cfg, patientId, target, who, staff) {
    if (!canManage(cfg, staff, who)) throw new Error('Só administradores liberam histórico.');
    if (!target.evoId) throw new Error(target.nome + ' ainda não tem planilha de evoluções. Em Equipe, clique em "Sincronizar acessos".');
    const all = (await patientHistory2(G, cfg, patientId, staff)).filter(e => normEmail(e._de.email) !== normEmail(target.email));
    const ja = new Set((await listEvolutions(G, target.evoId)).filter(e => e.tipo === 'historico').map(e => { try { return JSON.parse(e.evolucao).orig_id; } catch (x) { return ''; } }));
    const me = staff.find(s => normEmail(s.email) === normEmail(who));
    const now = new Date(Date.now()).toISOString();
    const novos = all.filter(e => !ja.has(e.id));
    if (!novos.length) return { enviados: 0, total: all.length };
    const rows = novos.map(e => {
      const orig = {}; EVO_HEADERS.forEach(k => { orig[k] = e[k]; });
      return toRow(EVO_HEADERS, { id: uuid(), tipo: 'historico', referente_a: '', appt_id: e.appt_id, data_atendimento: e.data_atendimento, paciente_id: e.paciente_id, paciente_nome: e.paciente_nome,
        nascimento: e.nascimento, evolucao: JSON.stringify({ orig_id: e.id, orig, de_nome: e._de.nome, de_esp: e._de.especialidade || '', por: (me && me.nome) || who, em: now }), autor_email: '', autor_nome: 'Liberado por ' + ((me && me.nome) || who), criado_em: now });
    });
    await G.appendValues(target.evoId, `Evolucoes!A:${EVO_COL}`, rows);
    return { enviados: rows.length, total: all.length };
  }
  function historyData(rec) { try { return JSON.parse(rec.evolucao || '{}'); } catch (e) { return {}; } }

  /* ---------- financeiro ----------
     Recebimentos: planilha que a recepção também usa (só lança e vê se está pago).
     Financeiro: planilha só de admin e gerente (repasses, imposto, resumo do mês). */
  const REC_HEADERS = ['id', 'data', 'paciente_id', 'paciente_nome', 'tipo', 'referencia', 'area', 'descricao', 'valor', 'forma', 'obs', 'lancado_por', 'lancado_em', 'nf_numero', 'nf_data', 'cancelado', 'status', 'vencimento', 'prof_email', 'prof_nome', 'sessoes', 'inicio'];
  /* status: 'pago' (data = dia do pagamento) ou 'aberto' (cobrança lançada, ainda não paga; data fica vazia). Linha antiga sem status = pago. */
  const PRECO_HEADERS = ['area', 'nome', 'sessao', 'pacote', 'sessoes_pacote'];
  const REP_HEADERS = ['area', 'nome', 'valor_sessao'];
  const PAGO_HEADERS = ['id', 'mes', 'prof_email', 'prof_nome', 'sessoes', 'valor', 'pago_em', 'comprovante', 'obs', 'por'];
  const REC_COL = col(REC_HEADERS.length);
  const AREA_NOMES = { psicologia: 'Psicologia', fono: 'Fonoaudiologia', to: 'Terapia Ocupacional', psicopedagogia: 'Psicopedagogia', psicomotricidade: 'Psicomotricidade', musicoterapia: 'Musicoterapia', neuro: 'Avaliação neuropsicológica', outros: 'Outras áreas' };
  const PRECOS_PADRAO = [['psicologia', 80, 300], ['fono', 100, 350], ['to', 100, 350], ['psicopedagogia', 80, 300], ['psicomotricidade', 80, 300], ['musicoterapia', 80, 300], ['neuro', '', ''], ['outros', 80, 300]];
  const REPASSE_PADRAO = { fono: 45, to: 45, neuro: '' };
  const FORMAS = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Transferência'];
  const TIPOS_REC = { sessao: 'Sessão', pacote: 'Pacote do mês', outro: 'Outro' };
  const ANTECEDENCIA = 24 * 3600000;   // falta avisada com 24h: não conta repasse
  function areaOf(esp) {
    const s = String(esp || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (/neuro/.test(s)) return 'neuro';
    if (/psicoped/.test(s)) return 'psicopedagogia';
    if (/psicomot/.test(s)) return 'psicomotricidade';
    if (/music/.test(s)) return 'musicoterapia';
    if (/fono/.test(s)) return 'fono';
    if (/ocupac|\bto\b/.test(s)) return 'to';
    if (/psicolog/.test(s)) return 'psicologia';
    return 'outros';
  }
  const money = v => { if (v == null || String(v).trim() === '') return NaN; const n = Number(String(v == null ? '' : v).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
  const vazio = v => v == null || (typeof v === 'number' && isNaN(v)) || String(v).trim() === '';
  const canFin = (cfg, staff, who) => isOwner(cfg, who) || staff.some(s => s.ativo && normEmail(s.email) === normEmail(who) && (s.perfil === 'admin' || s.perfil === 'gerente'));
  const canRec = (cfg, staff, who) => isOwner(cfg, who) || staff.some(s => s.ativo && normEmail(s.email) === normEmail(who) && s.perfil !== 'terapeuta');

  async function finIds(G, cfg) {
    if (cfg.REC_ID === undefined || cfg.FIN_ID === undefined) {
      const info = await getClinicInfo(G, cfg);
      cfg.REC_ID = info.recId || ''; cfg.FIN_ID = info.finId || '';
    }
    return { rec: cfg.REC_ID, fin: cfg.FIN_ID };
  }
  async function ensureFinance(G, cfg, who, staff, say) {
    const info = await getClinicInfo(G, cfg);
    const upd = {};
    if (!info.recId && isOwner(cfg, who)) {
      (say || (() => {}))('Criando a planilha de recebimentos');
      const sh = await G.createSpreadsheet('LivreMente · Recebimentos (não apagar)', ['Recebimentos', 'Precos']);
      await G.updateValues(sh.spreadsheetId, `Recebimentos!A1:${REC_COL}1`, [REC_HEADERS]);
      await G.updateValues(sh.spreadsheetId, `Precos!A1:E${PRECOS_PADRAO.length + 1}`, [PRECO_HEADERS].concat(PRECOS_PADRAO.map(([a, s1, p]) => [a, AREA_NOMES[a], String(s1), String(p), '4'])));
      upd.recId = sh.spreadsheetId;
    }
    if (!info.finId && isOwner(cfg, who)) {
      (say || (() => {}))('Criando a planilha do financeiro');
      const sh = await G.createSpreadsheet('LivreMente · Financeiro (não apagar)', ['Config', 'Repasses', 'Pagos']);
      await G.updateValues(sh.spreadsheetId, 'Config!A1:B2', [['chave', 'valor'], ['imposto_pct', '']]);
      const areas = Object.keys(AREA_NOMES);
      await G.updateValues(sh.spreadsheetId, `Repasses!A1:C${areas.length + 1}`, [REP_HEADERS].concat(areas.map(a => [a, AREA_NOMES[a], String(a in REPASSE_PADRAO ? REPASSE_PADRAO[a] : 40)])));
      await G.updateValues(sh.spreadsheetId, `Pagos!A1:${col(PAGO_HEADERS.length)}1`, [PAGO_HEADERS]);
      upd.finId = sh.spreadsheetId;
    }
    if (upd.recId || upd.finId) await saveClinicInfo(G, cfg, Object.assign({}, info, upd), who, staff);
    cfg.REC_ID = upd.recId || info.recId || ''; cfg.FIN_ID = upd.finId || info.finId || '';
  }

  /* Preços (todos da equipe veem; admin e gerente mudam) */
  async function getPrices(G, cfg) {
    const { rec } = await finIds(G, cfg);
    if (!rec) return [];
    const rows = await G.getValues(rec, 'Precos!A2:E');
    return rows.map((r, i) => toObj(PRECO_HEADERS, r, i + 2)).filter(p => p.area).map(p => Object.assign(p, { sessao: money(p.sessao), pacote: money(p.pacote), sessoes_pacote: Number(p.sessoes_pacote) || 4 }));
  }
  async function savePrices(G, cfg, list, who, staff) {
    if (!canFin(cfg, staff, who)) throw new Error('Só administrador ou gerente muda os preços.');
    const { rec } = await finIds(G, cfg);
    const rows = list.map(p => {
      const s1 = vazio(p.sessao) ? '' : money(p.sessao), pc = vazio(p.pacote) ? '' : money(p.pacote), n = Number(p.sessoes_pacote) || 4;
      if (Number.isNaN(s1) || Number.isNaN(pc) || s1 < 0 || pc < 0) throw new Error('Confira os valores de ' + (AREA_NOMES[p.area] || p.area) + '.');
      return [p.area, AREA_NOMES[p.area] || String(p.nome || '').trim() || p.area, String(s1), String(pc), String(n)];
    });
    await G.updateValues(rec, `Precos!A2:E${rows.length + 1}`, rows);
  }
  /* Serviços = linhas da tabela de preços (Psicologia, Fono, Avaliação neuropsicológica, e os que a clínica criar).
     Avaliação neuropsicológica só pra quem é da psicologia/neuropsicologia. */
  const servNome = (prices, key) => ((prices || []).find(x => x.area === key) || {}).nome || AREA_NOMES[key] || key || '';
  function podeServico(especialidade, key) {
    if (key !== 'neuro') return true;
    const a = areaOf(especialidade);
    return a === 'psicologia' || a === 'neuro';
  }
  function servicosPara(prices, especialidade) {
    const list = (prices && prices.length ? prices.map(x => ({ key: x.area, nome: x.nome || AREA_NOMES[x.area] || x.area })) : Object.keys(AREA_NOMES).map(k => ({ key: k, nome: AREA_NOMES[k] })));
    return list.filter(x => podeServico(especialidade, x.key));
  }
  async function setServico(G, cfg, appt, key, who, staff, prices) {
    if (!canRec(cfg, staff, who)) throw new Error('Sem permissão para mudar o serviço.');
    if (!((prices || []).some(x => x.area === key) || AREA_NOMES[key])) throw new Error('Serviço inválido.');
    for (const t of appt.therapists || []) {
      const pf = staff.find(x => normEmail(x.email) === normEmail(t.email));
      if (!podeServico(pf && pf.especialidade, key)) throw new Error(t.nome + ' não pode fazer ' + servNome(prices, key) + '.');
    }
    await G.patchEvent(cfg.ROOMS[appt.roomKey], appt.eventId, { extendedProperties: { private: { servico: key } } });
  }
  function priceFor(prices, area, tipo) {
    const p = prices.find(x => x.area === area) || prices.find(x => x.area === 'outros');
    if (!p) return '';
    const v = tipo === 'pacote' ? p.pacote : p.sessao;
    return isNaN(v) ? '' : v;
  }

  /* Recebimentos */
  async function listReceipts(G, cfg, opts) {
    opts = opts || {};
    const { rec } = await finIds(G, cfg);
    if (!rec) return [];
    const rows = await G.getValues(rec, `Recebimentos!A2:${REC_COL}`);
    return rows.map((r, i) => toObj(REC_HEADERS, r, i + 2)).filter(r => r.id && (opts.all || !r.cancelado))
      .filter(r => (!opts.patientId || r.paciente_id === opts.patientId) && (!opts.from || (r.data || r.vencimento) >= opts.from) && (!opts.to || (r.data || r.vencimento) <= opts.to))
      .map(r => Object.assign(r, { valor: money(r.valor), status: r.status === 'aberto' ? 'aberto' : 'pago' }))
      .filter(r => !opts.status || r.status === opts.status)
      .sort((a, b) => ((b.data || b.vencimento) + b.lancado_em).localeCompare((a.data || a.vencimento) + a.lancado_em));
  }
  async function addReceipt(G, cfg, input, who, staff) {
    if (!canRec(cfg, staff, who)) throw new Error('Sem permissão para lançar pagamento.');
    const { rec } = await finIds(G, cfg);
    if (!rec) throw new Error('A planilha de recebimentos ainda não foi criada. Peça para a conta da clínica entrar no sistema e clicar em Equipe > Sincronizar acessos.');
    const valor = money(input.valor);
    if (!(valor > 0)) throw new Error('Informe o valor recebido.');
    if (!TIPOS_REC[input.tipo]) throw new Error('Escolha o que foi pago.');
    if (!input.paciente_id) throw new Error('Escolha o paciente.');
    if (input.tipo === 'sessao' && !input.referencia) throw new Error('Escolha a sessão.');
    if (input.tipo === 'pacote') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.inicio || '')) throw new Error('Escolha a sessão em que o pacote começa.');
      input.referencia = input.inicio.slice(0, 7);
    }
    if (input.tipo === 'pacote' && !input.prof_email) throw new Error('Escolha o profissional do pacote.');
    const sessoes = input.tipo === 'pacote' ? Number(input.sessoes) : 0;
    if (input.tipo === 'pacote' && !(sessoes >= 1 && sessoes <= 31)) throw new Error('Informe quantas sessões o pacote cobre.');
    const status = input.status === 'aberto' ? 'aberto' : 'pago';
    if (status === 'pago' && !FORMAS.includes(input.forma)) throw new Error('Escolha a forma de pagamento.');
    if (status === 'pago' && !/^\d{4}-\d{2}-\d{2}$/.test(input.data || '')) throw new Error('Informe a data do pagamento.');
    await recHeaders(G, rec);
    const r = { id: uuid(), status, vencimento: status === 'aberto' ? (input.vencimento || today()) : '', data: status === 'pago' ? input.data : '', paciente_id: input.paciente_id, paciente_nome: input.paciente_nome || '', tipo: input.tipo, referencia: input.referencia || '',
      area: input.area || '', descricao: String(input.descricao || '').trim().slice(0, 200), valor: String(valor), forma: status === 'pago' ? input.forma : '', obs: String(input.obs || '').trim().slice(0, 300),
      lancado_por: who, lancado_em: new Date().toISOString(), nf_numero: '', nf_data: '', cancelado: '',
      prof_email: input.tipo === 'pacote' ? normEmail(input.prof_email) : '', prof_nome: input.tipo === 'pacote' ? String(input.prof_nome || '') : '', sessoes: sessoes ? String(sessoes) : '',
      inicio: input.tipo === 'pacote' ? input.inicio : '' };
    await G.appendValues(rec, `Recebimentos!A:${REC_COL}`, [toRow(REC_HEADERS, r)]);
    if (r.tipo === 'sessao' && status === 'pago') {
      const [rk, ev] = r.referencia.split('|');
      if (cfg.ROOMS[rk] && ev) { try { await G.patchEvent(cfg.ROOMS[rk], ev, { extendedProperties: { private: { pago: r.id } } }); } catch (e) { /* a marca na agenda é só atalho */ } }
    }
    return Object.assign(r, { valor });
  }
  async function cancelReceipt(G, cfg, r, who, staff) {
    const own = normEmail(r.lancado_por) === normEmail(who) && String(r.lancado_em).slice(0, 10) === new Date().toISOString().slice(0, 10);
    const livre = r.status === 'aberto' && canRec(cfg, staff, who);   // cobrança em aberto: a recepção pode apagar
    if (!canFin(cfg, staff, who) && !own && !livre) throw new Error('Pagamento já confirmado: só administrador ou gerente exclui (ou quem lançou, no mesmo dia).');
    const { rec } = await finIds(G, cfg);
    await G.updateValues(rec, `Recebimentos!${col(REC_HEADERS.indexOf('cancelado') + 1)}${r._row}`, [[new Date().toISOString() + ' ' + who]]);
    if (r.tipo === 'sessao') {
      const [rk, ev] = String(r.referencia).split('|');
      if (cfg.ROOMS[rk] && ev) { try { await G.patchEvent(cfg.ROOMS[rk], ev, { extendedProperties: { private: { pago: '' } } }); } catch (e) { /* */ } }
    }
  }
  async function recHeaders(G, rec) {
    if (recHeaders.ok === rec) return;
    const cur = (await G.getValues(rec, `Recebimentos!A1:${REC_COL}1`))[0] || [];
    if (cur.length < REC_HEADERS.length) await G.updateValues(rec, `Recebimentos!A1:${REC_COL}1`, [REC_HEADERS]);
    recHeaders.ok = rec;
  }
  /* Cobrança em aberto -> paga */
  async function markPaid(G, cfg, r, input, who, staff) {
    if (!canRec(cfg, staff, who)) throw new Error('Sem permissão para confirmar pagamento.');
    if (r.status !== 'aberto') throw new Error('Esse lançamento já está pago.');
    if (!FORMAS.includes(input.forma)) throw new Error('Escolha a forma de pagamento.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.data || '')) throw new Error('Informe a data do pagamento.');
    const valor = input.valor === undefined || input.valor === '' ? r.valor : money(input.valor);
    if (!(valor > 0)) throw new Error('Informe o valor recebido.');
    const { rec } = await finIds(G, cfg);
    await recHeaders(G, rec);
    const v = Object.assign({}, r, { data: input.data, forma: input.forma, valor: String(valor), status: 'pago', obs: [r.obs, input.obs].filter(Boolean).join(' · ').slice(0, 300) });
    await G.updateValues(rec, `Recebimentos!A${r._row}:${REC_COL}${r._row}`, [toRow(REC_HEADERS, v)]);
    if (r.tipo === 'sessao') {
      const [rk, ev] = String(r.referencia).split('|');
      if (cfg.ROOMS[rk] && ev) { try { await G.patchEvent(cfg.ROOMS[rk], ev, { extendedProperties: { private: { pago: r.id } } }); } catch (e) { /* */ } }
    }
    return Object.assign(r, v, { valor });
  }
  /* Sessão cancelada: a cobrança em aberto dela some; se já estava paga, fica e avisa (crédito ou devolução). */
  async function receiptsAfterCancel(G, cfg, refs) {
    const { rec } = await finIds(G, cfg);
    if (!rec || !refs.length) return { removidas: [], pagas: [] };
    const list = (await listReceipts(G, cfg)).filter(r => r.tipo === 'sessao' && refs.includes(r.referencia));
    const removidas = [], pagas = [];
    for (const r of list) {
      if (r.status === 'aberto') { await G.updateValues(rec, `Recebimentos!${col(REC_HEADERS.indexOf('cancelado') + 1)}${r._row}`, [[new Date().toISOString() + ' sessão cancelada']]); removidas.push(r); }
      else pagas.push(r);
    }
    return { removidas, pagas };
  }
  async function setReceiptNF(G, cfg, r, numero, data, who, staff) {
    if (!canFin(cfg, staff, who)) throw new Error('Só administrador ou gerente registra a nota.');
    const { rec } = await finIds(G, cfg);
    const c = REC_HEADERS.indexOf('nf_numero') + 1;
    await G.updateValues(rec, `Recebimentos!${col(c)}${r._row}:${col(c + 1)}${r._row}`, [[String(numero || '').trim(), numero ? (data || today()) : '']]);
  }

  function sessionOf(roomKey, e) {
    const p = propsOf(e);
    return { roomKey, eventId: e.id, ref: roomKey + '|' + e.id, start: e.start.dateTime, end: e.end.dateTime, patientId: p.patientId, patientName: p.patientName,
      pagamento: p.pagamento || '', therapists: therOf(p), conf: p.conf || '', confAt: p.confAt || '', pago: p.pago || '', evo: p.evo || '', falta: p.falta || '', servico: p.servico || '' };
  }
  /* Sessões de um período, com o que importa pro financeiro */
  async function sessionsBetween(G, cfg, from, to) {
    const min = toISO(from, '00:00'), max = toISO(addDays(to, 1), '00:00');
    const out = [];
    await Promise.all(ROOMS.map(async r => {
      const evs = await G.listEvents(cfg.ROOMS[r.key], min, max, { privateExtendedProperty: 'lm=1' });
      evs.forEach(e => {
        if (!e.start || !e.start.dateTime || e.status === 'cancelled') return;
        out.push(sessionOf(r.key, e));
      });
    }));
    return out.sort((a, b) => msOf(a.start) - msOf(b.start));
  }
  /* realizada | falta_dia (profissional recebe) | justificada (não recebe) | futura */
  /* Status da sessão:
     futura / realizada  -> azul (em atendimento), profissional ainda não evoluiu
     finalizada          -> verde, evolução feita
     falta_dia           -> roxo, falta não justificada (profissional recebe)
     justificada         -> amarelo, falta justificada (não recebe, tem reposição)
     cancelada           -> vermelho, só plano de saúde: qualquer falta (não recebe)
     A falta marcada à mão (admin/recepção) vale mais que a regra das 24h. */
  function sessionStatus(s, now) {
    let st = '';
    if (s.falta === 'just') st = 'justificada';
    else if (s.falta === 'injust') st = 'falta_dia';
    else if (['nao_vem', 'cancelou', 'reagendar'].includes(s.conf)) {
      const at = Date.parse(s.confAt || '');
      st = !isNaN(at) && msOf(s.start) - at >= ANTECEDENCIA ? 'justificada' : 'falta_dia';
    } else if (s.evo === 'faltou') st = 'falta_dia';
    else if (s.evo === 'ok') st = 'finalizada';
    else st = msOf(s.start) > (now || Date.now()) ? 'futura' : 'realizada';
    if (s.pagamento === 'plano' && (st === 'justificada' || st === 'falta_dia')) st = 'cancelada';
    return st;
  }
  const STATUS = {
    futura: { cor: 'atend', nome: 'Agendado' }, realizada: { cor: 'atend', nome: 'Em atendimento' }, finalizada: { cor: 'fin', nome: 'Finalizado' },
    falta_dia: { cor: 'falta', nome: 'Falta não justificada' }, justificada: { cor: 'just', nome: 'Falta justificada' }, cancelada: { cor: 'canc', nome: 'Cancelado' }
  };
  const contaRepasse = st => st === 'realizada' || st === 'finalizada' || st === 'falta_dia';
  /* Marca a falta à mão: 'just' (justificada), 'injust' (não justificada) ou '' (volta pra regra automática). */
  async function setFalta(G, cfg, appt, tipo, who, staff) {
    if (!canRec(cfg, staff, who)) throw new Error('Sem permissão para marcar falta.');
    if (!['just', 'injust', ''].includes(tipo)) throw new Error('Opção inválida.');
    await G.patchEvent(cfg.ROOMS[appt.roomKey], appt.eventId, { extendedProperties: { private: { falta: tipo, faltaBy: tipo ? who : '', faltaAt: tipo ? new Date().toISOString() : '' } } });
    /* falta marcada: tira a pendência de evolução do profissional */
    for (const t of appt.therapists || []) if (t.calId) { try { await G.patchEvent(t.calId, appt.eventId, { extendedProperties: { private: { semEvo: tipo ? '1' : '' } } }); } catch (e) { /* segue */ } }
  }
  /* Link de evolução sem login (profissional sem acesso ao e-mail). Código aleatório gravado na sessão,
     na agenda do profissional: só a equipe escreve ali, então só a equipe gera link. Vale 7 dias. */
  async function evoLink(G, therCalId, eventId) {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', b = new Uint8Array(16);
    (globalThis.crypto || require('crypto').webcrypto).getRandomValues(b);
    const code = Array.from(b, x => abc[x % abc.length]).join('');
    const exp = new Date(Date.now() + 7 * 86400000).toISOString();
    await G.patchEvent(therCalId, eventId, { extendedProperties: { private: { evoCode: code, evoCodeExp: exp } } });
    return { code, exp };
  }
  /* Evolução feita (ok) ou paciente faltou: pinta a sessão na agenda. O robô também faz isso a cada 10 min. */
  async function markEvo(G, cfg, roomKey, eventId, valor) {
    if (!cfg.ROOMS[roomKey] || !eventId) return false;
    try { await G.patchEvent(cfg.ROOMS[roomKey], eventId, { extendedProperties: { private: { evo: valor } } }); return true; }
    catch (e) { return false; }   // terapeuta só lê a agenda das salas: o robô marca depois
  }
  const monthRange = ym => { const [y, m] = ym.split('-').map(Number); const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return { from: `${ym}-01`, to: `${ym}-${pad(last)}` }; };

  async function getFinConfig(G, cfg) {
    const { fin } = await finIds(G, cfg);
    if (!fin) return { imposto_pct: '', repasses: [] };
    const [c, rp] = await Promise.all([G.getValues(fin, 'Config!A2:B'), G.getValues(fin, 'Repasses!A2:C')]);
    const conf = {}; c.forEach(([k, v]) => { if (k) conf[k] = v || ''; });
    return { imposto_pct: conf.imposto_pct || '', repasses: rp.map((r, i) => toObj(REP_HEADERS, r, i + 2)).filter(r => r.area).map(r => Object.assign(r, { valor_sessao: money(r.valor_sessao) })) };
  }
  async function saveFinConfig(G, cfg, conf, who, staff) {
    if (!canFin(cfg, staff, who)) throw new Error('Só administrador ou gerente muda o financeiro.');
    const { fin } = await finIds(G, cfg);
    const pct = vazio(conf.imposto_pct) ? '' : money(conf.imposto_pct);
    if (Number.isNaN(pct) || pct < 0 || pct > 50) throw new Error('Imposto: informe um percentual entre 0 e 50.');
    await G.updateValues(fin, 'Config!A2:B2', [['imposto_pct', String(pct)]]);
    const rows = conf.repasses.map(r => {
      const v = vazio(r.valor_sessao) ? '' : money(r.valor_sessao);
      if (Number.isNaN(v) || v < 0) throw new Error('Confira o repasse de ' + (AREA_NOMES[r.area] || r.nome || r.area) + '.');
      return [r.area, AREA_NOMES[r.area] || r.nome || r.area, String(v)];
    });
    await G.updateValues(fin, `Repasses!A2:C${rows.length + 1}`, rows);
  }
  /* Chaves soltas na aba Config do financeiro (contador, pedido de envio...) */
  async function getFinConf(G, cfg) {
    const { fin } = await finIds(G, cfg);
    if (!fin) return {};
    const c = await G.getValues(fin, 'Config!A2:B'); const o = {};
    c.forEach(([k, v]) => { if (k) o[k] = v || ''; });
    return o;
  }
  async function setFinConf(G, cfg, vals, who, staff) {
    if (!canFin(cfg, staff, who)) throw new Error('Só administrador ou gerente muda o financeiro.');
    const { fin } = await finIds(G, cfg);
    if (!fin) throw new Error('O financeiro ainda não foi criado. Clique em Sincronizar acessos com a conta da clínica.');
    const c = await G.getValues(fin, 'Config!A2:B');
    for (const [k, v] of Object.entries(vals)) {
      const i = c.findIndex(r => r[0] === k);
      const row = i >= 0 ? i + 2 : (c.push([k, '']), c.length + 1);
      await G.updateValues(fin, `Config!A${row}:B${row}`, [[k, String(v == null ? '' : v)]]);
      c[row - 2] = [k, String(v == null ? '' : v)];
    }
  }
  /* Recebido no mês, com o responsável e o CPF de cada um: é o que o contador precisa pra emitir as notas. */
  async function contadorReport(G, cfg, ym) {
    const { from, to } = monthRange(ym);
    const [recs, pats] = await Promise.all([listReceipts(G, cfg, {}), listPatients(G, cfg)]);
    const byId = {}; pats.forEach(p => { byId[p.id] = p; });
    const linhas = recs.filter(r => !r.cancelado && r.status !== 'aberto' && r.data >= from && r.data <= to).sort((a, b) => (a.data + a.paciente_nome).localeCompare(b.data + b.paciente_nome))
      .map(r => { const p = byId[r.paciente_id] || {}; return { data: r.data, paciente: r.paciente_nome || p.nome || '', responsavel: p.resp_fin || p.responsavel || '', cpf: p.resp_cpf || '', endereco: p.resp_endereco || '',
        descricao: descRec(r), forma: r.forma || '', valor: r.valor || 0, nf: r.nf_numero || '', paciente_id: r.paciente_id }; });
    const semCpf = [...new Map(linhas.filter(l => !l.cpf).map(l => [l.paciente_id, l.paciente])).values()];
    return { ym, linhas, total: Math.round(linhas.reduce((n, l) => n + l.valor, 0) * 100) / 100, semCpf };
  }
  /* Uma linha por recebimento = uma nota. Ex.: avulsa de R$ 80 e depois pacote de R$ 220 viram duas notas. */
  function descRec(r) {
    const area = AREA_NOMES[r.area] || '';
    if (r.tipo === 'sessao') { const d = /\|/.test(r.referencia || '') ? '' : ''; return ('Sessão avulsa' + (area ? ' de ' + area : '') + (r.descricao ? ' · ' + r.descricao : '') + d).trim(); }
    if (r.tipo === 'pacote') return 'Pacote de ' + (r.sessoes || '?') + ' sessões' + (area ? ' de ' + area : '') + (r.inicio ? ' a partir de ' + r.inicio.split('-').reverse().join('/') : '');
    return r.descricao || 'Outro';
  }
  /* Linhas da planilha do contador (cabeçalho, pagamentos, total) com o valor como número */
  function contadorRows(rep) {
    const br = d => String(d || '').split('-').reverse().join('/');
    return [['Data do pagamento', 'Paciente', 'Responsável financeiro', 'CPF', 'Endereço', 'Descrição', 'Forma', 'Valor', 'Nota emitida']]
      .concat(rep.linhas.map(l => [br(l.data), l.paciente, l.responsavel, l.cpf, l.endereco, l.descricao, l.forma, l.valor, l.nf]))
      .concat([['', '', '', '', '', '', 'Total', rep.total, '']]);
  }
  function contadorCsv(rep) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const br = d => String(d || '').split('-').reverse().join('/');
    const head = ['Data do pagamento', 'Paciente', 'Responsável financeiro', 'CPF', 'Endereço', 'Descrição', 'Forma', 'Valor', 'Nota emitida'];
    const rows = rep.linhas.map(l => [br(l.data), l.paciente, l.responsavel, l.cpf, l.endereco, l.descricao, l.forma, String(l.valor.toFixed(2)).replace('.', ','), l.nf]);
    rows.push(['', '', '', '', '', '', 'Total', String(rep.total.toFixed(2)).replace('.', ','), '']);
    return '\uFEFF' + [head].concat(rows).map(r => r.map(q).join(';')).join('\r\n');
  }
  async function listPaid(G, cfg, ym) {
    const { fin } = await finIds(G, cfg);
    if (!fin) return [];
    const rows = await G.getValues(fin, `Pagos!A2:${col(PAGO_HEADERS.length)}`);
    return rows.map((r, i) => toObj(PAGO_HEADERS, r, i + 2)).filter(r => r.id && (!ym || r.mes === ym)).map(r => Object.assign(r, { valor: money(r.valor) }));
  }
  async function payRepasse(G, cfg, input, who, staff) {
    if (!canFin(cfg, staff, who)) throw new Error('Só administrador ou gerente registra repasse.');
    const { fin } = await finIds(G, cfg);
    const valor = money(input.valor);
    if (!(valor >= 0)) throw new Error('Valor inválido.');
    const r = { id: uuid(), mes: input.mes, prof_email: input.prof_email, prof_nome: input.prof_nome, sessoes: String(input.sessoes || 0), valor: String(valor),
      pago_em: input.pago_em || today(), comprovante: String(input.comprovante || '').trim(), obs: String(input.obs || '').trim(), por: who };
    await G.appendValues(fin, `Pagos!A:${col(PAGO_HEADERS.length)}`, [toRow(PAGO_HEADERS, r)]);
    return r;
  }

  /* Fechamento do mês: recebido, imposto, repasses e o que fica pra clínica. */
  async function monthReport(G, cfg, ym, staff, who) {
    if (!canFin(cfg, staff, who)) throw new Error('Só administrador ou gerente vê o financeiro.');
    const { from, to } = monthRange(ym);
    const [sessions, todos, conf, paid, prices, patients] = await Promise.all([sessionsBetween(G, cfg, from, to), listReceipts(G, cfg), getFinConfig(G, cfg), listPaid(G, cfg, ym), getPrices(G, cfg), listPatients(G, cfg)]);
    const receipts = todos.filter(r => r.status === 'pago' && r.data >= from && r.data <= to);
    const abertos = todos.filter(r => r.status === 'aberto');
    const repArea = a => { const r = conf.repasses.find(x => x.area === a) || conf.repasses.find(x => x.area === 'outros'); return r && !isNaN(r.valor_sessao) ? r.valor_sessao : 0; };
    const byProf = {};
    const now = Date.now();
    sessions.forEach(s => {
      const st = sessionStatus(s, now);
      s.status = st;
      s.therapists.forEach(t => {
        const pf = staff.find(x => normEmail(x.email) === normEmail(t.email)) || { email: t.email, nome: t.nome, especialidade: '' };
        const k = normEmail(pf.email);
        const b = byProf[k] = byProf[k] || { email: pf.email, nome: pf.nome, area: areaOf(pf.especialidade), semRepasse: !!pf.semRepasse, realizadas: 0, faltas_dia: 0, justificadas: 0, canceladas: 0, futuras: 0, sessoes: [], valor: 0, porServico: {} };
        if (st === 'realizada' || st === 'finalizada') b.realizadas++; else if (st === 'falta_dia') b.faltas_dia++; else if (st === 'justificada') b.justificadas++; else if (st === 'cancelada') b.canceladas++; else b.futuras++;
        const serv = s.servico || b.area, unit = b.semRepasse ? 0 : repArea(serv), conta = contaRepasse(st);
        if (conta) {
          b.valor = Math.round((b.valor + unit) * 100) / 100;
          const ps = b.porServico[serv] = b.porServico[serv] || { servico: serv, nome: servNome(prices, serv), sessoes: 0, unit, valor: 0 };
          ps.sessoes++; ps.valor = Math.round((ps.valor + unit) * 100) / 100;
        }
        b.sessoes.push({ start: s.start, patientName: s.patientName, status: st, servico: serv, servicoNome: servNome(prices, serv), unit: conta ? unit : 0 });
      });
    });
    const profs = Object.values(byProf).map(b => {
      const contam = b.realizadas + b.faltas_dia, servs = Object.values(b.porServico);
      const pg = paid.filter(p => normEmail(p.prof_email) === normEmail(b.email));
      return Object.assign(b, { contam, servicos: servs, unit: servs.length === 1 ? servs[0].unit : (servs.length ? null : (b.semRepasse ? 0 : repArea(b.area))), pago: pg.reduce((n, p) => n + (p.valor || 0), 0), pagamentos: pg });
    }).sort(byName);
    const recebido = receipts.reduce((n, r) => n + (r.valor || 0), 0);
    const pct = money(conf.imposto_pct);
    const imposto = isNaN(pct) ? null : Math.round(recebido * pct) / 100;
    const repasses = profs.reduce((n, p) => n + p.valor, 0);
    /* a receber: sessão particular que já aconteceu (ou falta no dia) sem pagamento e fora de pacote;
       pacote do mês por profissional sem lançamento */
    const pacById = {}; patients.forEach(p => { pacById[p.id] = p; });
    const areaProf = email => areaOf(((staff.find(x => normEmail(x.email) === normEmail(email)) || {}).especialidade));
    /* cobertura olhando antes e depois do mês: pacote pode começar no mês anterior */
    const largo = await sessionsBetween(G, cfg, addDays(from, -90), addDays(to, 60));
    const doMes = new Set(sessions.map(x => x.ref));
    const porPac = {}; largo.forEach(x => { (porPac[x.patientId] = porPac[x.patientId] || []).push(x); });
    const recPac = {}; todos.forEach(r => { (recPac[r.paciente_id] = recPac[r.paciente_id] || []).push(r); });
    const pendentes = [], grupos = {};
    Object.keys(porPac).forEach(pid => {
      const pac = pacById[pid] || { id: pid };
      const cov = coverage(porPac[pid], recPac[pid] || [], pac).bySession;
      porPac[pid].filter(x => doMes.has(x.ref) && !cov[x.ref] && x.pagamento !== 'plano' && pac.pagamento !== 'plano' && contaRepasse(sessionStatus(x, now))).forEach(x => {
        const t = x.therapists[0] || {};
        if (pac.pagamento === 'pacote') {
          const k = pid + '|' + normEmail(t.email);
          if (!grupos[k]) { grupos[k] = { tipo: 'pacote', patientId: pid, patientName: x.patientName, ref: ym, prof_email: t.email, prof_nome: t.nome, area: areaProf(t.email), datas: [] }; pendentes.push(grupos[k]); }
          grupos[k].datas.push(x.start);
        } else pendentes.push({ tipo: 'sessao', patientId: pid, patientName: x.patientName, ref: x.ref, start: x.start, status: sessionStatus(x, now), area: x.servico || areaProf(t.email) });
      });
    });
    pendentes.forEach(x => { x.valor = priceFor(prices, x.area, x.tipo === 'pacote' ? 'pacote' : 'sessao'); });
    abertos.forEach(r => pendentes.unshift({ tipo: 'cobranca', rec: r, patientId: r.paciente_id, patientName: r.paciente_nome, ref: r.referencia, valor: r.valor, vencimento: r.vencimento }));
    return { ym, recebido, imposto_pct: isNaN(pct) ? '' : pct, imposto, repasses, resultado: Math.round((recebido - (imposto || 0) - repasses) * 100) / 100,
      receipts, profs, pendentes, semNF: receipts.filter(r => !r.nf_numero).length };
  }

  const api = {
    TZ, ROOMS, PROFILES, PROFILE_LABEL, PAC_HEADERS, EQP_HEADERS, EVO_HEADERS, PAGAMENTO, ESTADOS,
    uuid, sha256Hex, normEmail, toISO, msOf, localParts, localISO, today, addDays, dayRange, overlaps, byName,
    patientLabel, defaultRoomFor, makeGoogle, listStaff, detectRole, canManage, isOwner, saveStaff, deactivateStaff, changeStaffEmail, syncAccess, setupClinic,
    listPatients, savePatient, patientHistory, deletePatient, STATUS, evoLink, cpfOk, fmtCpf, getFinConf, setFinConf, contadorReport, contadorCsv, contadorRows, servNome, podeServico, servicosPara, setServico, coverage, patientSessions, sessionPayment, setFalta, markEvo, protectEquipe, listUpcoming, setConfirmation, waLink, waNumber, phoneProblem, CONF, packageUsage, listDay, bookSeries, cancelAppointment, therapistAgenda, roomAvailability,
    listEvolutions, saveEvolution, pendingEvolutions, getClinicInfo, saveClinicInfo, saveAnamnese, anamneseData, professionalPatients, CLINIC_DEFAULT,
    lerAnamTexto, lancaAnamneseResp, requestAnamnese, anamStatus, listAnamResponses, forwardAnamnese, ensureAnamSheet, ANR_HEADERS,
    pedirFicha, cancelaFicha, fichaStatus, listFichas, fichaInput, fichaDiff, aplicaFicha, marcaFicha, FIC_HEADERS, FICHA_DIAS, atualizaAgendaPaciente, endereco, buscaCep, lerCsvResp, achaPaciente, mesclaResponsavel, REC_HEADERS, AREA_NOMES, FORMAS, TIPOS_REC, areaOf, money, canFin, canRec, finIds, ensureFinance, getPrices, savePrices, priceFor, listReceipts, addReceipt, cancelReceipt, setReceiptNF, markPaid, receiptsAfterCancel, changeTherapists, forwardHistory, patientHistory2, historyData,
    sessionsBetween, sessionStatus, monthRange, getFinConfig, saveFinConfig, listPaid, payRepasse, monthReport
  };
  root.LM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
