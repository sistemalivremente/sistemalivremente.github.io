/* ==========================================================================
   Robô de e-mails · Espaço LivreMente Terapias
   Roda na conta Google da clínica. Manda o aviso de agendamento, o lembrete
   de 1 dia antes e recebe as respostas (confirmar, reagendar, cancelar).
   Não edite à mão: gere de novo no sistema (Equipe > E-mails automáticos).
   ========================================================================== */
var VERSAO = '2.1';
var FUSO = 'America/Sao_Paulo';
var DIA = 86400000;
var DIAS = ['', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
var PADRAO_CLINICA = {
  nome: 'Espaço LivreMente Terapias', endereco: '', telefone: '', email: '', instagram: ''
};
var ACOES = {
  confirmar: { status: 'confirmada', rotulo: 'Confirmar presença', aba: 'Confirmar' },
  reagendar: { status: 'reagendar', rotulo: 'Preciso reagendar', aba: 'Reagendar' },
  cancelar: { status: 'cancelou', rotulo: 'Cancelar a sessão', aba: 'Cancelar' }
};
var COR = { navy: '#14284b', azul: '#2453a6', fundo: '#f3f6fa', linha: '#e1e7ee', texto: '#172233', cinza: '#5f6d80', verde: '#1f7a4d', vermelho: '#b3261e' };

/* ---------------------------------------------------------------- instalação */

/* Rode esta função uma vez pelo editor (menu de cima > instalar > Executar). */
function instalar() {
  dono_();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(CONFIG.URL || '')) {
    throw new Error('Falta o endereço do app da Web no código. Volte ao sistema, cole o URL e copie o código de novo.');
  }
  if (!prop_('SEGREDO')) prop_('SEGREDO', Utilities.getUuid() + Utilities.getUuid());
  if (!prop_('DESDE')) prop_('DESDE', new Date().toISOString());
  Object.keys(CONFIG.ROOMS).forEach(function (k) { Calendar.Events.list(CONFIG.ROOMS[k], { maxResults: 1 }); });
  SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName('Pacientes').getLastRow();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'processar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('processar').timeBased().everyMinutes(10).create();
  prop_('INSTALADO', new Date().toISOString());
  exemplo();
  Logger.log('Pronto! O robô está ligado. Mandei 2 e-mails de exemplo para ' + Session.getEffectiveUser().getEmail() + '.');
}

/* Para de mandar e-mails (as respostas pelos links continuam funcionando). */
function desligar() {
  dono_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'processar') ScriptApp.deleteTrigger(t); });
  prop_('INSTALADO', '');
  Logger.log('Robô desligado.');
}

/* Manda para a conta da clínica um exemplo de cada e-mail. */
function exemplo() {
  dono_();
  var ctx = contexto_();
  var inicio = Date.now() + 2 * DIA;
  inicio = inicio - (inicio % 3600000) + 3600000;
  var falso = {
    sala: { key: 'psicologia', cal: '' },
    ev: { id: 'exemplo', start: { dateTime: iso_(inicio) }, end: { dateTime: iso_(inicio + 40 * 60000) }, location: 'Sala Psicologia' },
    p: { patientName: 'Nome do Paciente', ther: JSON.stringify([{ n: 'Nome da Profissional' }]) }
  };
  var para = [Session.getEffectiveUser().getEmail()];
  var pac = { responsavel: 'Responsável' };
  enviar_(ctx, para, '[Exemplo] ' + assuntoAgendamento_([falso]), emailAgendamento_(ctx, pac, [falso], true));
  enviar_(ctx, para, '[Exemplo] ' + assuntoLembrete_([falso]), emailLembrete_(ctx, pac, [falso], true));
}

/* ---------------------------------------------------------------- web */

function doGet(e) {
  var q = (e && e.parameter) || {};
  if (q.a === 'ping') {
    var c = CacheService.getScriptCache();
    if (q.e === '1') c.remove('evoSync');   // acabou de registrar evolução: atualiza a cor já
    if (!c.get('ping')) { c.put('ping', '1', 15); try { processar(q.s || ''); } catch (err) { /* registrado em ERRO */ } }
    return json_({ ok: true });
  }
  if (q.a === 'ponte') return paginaPonte_();
  if (q.a === 'status') return json_(status_());
  if (q.a === 'aviso') { try { avisoCancelamento_(String(q.ids || '')); } catch (err) { prop_('ERRO', String((err && err.message) || err).slice(0, 300)); } return json_({ ok: true }); }
  if (q.a === 'exemplo') return pagina_('Exemplo', cartaoMensagem_('Isso é um exemplo', 'Os botões dos e-mails de verdade abrem a página da sessão do paciente.'));
  if (q.a === 'info') return json_(infoSessao_(q.t));
  if (q.a === 'anam_info') return json_(infoAnam_(q.t));
  if (q.a === 'cad_info') { try { return json_(infoCad_(q.c)); } catch (err) { prop_('ERRO', 'Ficha de cadastro: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, titulo: 'Não deu certo', msg: 'Tente abrir o link de novo em instantes.' }); } }
  if (q.a === 'contador') { return json_({ ok: false, msg: 'Atualize o sistema (versão 2.6 ou mais nova) pra enviar ao contador.' }); }
  if (false) { try { return json_(contador_(q.m)); } catch (err) { prop_('ERRO', 'Envio ao contador: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, msg: 'Não consegui enviar: ' + ((err && err.message) || err) }); } }
  if (q.a === 'evo_info') { try { return json_(infoEvo_(q.c)); } catch (err) { prop_('ERRO', 'Evolução por link: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, titulo: 'Não deu certo', msg: 'Tente abrir o link de novo em instantes.' }); } }
  if (q.a === 'resp') return json_(responder(q.t, q.r, q.obs));
  if (q.t) return paginaSessao_(q.t, q.r);
  return pagina_('Espaço LivreMente', cartaoMensagem_('Tudo certo por aqui', 'Este endereço recebe as respostas dos e-mails da clínica.'));
}

/* Ponte: as páginas do site conversam com o robô por aqui quando o endereço de dados do Google falha.
   Só repassa o que essas páginas já podem pedir pelo endereço público, com as mesmas conferências de código. */
function ponte(post, texto) {
  var q; try { q = JSON.parse(String(texto || '{}')) || {}; } catch (err) { q = {}; }
  var pode = post ? ['anam', 'cad', 'cad_recep', 'evo'] : ['info', 'resp', 'anam_info', 'cad_info', 'evo_info'];
  if (pode.indexOf(q.a) < 0) return JSON.stringify({ ok: false, titulo: 'Ação inválida', msg: '' });
  return (post ? doPost({ postData: { contents: JSON.stringify(q) } }) : doGet({ parameter: q })).getContent();
}
function paginaPonte_() {
  var site = String(CONFIG.SITE || '').replace(/^(https?:\/\/[^\/]+).*$/, '$1');
  var js = '<script>(function(){var S=' + JSON.stringify(site) + ';if(!S)return;' +
    'window.addEventListener("message",function(e){var d=e.data;if(e.origin!==S||!d||d.lm!=="ponte"||!d.id)return;' +
    'function volta(o){o.lm="ponte";o.id=d.id;e.source.postMessage(o,S);}' +
    'google.script.run.withSuccessHandler(function(r){volta({r:r});}).withFailureHandler(function(){volta({erro:1});}).ponte(!!d.post,d.q);});' +
    'window.top.postMessage({lm:"ponte",pronta:1},S);})();</script>';
  return HtmlService.createHtmlOutput(js).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function status_() {
  return {
    ok: true, versao: VERSAO, ligado: !!prop_('INSTALADO') && ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'processar'; }),
    ultimo: prop_('ULTIMO') || '', erro: prop_('ERRO') || '', cota: MailApp.getRemainingDailyQuota(),
    comercial: comercial_(), naFila: fila_().length
  };
}

/* Chamado pela página da sessão (botões). */
function responder(token, acao, recado) {
  var alvo = abrir_(token);
  if (!alvo.ok) return alvo;
  var a = ACOES[acao];
  if (!a) return { ok: false, titulo: 'Ação inválida', msg: 'Tente de novo pelo link do e-mail.' };
  var p = priv_(alvo.ev);
  recado = String(recado || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  var ctx = contexto_();
  var x = { sala: alvo.sala, ev: alvo.ev, p: p };
  var quando = quando_(x);
  if (p.conf === a.status && (!recado || p.confObs === recado)) {
    return { ok: true, status: a.status, titulo: 'Já estava registrado', msg: textoFeito_(a.status, quando) };
  }
  Calendar.Events.patch({ extendedProperties: { private: { conf: a.status, confBy: 'e-mail do responsável', confAt: new Date().toISOString(), confObs: recado } } }, alvo.sala.cal, alvo.ev.id);
  semEvo_(p, alvo.ev.id, a.status !== 'confirmada');
  var pac = paciente_(ctx, p.patientId);
  var para = destinatarios_(pac);
  if (para.length && MailApp.getRemainingDailyQuota() > para.length + 1) {
    enviar_(ctx, para, assuntoResposta_(a.status, x), emailResposta_(ctx, pac, x, a.status));
  }
  var aviso = valido_(ctx.clinica.email) ? ctx.clinica.email : Session.getEffectiveUser().getEmail();
  if (a.status !== 'confirmada' && MailApp.getRemainingDailyQuota() > 1) {
    enviar_(ctx, [aviso], (a.status === 'cancelou' ? 'Cancelamento: ' : 'Pedido de reagendamento: ') + (p.patientName || 'paciente') + ' · ' + quando.curto,
      emailAvisoClinica_(ctx, pac, x, a.status, recado), true);
  }
  return { ok: true, status: a.status, titulo: tituloFeito_(a.status), msg: textoFeito_(a.status, quando) };
}

/* Dados da sessão para a página de confirmação que fica no site da clínica (r.html). */
function infoSessao_(token) {
  var alvo = abrir_(token);
  if (!alvo.ok) return { ok: false, titulo: alvo.titulo, msg: alvo.msg };
  var ctx = contexto_(), x = { sala: alvo.sala, ev: alvo.ev, p: priv_(alvo.ev) }, q = quando_(x), c = ctx.clinica;
  return {
    ok: true, clinica: { nome: c.nome, telefone: c.telefone || '', instagram: c.instagram || '' },
    sessao: { semana: q.semana, data: q.data, hora: q.hora, duracao: q.duracao, paciente: x.p.patientName || '', profissionais: profs_(x), sala: alvo.ev.location || '', endereco: c.endereco || '', status: x.p.conf || '' }
  };
}

/* Chamado pelo sistema logo ANTES de a clínica cancelar sessões: avisa o responsável. */
function avisoCancelamento_(ids) {
  var lista = ids.split(',').slice(0, 60);
  var cache = CacheService.getScriptCache();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;
  try {
    var ctx = contexto_(), grupos = {}, ordem = [], agora = Date.now();
    lista.forEach(function (id) {
      var partes = id.split('.');
      if (partes.length !== 2 || !CONFIG.ROOMS[partes[0]] || cache.get('av' + partes[1])) return;
      var ev;
      try { ev = Calendar.Events.get(CONFIG.ROOMS[partes[0]], partes[1]); } catch (e) { return; }
      if (!ev || ev.status === 'cancelled' || !ev.start || !ev.start.dateTime || Date.parse(ev.end.dateTime) < agora) return;
      var p = priv_(ev);
      if (!/^\d{4}-/.test(p.mailSent || '') || p.conf === 'cancelou') return;   // só avisa quem recebeu o agendamento e não cancelou sozinho
      var ped = Date.parse(p.avisoPed || '');
      if (isNaN(ped) || agora - ped > 30 * 60000 || ped - agora > 5 * 60000) return;   // só a equipe marca a agenda: sem a marca recente, não manda
      cache.put('av' + partes[1], '1', 21600);
      var k = (p.seriesId || ev.id) + '|' + p.patientId;
      if (!grupos[k]) { grupos[k] = []; ordem.push(k); }
      grupos[k].push({ sala: { key: partes[0], cal: CONFIG.ROOMS[partes[0]] }, ev: ev, p: p });
    });
    for (var i = 0; i < ordem.length; i++) {
      var g = grupos[ordem[i]].sort(porInicio_);
      var pac = paciente_(ctx, g[0].p.patientId), para = destinatarios_(pac);
      if (!para.length) continue;
      if (!comercial_() || MailApp.getRemainingDailyQuota() < para.length) { enfileira_({ para: para, assunto: assuntoCancelada_(g), html: emailCancelada_(ctx, pac, g) }); continue; }
      enviar_(ctx, para, assuntoCancelada_(g), emailCancelada_(ctx, pac, g));
    }
  } finally { lock.releaseLock(); }
}

/* ---------------------------------------------------------------- anamnese pelo link */

var ANAM_DIAS = 15;
/* Respostas da ficha (vêm por POST da página a.html do site). */
function doPost(e) {
  var corpo = {};
  try { corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, titulo: 'Não deu certo', msg: 'Tente enviar de novo.' }); }
  if (corpo.a === 'contador') {
    try { return json_(contador_(corpo.m, corpo.arquivo, corpo.nome)); }
    catch (err) { prop_('ERRO', 'Envio ao contador: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, msg: 'Não consegui enviar: ' + ((err && err.message) || err) }); }
  }
  if (corpo.a === 'evo') {
    try { return json_(salvarEvo_(corpo.c, corpo.dados || {})); }
    catch (err) { prop_('ERRO', 'Evolução por link: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, titulo: 'Não foi salvo', msg: 'Nada foi perdido: suas respostas continuam aqui. Toque em Enviar de novo em instantes.' }); }
  }
  if (corpo.a === 'cad') {
    try { return json_(salvarCad_(corpo.c, corpo.dados || {})); }
    catch (err) { prop_('ERRO', 'Ficha de cadastro: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, titulo: 'Não foi enviado', msg: 'Nada foi perdido: suas respostas continuam aqui. Toque em Enviar de novo em instantes.' }); }
  }
  if (corpo.a === 'cad_recep') {
    try { return json_(recepcaoCad_(corpo.c)); }
    catch (err) { prop_('ERRO', 'Ficha de cadastro: ' + String((err && err.message) || err).slice(0, 250)); return json_({ ok: false, titulo: 'Não deu certo', msg: 'Tente de novo em instantes.' }); }
  }
  if (corpo.a === 'anam') {
    try { return json_(salvarAnam_(corpo.t, corpo.dados)); }
    catch (err) { prop_('ERRO', String((err && err.message) || err).slice(0, 300)); return json_({ ok: false, titulo: 'Não deu certo', msg: 'Tente enviar de novo em instantes. Se continuar, fale com a clínica.' }); }
  }
  return json_({ ok: false, titulo: 'Ação inválida', msg: '' });
}

/* ---------- Evolução por link (profissional sem e-mail) ----------
   A equipe gera um código aleatório e grava na sessão, na agenda do profissional (só a equipe escreve ali).
   O link vale 7 dias e serve só pra aquela sessão. Depois de salvo, não serve pra mais nada. */
var EVO_CAB = ['id', 'tipo', 'referente_a', 'appt_id', 'data_atendimento', 'inicio', 'fim', 'sala', 'paciente_id', 'paciente_nome', 'nascimento',
  'presenca', 'intervencao', 'como_chegou', 'como_saiu', 'evolucao', 'autor_email', 'autor_nome', 'criado_em'];
function evoAlvo_(c) {
  c = String(c || '');
  if (!/^[A-Za-z0-9]{12,40}$/.test(c)) return { ok: false, titulo: 'Link inválido', msg: 'Confira se o link chegou inteiro ou peça um novo à clínica.' };
  var eq = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName('Equipe').getDataRange().getDisplayValues(), cab = eq[0] || [];
  for (var i = 1; i < eq.length; i++) {
    var o = {}; cab.forEach(function (k, j) { o[k] = eq[i][j]; });
    if (!o.calendario_id || !o.evolucao_id) continue;
    var r = Calendar.Events.list(o.calendario_id, { privateExtendedProperty: 'evoCode=' + c, singleEvents: true, maxResults: 3, showDeleted: false });
    var ev = (r.items || []).filter(function (x) { return x.status !== 'cancelled'; })[0];
    if (!ev) continue;
    var p = priv_(ev), exp = Date.parse(p.evoCodeExp || '');
    if (isNaN(exp) || Date.now() > exp) return { ok: false, titulo: 'Link vencido', msg: 'Esse link valia 7 dias. Peça um novo à clínica.' };
    return { ok: true, ev: ev, p: p, pessoa: o };
  }
  return { ok: false, titulo: 'Link não encontrado', msg: 'Ele pode ter sido trocado por um novo ou a sessão foi desmarcada. Peça um link novo à clínica.' };
}
function evoAba_(pessoa) { return SpreadsheetApp.openById(pessoa.evolucao_id).getSheetByName('Evolucoes'); }
function evoFeita_(aba, apptId) {
  var v = aba.getDataRange().getDisplayValues(), h = v[0] || [];
  for (var i = 1; i < v.length; i++) if (v[i][h.indexOf('tipo')] === 'registro' && v[i][h.indexOf('appt_id')] === apptId) return { quando: v[i][h.indexOf('criado_em')], id: v[i][h.indexOf('id')] };
  return null;
}
function evoSessao_(al) {
  var ini = Date.parse(al.ev.start.dateTime), fim = Date.parse(al.ev.end.dateTime);
  return { paciente: al.p.patientName || '', nascimento: al.p.nascimento || '', data: dataLocal_(ini),
    inicio: Utilities.formatDate(new Date(ini), FUSO, 'HH:mm'), fim: Utilities.formatDate(new Date(fim), FUSO, 'HH:mm'), sala: al.ev.location || '', profissional: al.pessoa.nome || '' };
}
function infoEvo_(c) {
  var al = evoAlvo_(c);
  if (!al.ok) return al;
  var s = evoSessao_(al), ja = evoFeita_(evoAba_(al.pessoa), al.p.apptId || '');
  if (Date.parse(al.ev.start.dateTime) > Date.now() + 15 * 60000) return { ok: false, titulo: 'A sessão ainda não aconteceu', msg: 'A evolução abre a partir do horário da sessão (' + s.inicio + ' do dia ' + s.data.split('-').reverse().join('/') + ').' };
  return { ok: true, sessao: s, feita: !!ja, quando: ja ? ja.quando : '' };
}
function salvarEvo_(c, d) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, titulo: 'Sistema ocupado', msg: 'Nada foi perdido. Toque em Enviar de novo em alguns segundos.' };
  try {
    var al = evoAlvo_(c);
    if (!al.ok) return al;
    var t = function (v) { return String(v == null ? '' : v).trim().slice(0, 5000); };
    var faltou = d.presenca === 'faltou';
    if (!faltou && (!t(d.intervencao) || !t(d.como_chegou) || !t(d.como_saiu))) return { ok: false, titulo: 'Falta preencher', msg: 'Preencha a intervenção e como a criança chegou e saiu.' };
    var aba = evoAba_(al.pessoa), apptId = al.p.apptId || '';
    var ja = evoFeita_(aba, apptId);
    if (ja) return { ok: true, ja: true, id: ja.id, quando: ja.quando };
    var s = evoSessao_(al), agora = new Date().toISOString(), id = Utilities.getUuid();
    var rec = { id: id, tipo: 'registro', referente_a: '', appt_id: apptId, data_atendimento: s.data, inicio: s.inicio, fim: s.fim, sala: s.sala,
      paciente_id: al.p.patientId || '', paciente_nome: s.paciente, nascimento: s.nascimento, presenca: faltou ? 'faltou' : 'compareceu',
      intervencao: faltou ? '' : t(d.intervencao), como_chegou: faltou ? '' : t(d.como_chegou), como_saiu: faltou ? '' : t(d.como_saiu),
      evolucao: t(d.evolucao), autor_email: String(al.pessoa.email || '').toLowerCase(), autor_nome: (al.pessoa.nome || '') + ' (pelo link)', criado_em: agora };
    var cab = aba.getDataRange().getDisplayValues()[0] || EVO_CAB;
    var linha = cab.map(function (k) { return rec[k] == null ? '' : rec[k]; });
    var n = aba.getLastRow() + 1;
    aba.getRange(n, 1, 1, linha.length).setNumberFormat('@').setValues([linha]);
    SpreadsheetApp.flush();
    if (!evoFeita_(aba, apptId)) return { ok: false, titulo: 'Não foi salvo', msg: 'Nada foi perdido: suas respostas continuam aqui. Toque em Enviar de novo.' };
    try { Calendar.Events.patch({ extendedProperties: { private: { evoCodeUsado: agora } } }, al.pessoa.calendario_id, al.ev.id); } catch (e) { /* segue */ }
    try { CacheService.getScriptCache().remove('evoSync'); evolucoes_(); } catch (e) { /* o gatilho pinta depois */ }
    return { ok: true, id: id, quando: agora };
  } finally { lock.releaseLock(); }
}

/* ---------- Recebimentos do mês pro contador ----------
   O sistema monta a planilha já protegida por senha (a senha é combinada com o contador por fora, nunca vai no e-mail).
   O robô só manda se a equipe pediu há pouco (marca no financeiro, que só administrador e gerente editam)
   e sempre pro e-mail do contador cadastrado lá. O texto do e-mail não leva nome nem CPF. */
function contador_(ym, arquivo, nome) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return { ok: false, msg: 'Mês inválido.' };
  if (!arquivo || typeof arquivo !== 'string' || arquivo.length > 8000000) return { ok: false, msg: 'Arquivo ausente ou grande demais.' };
  if (!/^[\w .-]{1,80}\.xlsx$/.test(nome || '')) return { ok: false, msg: 'Nome de arquivo inválido.' };
  var c = clinica_();
  if (!c.finId || !c.recId) return { ok: false, msg: 'O financeiro ainda não foi criado.' };
  var conf = SpreadsheetApp.openById(c.finId).getSheetByName('Config'), cv = conf.getDataRange().getDisplayValues(), k = {};
  cv.forEach(function (r) { if (r[0]) k[r[0]] = r[1]; });
  var ped = Date.parse(k.envio_pedido || '');
  if (isNaN(ped) || Date.now() - ped > 10 * 60000 || k.envio_mes !== ym) return { ok: false, msg: 'Pedido de envio não encontrado. Tente de novo pelo sistema.' };
  if (!valido_(k.contador_email)) return { ok: false, msg: 'E-mail do contador não cadastrado.' };
  var bytes = Utilities.base64Decode(arquivo);
  if (!(bytes.length > 8 && (bytes[0] & 255) === 0xD0 && (bytes[1] & 255) === 0xCF)) return { ok: false, msg: 'A planilha precisa estar protegida por senha.' };   // arquivo do Office criptografado
  /* conta e soma direto da planilha de recebimentos, sem dados pessoais */
  var rv = SpreadsheetApp.openById(c.recId).getSheetByName('Recebimentos').getDataRange().getDisplayValues(), rh = rv[0] || [];
  var num = function (v) { var x = String(v || '').replace(/[^0-9,.-]/g, ''); if (x.indexOf(',') >= 0) x = x.replace(/\./g, '').replace(',', '.'); return Number(x) || 0; };
  var n = 0, total = 0;
  rv.slice(1).forEach(function (r) {
    var o = {}; rh.forEach(function (h, j) { o[h] = r[j]; });
    if (!o.id || o.cancelado || o.status === 'aberto' || String(o.data || '').slice(0, 7) !== ym) return;
    n++; total += num(o.valor);
  });
  total = Math.round(total * 100) / 100;
  var reais = function (v) { return v.toFixed(2).replace('.', ','); };
  var meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var mesNome = meses[Number(ym.slice(5)) - 1] + '/' + ym.slice(0, 4);
  var html = '<p>Olá' + (k.contador_nome ? ', ' + esc_(k.contador_nome) : '') + '!</p><p>Segue em anexo a planilha de recebimentos de <b>' + mesNome + '</b> do ' + esc_(c.nome) + (c.cnpj ? ' (CNPJ ' + esc_(c.cnpj) + ')' : '') +
    ' para emissão das notas: <b>' + n + ' pagamento(s)</b>, total de <b>R$ ' + reais(total) + '</b>. Cada linha da planilha é um pagamento, ou seja, uma nota.</p>' +
    '<p>A planilha está <b>protegida por senha</b>. É a senha que combinamos com você por fora do e-mail. Se não tiver, fale com a clínica.</p>' +
    '<p style="color:#5f6d80;font-size:12px">Enviado pelo sistema da clínica. Dúvidas, responda este e-mail.</p>';
  enviar_(contexto_(), [k.contador_email], 'Recebimentos de ' + mesNome + ' · ' + c.nome, html, false,
    [Utilities.newBlob(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nome)]);
  var agora = new Date().toISOString();
  [['envio_pedido', ''], ['envio_feito', agora], ['envio_feito_mes', ym], ['envio_feito_para', k.contador_email]].forEach(function (kv) {
    var i = -1; for (var j = 0; j < cv.length; j++) if (cv[j][0] === kv[0]) { i = j; break; }
    if (i >= 0) conf.getRange(i + 1, 2).setValue(kv[1]); else { conf.getRange(cv.length + 1, 1, 1, 2).setValues([kv]); cv.push(kv); }
  });
  return { ok: true, n: n, total: total, para: k.contador_email };
}

function pacientesAba_() { return SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName('Pacientes'); }
function linhaPaciente_(id) {
  var v = pacientesAba_().getDataRange().getDisplayValues(), cab = v[0] || [];
  for (var i = 1; i < v.length; i++) {
    var o = {}; cab.forEach(function (k, j) { o[k] = v[i][j]; });
    if (o.id === id) return { linha: i + 1, cab: cab, p: o };
  }
  return null;
}
function gravaPaciente_(lp, campos) {
  var aba = pacientesAba_();
  // como texto: o Google não pode transformar a data em outro formato
  Object.keys(campos).forEach(function (k) { var c = lp.cab.indexOf(k); if (c >= 0) aba.getRange(lp.linha, c + 1).setNumberFormat('@').setValue(campos[k]); });
}
/* Link curto: um código aleatório de 10 letras, guardado no cadastro do paciente. Pedido novo troca o código. */
function codigoAnam_() {
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', out = '';
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now());
  for (var i = 0; i < 10; i++) out += abc.charAt(((b[i] % 256) + 256) % abc.length);
  return out;
}
function linkAnam_(codigo) { return CONFIG.SITE + '/a.html?c=' + codigo; }
function enviadoMs_(p) { return Date.parse(String(p.anam_enviado || '').replace(/^sem-email\s*/, '')); }
function abrirAnam_(token) {
  token = String(token || '');
  var erro = { ok: false, titulo: 'Link inválido', msg: 'Esse link não é válido. Peça um novo link para a clínica.' };
  var lp = null, ms;
  if (/^[A-Za-z0-9]{10}$/.test(token)) {
    var v = pacientesAba_().getDataRange().getDisplayValues(), cab = v[0] || [], cl = cab.indexOf('anam_link'), fim = '?c=' + token;
    for (var i = 1; i < v.length && cl >= 0; i++) {
      if (String(v[i][cl]).slice(-fim.length) === fim) { var o = {}; cab.forEach(function (k, j) { o[k] = v[i][j]; }); lp = { linha: i + 1, cab: cab, p: o }; break; }
    }
    if (!lp) return { ok: false, titulo: 'Link inválido ou trocado', msg: 'Esse link não vale mais. Use o do e-mail ou mensagem mais recente, ou peça um novo para a clínica.' };
    ms = Date.parse(lp.p.anam_pedido || '');
    if (isNaN(ms) || enviadoMs_(lp.p) < ms) return { ok: false, titulo: 'Esse link foi trocado', msg: 'A clínica mandou um link mais novo. Use o do e-mail ou mensagem mais recente.' };
  } else {
    // formato antigo (links mandados antes da versão 1.3)
    var partes = token.split('.');
    if (partes.length !== 4 || partes[0] !== 'a' || !prop_('SEGREDO')) return erro;
    if (assina_(partes.slice(0, 3).join('.')) !== partes[3]) return erro;
    lp = linhaPaciente_(partes[1]);
    if (!lp) return erro;
    ms = Number(partes[2]);
    if (Date.parse(lp.p.anam_pedido || '') !== ms) return { ok: false, titulo: 'Esse link foi trocado', msg: 'A clínica mandou um link mais novo. Use o do e-mail ou mensagem mais recente.' };
  }
  var resp = Date.parse(lp.p.anam_respondida || '');
  if (!isNaN(resp) && resp >= ms) return { ok: false, titulo: 'Ficha já enviada', msg: 'Recebemos as respostas. Obrigado! Se quiser mudar alguma coisa, fale com a clínica.' };
  if (Date.now() - ms > ANAM_DIAS * DIA) return { ok: false, titulo: 'Link vencido', msg: 'Esse link venceu. Peça um novo para a clínica.' };
  return { ok: true, lp: lp, ms: ms };
}
function infoAnam_(token) {
  var a = abrirAnam_(token);
  if (!a.ok) return { ok: false, titulo: a.titulo, msg: a.msg };
  var c = clinica_();
  return { ok: true, paciente: { nome: a.lp.p.nome, nascimento: a.lp.p.nascimento || '' }, clinica: { nome: c.nome, telefone: c.telefone || '', instagram: c.instagram || '' } };
}
function limpaDados_(d) {
  var out = {}, n = 0;
  if (!d || typeof d !== 'object') return out;
  Object.keys(d).slice(0, 120).forEach(function (k) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(k) || k === 'origem' || k === 'encaminhado_por') return;
    var v = d[k];
    if (k === 'marcos' && Array.isArray(v)) { out.marcos = v.slice(0, 20).map(function (m) { return { idade: String((m && m.idade) || '').slice(0, 60), obs: String((m && m.obs) || '').slice(0, 300) }; }); return; }
    if (Array.isArray(v)) { out[k] = v.slice(0, 20).map(function (x) { return String(x).slice(0, 80); }); return; }
    out[k] = String(v == null ? '' : v).slice(0, 4000);
    n += out[k].length;
  });
  return out;
}
function salvarAnam_(token, dados) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, titulo: 'Sistema ocupado', msg: 'Tente enviar de novo em alguns segundos.' };
  try {
    var a = abrirAnam_(token);
    if (!a.ok) return a;
    var d = limpaDados_(dados);
    if (!String(d.queixa || '').trim()) return { ok: false, titulo: 'Falta uma resposta', msg: 'Conte o que trouxe vocês até a clínica (pergunta 2).' };
    var c = clinica_();
    if (!c.anamId) return { ok: false, titulo: 'Ainda não deu', msg: 'A clínica ainda está terminando de ativar essa ficha. Tente de novo mais tarde.' };
    var agora = new Date().toISOString();
    var sh = SpreadsheetApp.openById(c.anamId).getSheetByName('Anamneses');
    var linha = [Utilities.getUuid(), a.lp.p.id, a.lp.p.nome, a.lp.p.nascimento || '', a.lp.p.anam_pedido, agora, JSON.stringify(d), '[]'];
    sh.getRange(sh.getLastRow() + 1, 1, 1, linha.length).setNumberFormat('@').setValues([linha]);
    gravaPaciente_(a.lp, { anam_respondida: agora });
    var ctx = contexto_();
    var aviso = valido_(ctx.clinica.email) ? ctx.clinica.email : Session.getEffectiveUser().getEmail();
    if (MailApp.getRemainingDailyQuota() > 1) {
      enviar_(ctx, [aviso], 'Anamnese respondida: ' + a.lp.p.nome, moldura_(ctx, 'Anamnese respondida',
        '<p style="margin:0 0 14px">O responsável por <b>' + esc_(a.lp.p.nome) + '</b> preencheu a ficha de anamnese pelo link.</p>' +
        '<p style="margin:0;color:' + COR.cinza + ';font-size:13px">Por segurança, as respostas não vêm neste e-mail. Abra o sistema em <b>Pacientes</b>, no cadastro dele, para ler e encaminhar aos profissionais.</p>', true), true);
    }
    return { ok: true, titulo: 'Ficha enviada!', msg: 'Muito obrigado. As respostas chegaram para a equipe do ' + c.nome + '.' };
  } finally { lock.releaseLock(); }
}
/* Pedidos de anamnese feitos no sistema: gera o link e manda por e-mail (se tiver aceite). */
function anamneses_(ctx) {
  var aba = pacientesAba_(), v = aba.getDataRange().getDisplayValues(), cab = v[0] || [];
  if (cab.indexOf('anam_pedido') < 0) return;
  var agora = Date.now();
  for (var i = 1; i < v.length; i++) {
    var p = {}; cab.forEach(function (k, j) { p[k] = v[i][j]; });
    var ms = Date.parse(p.anam_pedido || '');
    if (!p.id || isNaN(ms) || agora - ms > ANAM_DIAS * DIA) continue;
    var resp = Date.parse(p.anam_respondida || '');
    if (!isNaN(resp) && resp >= ms) continue;
    if (enviadoMs_(p) >= ms) continue;            // este pedido já tem link
    var link = linkAnam_(codigoAnam_());
    var lp = { linha: i + 1, cab: cab, p: p };
    var para = destinatarios_(p);
    if (para.length && MailApp.getRemainingDailyQuota() >= para.length) {
      enviar_(ctx, para, 'Ficha de anamnese · ' + ctx.clinica.nome, emailAnam_(ctx, p, link));
      gravaPaciente_(lp, { anam_link: link, anam_enviado: new Date().toISOString() });
    } else {
      gravaPaciente_(lp, { anam_link: link, anam_enviado: 'sem-email ' + new Date().toISOString() });
    }
  }
}
function emailAnam_(ctx, p, link) {
  var nome = p.nome || 'a criança';
  var h = '<p style="margin:0 0 14px">' + ola_(p) + '</p>';
  h += '<p style="margin:0 0 14px">Pra gente conhecer melhor <b>' + esc_(nome) + '</b> antes do atendimento, pedimos que você preencha a ficha de anamnese. Leva uns 15 minutos e dá pra fazer pelo celular.</p>';
  h += '<p style="margin:0 0 18px">As respostas vão só para a equipe da clínica e ajudam os profissionais a se prepararem.</p>';
  h += '<p style="margin:0 0 16px"><a href="' + esc_(link) + '" style="display:inline-block;background:' + COR.verde + ';color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 20px;border-radius:8px">Preencher a ficha</a></p>';
  h += '<p style="margin:0;color:' + COR.cinza + ';font-size:13px">O link vale por ' + ANAM_DIAS + ' dias e só pode ser enviado uma vez. Qualquer dúvida, é só responder este e-mail.</p>';
  return moldura_(ctx, 'Ficha de anamnese', h);
}

/* ---------- Ficha de cadastro pelo link ----------
   A equipe grava um código aleatório (16 letras) no cadastro. O link vale 15 dias e serve uma vez.
   As respostas vão pra aba Fichas e só entram no cadastro quando alguém da equipe confere e aplica. */
var FICHA_DIAS = 15;
var FIC_CAB = ['id', 'paciente_id', 'paciente_nome', 'pedido_em', 'recebido_em', 'dados', 'situacao', 'conferido_por', 'conferido_em'];
function abrirCad_(c) {
  c = String(c || '');
  if (!/^[A-Za-z0-9]{16}$/.test(c)) return { ok: false, titulo: 'Link inválido', msg: 'Confira se o link chegou inteiro ou peça um novo à clínica.' };
  var v = pacientesAba_().getDataRange().getDisplayValues(), cab = v[0] || [], cc = cab.indexOf('cad_codigo'), lp = null;
  for (var i = 1; i < v.length && cc >= 0; i++) {
    if (v[i][cc] === c) { var o = {}; cab.forEach(function (k, j) { o[k] = v[i][j]; }); lp = { linha: i + 1, cab: cab, p: o }; break; }
  }
  if (!lp) return { ok: false, titulo: 'Link inválido ou trocado', msg: 'Esse link não vale mais. Use a mensagem mais recente da clínica ou peça um novo.' };
  var ms = Date.parse(lp.p.cad_pedido || ''), rc = /^recepcao (.+)$/.exec(lp.p.cad_recebida || ''), rec = rc ? NaN : Date.parse(lp.p.cad_recebida || '');
  if (isNaN(ms)) return { ok: false, titulo: 'Link inválido', msg: 'Peça um novo link à clínica.' };
  if (!isNaN(rec) && rec >= ms) return { ok: false, titulo: 'Ficha já enviada', msg: 'Recebemos a ficha. Obrigado! Se precisar mudar alguma coisa, fale com a clínica.', feita: true };
  if (Date.now() - ms > FICHA_DIAS * DIA) return { ok: false, titulo: 'Link vencido', msg: 'Esse link venceu. Peça um novo à clínica.' };
  return { ok: true, lp: lp, ms: ms, recepcao: !!rc && Date.parse(rc[1]) >= ms };
}
/* A família prefere preencher na recepção: a clínica é avisada e o link continua valendo, se mudar de ideia. */
function recepcaoCad_(c) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, titulo: 'Sistema ocupado', msg: 'Tente de novo em alguns segundos.' };
  try {
    var a = abrirCad_(c);
    if (!a.ok) return { ok: false, titulo: a.titulo, msg: a.msg, feita: !!a.feita };
    if (a.recepcao) return { ok: true };
    gravaPaciente_(a.lp, { cad_recebida: 'recepcao ' + new Date().toISOString() });
    try {
      var ctx = contexto_(), aviso = valido_(ctx.clinica.email) ? ctx.clinica.email : Session.getEffectiveUser().getEmail();
      if (MailApp.getRemainingDailyQuota() > 1) enviar_(ctx, [aviso], 'Prefere preencher na recepção: ' + a.lp.p.nome, moldura_(ctx, 'Ficha de cadastro na recepção',
        '<p style="margin:0 0 12px">A família de <b>' + esc_(a.lp.p.nome) + '</b> prefere preencher a ficha de cadastro na recepção.</p><p style="margin:0">Deixe a ficha impressa: no cadastro do paciente, botão "Imprimir ficha (A5)".</p>', true));
    } catch (e) { /* o aviso é extra; já está marcado no cadastro */ }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function infoCad_(c) {
  var a = abrirCad_(c);
  if (!a.ok) return { ok: false, titulo: a.titulo, msg: a.msg, feita: !!a.feita };
  var p = a.lp.p, k = clinica_();
  return { ok: true, recepcao: a.recepcao, paciente: { nome: p.nome, nascimento: p.nascimento || '', responsavel: p.responsavel || '', telefone: p.telefone || '', email1: p.email1 || '', email2: p.email2 || '', aceita: p.aceita_email === 'sim' },
    vence: new Date(a.ms + FICHA_DIAS * DIA).toISOString(), clinica: { nome: k.nome, telefone: k.telefone || '', instagram: k.instagram || '' } };
}
function cpfOk_(s) {
  var d = String(s || '').replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (var t = 9; t < 11; t++) { var soma = 0; for (var i = 0; i < t; i++) soma += Number(d.charAt(i)) * (t + 1 - i); if ((soma * 10) % 11 % 10 !== Number(d.charAt(t))) return false; }
  return true;
}
function validaCad_(d) {
  var t = function (k, n) { return String(d[k] == null ? '' : d[k]).replace(/\s+/g, ' ').trim().slice(0, n || 120); };
  var o = { nome: t('nome'), nascimento: t('nascimento', 10), responsavel: t('responsavel'), telefone: t('telefone', 25), email1: t('email1').toLowerCase(), email2: t('email2').toLowerCase(),
    aceita_email: d.aceita_email === '1' ? '1' : '', fin_mesmo: d.fin_mesmo === '1' ? '1' : '', resp_fin: t('resp_fin'), resp_cpf: t('resp_cpf', 20), resp_cep: t('resp_cep', 10),
    resp_rua: t('resp_rua'), resp_numero: t('resp_numero', 20), resp_compl: t('resp_compl', 60), resp_bairro: t('resp_bairro'), resp_cidade: t('resp_cidade'), resp_uf: t('resp_uf', 2).toUpperCase() };
  if (o.fin_mesmo) o.resp_fin = '';
  if (o.email2 === o.email1) o.email2 = '';
  var falta = function (m) { return { erro: m }; };
  if (o.nome.length < 3) return falta('Preencha o nome completo da criança.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.nascimento) || o.nascimento > dataLocal_(Date.now()) || o.nascimento < '1990-01-01') return falta('Confira a data de nascimento.');
  if (o.responsavel.length < 3) return falta('Preencha o nome do responsável.');
  var tel = o.telefone.replace(/\D/g, '');
  if (tel.length < 10 || tel.length > 13) return falta('Confira o WhatsApp, com DDD.');
  if (o.email1 && !valido_(o.email1)) return falta('Confira o e-mail.');
  if (o.email2 && !valido_(o.email2)) return falta('Confira o segundo e-mail.');
  if (o.aceita_email && !o.email1 && !o.email2) return falta('Pra receber por e-mail, preencha um e-mail.');
  if (!o.fin_mesmo && o.resp_fin.length < 3) return falta('Preencha o nome de quem paga.');
  if (!cpfOk_(o.resp_cpf)) return falta('O CPF não está certo. Confira os números.');
  var cep = o.resp_cep.replace(/\D/g, '');
  if (cep.length !== 8) return falta('O CEP tem 8 números.');
  o.resp_cep = cep.slice(0, 5) + '-' + cep.slice(5);
  var dd = o.resp_cpf.replace(/\D/g, ''); o.resp_cpf = dd.slice(0, 3) + '.' + dd.slice(3, 6) + '.' + dd.slice(6, 9) + '-' + dd.slice(9);
  if (!o.resp_rua || !o.resp_numero || !o.resp_bairro || !o.resp_cidade || !/^[A-Z]{2}$/.test(o.resp_uf)) return falta('Complete o endereço: rua, número, bairro, cidade e UF.');
  if (d.lgpd !== '1') return falta('Marque que você leu como a clínica usa os dados.');
  return { ok: true, d: o };
}
function salvarCad_(c, dados) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, titulo: 'Sistema ocupado', msg: 'Tente enviar de novo em alguns segundos.' };
  try {
    var a = abrirCad_(c);
    if (!a.ok) return { ok: false, titulo: a.titulo, msg: a.msg, feita: !!a.feita };
    var v = validaCad_(dados || {});
    if (!v.ok) return { ok: false, titulo: 'Falta uma informação', msg: v.erro };
    var ss = SpreadsheetApp.openById(CONFIG.SHEET_ID), aba = ss.getSheetByName('Fichas');
    if (!aba) { aba = ss.insertSheet('Fichas'); aba.getRange(1, 1, 1, FIC_CAB.length).setValues([FIC_CAB]); }
    var agora = new Date().toISOString(), id = Utilities.getUuid();
    v.d.lgpd_em = agora;
    var linha = [id, a.lp.p.id, a.lp.p.nome, a.lp.p.cad_pedido, agora, JSON.stringify(v.d), '', '', ''];
    aba.getRange(aba.getLastRow() + 1, 1, 1, linha.length).setNumberFormat('@').setValues([linha]);
    gravaPaciente_(a.lp, { cad_recebida: agora });
    try {
      var ctx = contexto_(), aviso = valido_(ctx.clinica.email) ? ctx.clinica.email : Session.getEffectiveUser().getEmail();
      if (MailApp.getRemainingDailyQuota() > 1) enviar_(ctx, [aviso], 'Ficha de cadastro recebida: ' + a.lp.p.nome, moldura_(ctx, 'Ficha de cadastro recebida',
        '<p style="margin:0 0 12px">A família de <b>' + esc_(a.lp.p.nome) + '</b> enviou a ficha de cadastro.</p><p style="margin:0">Abra o cadastro no sistema pra conferir e aplicar. Nada muda no cadastro antes disso.</p>', true));
    } catch (e) { /* o aviso é extra; a ficha já está salva */ }
    return { ok: true, quando: agora, id: id };
  } finally { lock.releaseLock(); }
}

/* ---------------------------------------------------------------- rotina (a cada 10 min) */

/* Horário comercial: e-mail pra família só de segunda a sexta, 8h às 18h, e sábado, 8h às 12h.
   Fora disso nada sai: agendamento, lembrete e anamnese esperam; aviso de cancelamento entra numa fila. */
var COMERCIAL = { semana: [8, 18], sabado: [8, 12] };
function comercial_(ms) {
  var d = new Date(ms || Date.now());
  var dia = Number(Utilities.formatDate(d, FUSO, 'u')), h = Number(Utilities.formatDate(d, FUSO, 'H'));   // u: 1 = segunda ... 7 = domingo
  var f = dia <= 5 ? COMERCIAL.semana : dia === 6 ? COMERCIAL.sabado : null;
  return !!f && h >= f[0] && h < f[1];
}
function fila_() { try { return JSON.parse(prop_('FILA') || '[]'); } catch (e) { return []; } }
function enfileira_(item) { var f = fila_(); f.push(item); prop_('FILA', JSON.stringify(f).slice(0, 400000)); }
function filaEnvia_(ctx) {
  var f = fila_(); if (!f.length) return;
  var resto = [];
  f.forEach(function (x) {
    if (MailApp.getRemainingDailyQuota() < x.para.length) { resto.push(x); return; }
    try { enviar_(ctx, x.para, x.assunto, x.html); } catch (e) { resto.push(x); }
  });
  prop_('FILA', JSON.stringify(resto));
}

function processar(serieOk) {
  if (!prop_('INSTALADO')) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var ctx = contexto_();
    if (comercial_()) {
      filaEnvia_(ctx);
      agendamentos_(ctx, typeof serieOk === 'string' ? serieOk : '');
      lembretes_(ctx);
      anamneses_(ctx);
    }
    try { evolucoes_(); } catch (e) { ctx.erro = ctx.erro || ('Status das sessões: ' + ((e && e.message) || e)); }
    prop_('ULTIMO', new Date().toISOString());
    prop_('ERRO', ctx.erro || '');
  } catch (err) {
    prop_('ERRO', String((err && err.message) || err).slice(0, 300));
    throw err;
  } finally { lock.releaseLock(); }
}

/* Pinta a sessão na agenda: evo=ok quando todos os profissionais evoluíram, evo=faltou quando alguém registrou falta.
   Lê as planilhas de evolução de quem atende (a conta da clínica tem acesso a todas). */
function evolucoes_() {
  var cache = CacheService.getScriptCache();
  if (cache.get('evoSync')) return;
  cache.put('evoSync', '1', 240);
  var eq = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName('Equipe').getDataRange().getDisplayValues();
  var cab = eq[0] || [], iE = cab.indexOf('email'), iA = cab.indexOf('ativo'), iV = cab.indexOf('evolucao_id');
  var reg = {};   // appt_id -> { email: 'ok' | 'faltou' }
  eq.slice(1).forEach(function (r) {
    if (!r[iV]) return;
    try {
      var v = SpreadsheetApp.openById(r[iV]).getSheetByName('Evolucoes').getDataRange().getDisplayValues();
      var h = v[0] || [], iT = h.indexOf('tipo'), iP = h.indexOf('appt_id'), iPr = h.indexOf('presenca');
      var dono = String(r[iE] || '').toLowerCase().trim();
      v.slice(1).forEach(function (x) {
        if (x[iT] !== 'registro' || !x[iP]) return;
        reg[x[iP]] = reg[x[iP]] || {};
        reg[x[iP]][dono] = x[iPr] === 'faltou' ? 'faltou' : 'ok';
      });
    } catch (e) { /* planilha sem acesso: pula */ }
  });
  var agora = Date.now();
  salas_().forEach(function (s) {
    listar_(s.cal, agora - 45 * DIA, agora + DIA).forEach(function (ev) {
      var p = priv_(ev), r = reg[p.apptId];
      if (!r || !ev.start || !ev.start.dateTime) return;
      var ther = [];
      try { ther = JSON.parse(p.ther || '[]').map(function (t) { return String(t.e || '').toLowerCase().trim(); }); } catch (e) { /* */ }
      if (!ther.length) return;
      var vals = ther.map(function (e) { return r[e] || ''; });
      var novo = vals.indexOf('faltou') >= 0 ? 'faltou' : vals.every(function (x) { return x === 'ok'; }) ? 'ok' : '';
      if (novo && novo !== (p.evo || '')) Calendar.Events.patch({ extendedProperties: { private: { evo: novo } } }, s.cal, ev.id);
    });
  });
}

/* Família cancelou ou pediu reagendamento: a sessão sai das evoluções pendentes do profissional. */
function semEvo_(p, evId, sim) {
  var ther = [];
  try { ther = JSON.parse(p.ther || '[]'); } catch (e) { /* */ }
  ther.forEach(function (t) { if (t.c) { try { Calendar.Events.patch({ extendedProperties: { private: { semEvo: sim ? '1' : '' } } }, t.c, evId); } catch (e) { /* segue */ } } });
}

function agendamentos_(ctx, serieOk) {
  var desde = Date.parse(prop_('DESDE') || new Date().toISOString());
  var agora = Date.now();
  var grupos = {}, ordem = [];
  salas_().forEach(function (s) {
    listar_(s.cal, agora, agora + 120 * DIA).forEach(function (ev) {
      var p = priv_(ev);
      if ((p.mailSent && p.mailSent !== 'sem-email') || p.conf === 'cancelou' || !ev.start || !ev.start.dateTime) return;
      var criado = Date.parse(ev.created);
      if (criado < desde) return;
      var serie = p.seriesId || ev.id;
      if (agora - criado < 120000 && serie !== serieOk) return;   // pode estar no meio da marcação
      var k = serie + '|' + p.patientId;
      if (!grupos[k]) { grupos[k] = []; ordem.push(k); }
      grupos[k].push({ sala: s, ev: ev, p: p });
    });
  });
  for (var i = 0; i < ordem.length; i++) {
    var g = grupos[ordem[i]].sort(porInicio_);
    var pac = paciente_(ctx, g[0].p.patientId);
    var para = destinatarios_(pac);
    if (!para.length) continue;   // sem e-mail ou sem aceite: espera. Se a clínica marcar o aceite depois, o aviso sai com as sessões que ainda vão acontecer
    if (MailApp.getRemainingDailyQuota() < para.length) { ctx.erro = 'A cota diária de e-mails do Google acabou. Os envios continuam amanhã.'; return; }
    var anexos = semanal_(g) || g.length === 1 ? [ics_(ctx, g)] : g.map(function (x) { return ics_(ctx, [x]); });
    enviar_(ctx, para, assuntoAgendamento_(g), emailAgendamento_(ctx, pac, g, false), false, anexos);
    var feito = new Date().toISOString(), tipo = g.length > 1 ? 'serie' : 'unica';
    g.forEach(function (x) { marca_(x, { mailSent: feito, mailKind: tipo }); });
  }
}

function lembretes_(ctx) {
  if (!comercial_()) return;
  var sabado = Utilities.formatDate(new Date(), FUSO, 'u') === '6';   // domingo não tem envio: no sábado lembra de segunda também
  var amanha = Date.parse(dataLocal_(Date.now() + DIA) + 'T00:00:00-03:00');
  var desde = Date.parse(prop_('DESDE') || new Date().toISOString());
  var grupos = {}, ordem = [];
  salas_().forEach(function (s) {
    listar_(s.cal, amanha, amanha + (sabado ? 2 : 1) * DIA).forEach(function (ev) {
      var p = priv_(ev);
      if (p.remSent || p.conf === 'cancelou' || p.conf === 'nao_vem' || !ev.start || !ev.start.dateTime) return;
      if (Date.parse(ev.start.dateTime) < amanha) return;
      if (!p.mailSent && Date.parse(ev.created) >= desde) return;   // o aviso de agendamento sai primeiro
      var k = p.patientId || ev.id;
      if (!grupos[k]) { grupos[k] = []; ordem.push(k); }
      grupos[k].push({ sala: s, ev: ev, p: p });
    });
  });
  for (var i = 0; i < ordem.length; i++) {
    var g = grupos[ordem[i]].sort(porInicio_);
    // acabou de receber o aviso de agendamento com os botões: não precisa de outro e-mail
    var juntos = g.every(function (x) { return x.p.mailKind === 'unica' && /^\d{4}-/.test(x.p.mailSent || '') && Date.now() - Date.parse(x.p.mailSent) < 12 * 3600000; });
    if (juntos) { g.forEach(function (x) { marca_(x, { remSent: 'junto' }); }); continue; }
    var pac = paciente_(ctx, g[0].p.patientId);
    var para = destinatarios_(pac);
    if (!para.length) { g.forEach(function (x) { marca_(x, { remSent: 'sem-email' }); }); continue; }
    if (MailApp.getRemainingDailyQuota() < para.length) { ctx.erro = 'A cota diária de e-mails do Google acabou. Os envios continuam amanhã.'; return; }
    enviar_(ctx, para, assuntoLembrete_(g), emailLembrete_(ctx, pac, g, false));
    var feito = new Date().toISOString();
    g.forEach(function (x) { marca_(x, { remSent: feito }); });
  }
}

/* ---------------------------------------------------------------- e-mails */

function assuntoAgendamento_(g) {
  var q = quando_(g[0]);
  if (g.length > 1) return 'Sessões agendadas de ' + (g[0].p.patientName || 'paciente') + ' · a partir de ' + q.curto;
  return 'Sessão agendada: ' + q.diaCurto + ' às ' + q.hora + ' · Espaço LivreMente';
}
function assuntoLembrete_(g) {
  var q = quando_(g[0]);
  return 'Lembrete: sessão amanhã às ' + q.hora + ' · confirme sua presença';
}
function assuntoResposta_(status, x) {
  var q = quando_(x);
  if (status === 'confirmada') return 'Presença confirmada · ' + q.diaCurto + ' às ' + q.hora;
  if (status === 'reagendar') return 'Recebemos seu pedido de reagendamento';
  return 'Cancelamento registrado · ' + q.diaCurto + ' às ' + q.hora;
}

function emailAgendamento_(ctx, pac, g, exemplo) {
  var nome = g[0].p.patientName || 'seu filho(a)';
  var h = '<p style="margin:0 0 14px">' + ola_(pac) + '</p>';
  if (g.length === 1) {
    h += '<p style="margin:0 0 18px">A sessão de <b>' + esc_(nome) + '</b> está agendada. Ficamos muito felizes em receber vocês no Espaço LivreMente!</p>';
    h += cartaoSessao_(ctx, g[0], true, exemplo);
    h += '<p style="margin:16px 0 0">' + botaoAgenda_(ctx, g) + '</p>';
    h += '<p style="margin:14px 0 0;color:' + COR.cinza + ';font-size:13px">Um dia antes, a gente manda um lembrete. Se puder, já confirme pelo botão acima: isso ajuda muito a organizar a agenda.</p>';
  } else {
    h += '<p style="margin:0 0 18px">As sessões de <b>' + esc_(nome) + '</b> estão agendadas. Ficamos muito felizes em receber vocês no Espaço LivreMente!</p>';
    h += tabelaSerie_(g);
    h += '<p style="margin:16px 0 0">' + botaoAgenda_(ctx, g) + '</p>';
    h += '<p style="margin:14px 0 0;color:' + COR.cinza + ';font-size:13px">Um dia antes de cada sessão, você recebe um lembrete com os botões para confirmar, reagendar ou cancelar.</p>';
  }
  return moldura_(ctx, g.length > 1 ? 'Sessões agendadas' : 'Sessão agendada', h);
}

function emailLembrete_(ctx, pac, g, exemplo) {
  var nome = g[0].p.patientName || 'seu filho(a)';
  var h = '<p style="margin:0 0 14px">' + ola_(pac) + '</p>';
  h += '<p style="margin:0 0 18px">Passando pra lembrar ' + (g.length > 1 ? 'das sessões' : 'da sessão') + ' de <b>' + esc_(nome) + '</b> amanhã. Confirmar a presença ajuda a gente a organizar a agenda.</p>';
  g.forEach(function (x, i) { h += (i ? '<div style="height:12px"></div>' : '') + cartaoSessao_(ctx, x, true, exemplo); });
  h += '<p style="margin:18px 0 0;color:' + COR.cinza + ';font-size:13px">Avisos com pelo menos 24 horas de antecedência ajudam a gente a oferecer o horário para outra família.</p>';
  return moldura_(ctx, 'Lembrete da sessão', h);
}

function emailResposta_(ctx, pac, x, status) {
  var h = '<p style="margin:0 0 14px">' + ola_(pac) + '</p>';
  h += '<p style="margin:0 0 18px">' + textoFeito_(status, quando_(x)) + '</p>';
  h += cartaoSessao_(ctx, x, false, false, status);
  if (status !== 'confirmada') h += '<p style="margin:18px 0 0;color:' + COR.cinza + ';font-size:13px">Se preferir, é só responder este e-mail ou chamar a gente no WhatsApp.</p>';
  return moldura_(ctx, tituloFeito_(status), h);
}

function assuntoCancelada_(g) {
  var q = quando_(g[0]);
  return g.length > 1 ? 'Sessões canceladas de ' + (g[0].p.patientName || 'paciente') + ' · a partir de ' + q.curto : 'Sessão cancelada: ' + q.diaCurto + ' às ' + q.hora + ' · Espaço LivreMente';
}
function emailCancelada_(ctx, pac, g) {
  var h = '<p style="margin:0 0 14px">' + ola_(pac) + '</p>';
  h += '<p style="margin:0 0 18px">' + (g.length > 1 ? 'Precisamos cancelar as sessões abaixo.' : 'Precisamos cancelar a sessão abaixo.') + ' Pedimos desculpas pelo transtorno. Se for remarcada, você recebe um novo aviso com o novo horário.</p>';
  h += g.length > 1 ? tabelaSerie_(g) : cartaoSessao_(ctx, g[0], false, false, 'clinica');
  h += '<p style="margin:18px 0 0;color:' + COR.cinza + ';font-size:13px">Se você tinha adicionado a sessão à sua agenda, pode apagar o evento por lá. Qualquer dúvida, é só responder este e-mail ou chamar a gente no WhatsApp.</p>';
  return moldura_(ctx, g.length > 1 ? 'Sessões canceladas' : 'Sessão cancelada', h);
}

function emailAvisoClinica_(ctx, pac, x, status, recado) {
  var q = quando_(x);
  var h = '<p style="margin:0 0 14px"><b>' + esc_(x.p.patientName || 'Paciente') + '</b> ' + (status === 'cancelou' ? 'cancelou' : 'pediu para reagendar') + ' a sessão de ' + esc_(q.longo) + ' pelo e-mail.</p>';
  if (recado) h += '<p style="margin:0 0 14px;padding:12px 14px;background:' + COR.fundo + ';border-radius:8px"><b>Recado:</b> ' + esc_(recado) + '</p>';
  h += cartaoSessao_(ctx, x, false, false, status);
  var cont = [];
  if (pac && pac.responsavel) cont.push('Responsável: ' + esc_(pac.responsavel));
  if (pac && pac.telefone) cont.push('Telefone: ' + esc_(pac.telefone));
  if (cont.length) h += '<p style="margin:16px 0 0">' + cont.join('<br>') + '</p>';
  h += '<p style="margin:16px 0 0;color:' + COR.cinza + ';font-size:13px">A sessão continua na agenda. Abra o sistema em <b>Confirmações</b> para ' + (status === 'cancelou' ? 'liberar o horário' : 'remarcar') + '.</p>';
  return moldura_(ctx, status === 'cancelou' ? 'Cancelamento pelo e-mail' : 'Pedido de reagendamento', h, true);
}

function cartaoSessao_(ctx, x, comBotoes, exemplo, statusFinal) {
  var q = quando_(x);
  var conf = statusFinal || x.p.conf || '';
  var linha = function (r, v) {
    return '<tr><td style="padding:7px 0;color:' + COR.cinza + ';font-size:13px;width:92px;vertical-align:top">' + r + '</td><td style="padding:7px 0;font-size:15px;color:' + COR.texto + '">' + v + '</td></tr>';
  };
  var h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ' + COR.linha + ';border-radius:12px;border-collapse:separate">';
  h += '<tr><td style="padding:18px 20px 6px">';
  h += '<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:' + COR.azul + ';font-weight:700">' + esc_(q.semana) + '</div>';
  h += '<div style="font-size:24px;font-weight:700;color:' + COR.navy + ';margin:2px 0 6px">' + esc_(q.data) + ' · ' + esc_(q.hora) + '</div>';
  h += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">';
  h += linha('Paciente', esc_(x.p.patientName || ''));
  h += linha('Duração', q.duracao + ' minutos (até ' + q.fim + ')');
  h += linha(profs_(x).length > 1 ? 'Profissionais' : 'Profissional', profs_(x).map(esc_).join('<br>'));
  h += linha('Sala', esc_(x.ev.location || ''));
  if (ctx.clinica.endereco) h += linha('Endereço', esc_(ctx.clinica.endereco));
  h += '</table></td></tr>';
  if (conf === 'confirmada' && !statusFinal && comBotoes) {
    h += '<tr><td style="padding:6px 20px 18px"><div style="background:#e7f4ec;color:' + COR.verde + ';border-radius:8px;padding:10px 14px;font-weight:700;font-size:14px">✓ Presença já confirmada</div>';
    h += '<div style="font-size:13px;margin-top:10px;color:' + COR.cinza + '">Precisa mudar? <a href="' + link_(x, 'reagendar', exemplo) + '" style="color:' + COR.azul + '">Reagendar</a> · <a href="' + link_(x, 'cancelar', exemplo) + '" style="color:' + COR.azul + '">Cancelar</a></div></td></tr>';
  } else if (statusFinal) {
    var cores = { confirmada: ['#e7f4ec', COR.verde, '✓ Presença confirmada'], reagendar: ['#fff4e0', '#8a5a00', 'Pedido de reagendamento recebido'], cancelou: ['#fdecea', COR.vermelho, 'Cancelamento registrado'], clinica: ['#fdecea', COR.vermelho, 'Sessão cancelada pela clínica'] }[statusFinal];
    h += '<tr><td style="padding:6px 20px 18px"><div style="background:' + cores[0] + ';color:' + cores[1] + ';border-radius:8px;padding:10px 14px;font-weight:700;font-size:14px">' + cores[2] + '</div></td></tr>';
  } else if (comBotoes) {
    h += '<tr><td style="padding:10px 20px 20px">' + botoes_(x, exemplo) + '</td></tr>';
  } else {
    h += '<tr><td style="height:12px"></td></tr>';
  }
  return h + '</table>';
}

function botoes_(x, exemplo) {
  var b = function (acao, txt, bg, fg, borda) {
    return '<a href="' + link_(x, acao, exemplo) + '" style="display:inline-block;background:' + bg + ';color:' + fg + ';border:1px solid ' + borda + ';text-decoration:none;font-weight:700;font-size:14px;padding:11px 15px;border-radius:8px;margin:0 6px 8px 0">' + txt + '</a>';
  };
  return b('confirmar', '✓ Confirmar presença', COR.verde, '#ffffff', COR.verde) +
    b('reagendar', 'Preciso reagendar', '#ffffff', COR.navy, '#cdd7e2') +
    b('cancelar', 'Cancelar', '#ffffff', COR.vermelho, '#efc6c2');
}

function botaoAgenda_(ctx, g) {
  return '<a href="' + esc_(gcalLink_(ctx, g)) + '" style="display:inline-block;background:#ffffff;color:' + COR.azul + ';border:1px solid ' + COR.azul + ';text-decoration:none;font-weight:700;font-size:14px;padding:11px 15px;border-radius:8px">+ Adicionar à minha agenda' + (semanal_(g) ? ' (repete toda semana)' : '') + '</a>' +
    '<div style="font-size:12px;color:' + COR.cinza + ';margin-top:6px">O convite também vai anexado neste e-mail, para quem usa outra agenda.</div>';
}
/* A série é semanal quando todas as sessões têm o mesmo horário, uma semana depois da outra. */
function semanal_(g) {
  if (g.length < 2) return false;
  var d0 = Date.parse(g[0].ev.start.dateTime), dur = Date.parse(g[0].ev.end.dateTime) - d0;
  return g.every(function (x, i) { return Date.parse(x.ev.start.dateTime) === d0 + i * 7 * DIA && Date.parse(x.ev.end.dateTime) - Date.parse(x.ev.start.dateTime) === dur; });
}
function utc_(ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
function gcalLink_(ctx, g) {
  var x = g[0], ini = Date.parse(x.ev.start.dateTime), fim = Date.parse(x.ev.end.dateTime);
  var q = [
    'action=TEMPLATE',
    'text=' + encodeURIComponent('Sessão de ' + (x.p.patientName || 'terapia') + ' · ' + ctx.clinica.nome),
    'dates=' + utc_(ini) + '/' + utc_(fim),
    'details=' + encodeURIComponent('Profissional: ' + profs_(x).join(' + ') + '\n' + (x.ev.location || '')),
    'location=' + encodeURIComponent(ctx.clinica.endereco || ctx.clinica.nome),
    'ctz=America/Sao_Paulo'
  ];
  if (semanal_(g)) q.push('recur=' + encodeURIComponent('RRULE:FREQ=WEEKLY;COUNT=' + g.length));
  return 'https://calendar.google.com/calendar/render?' + q.join('&');
}
/* Arquivo .ics: abre em Apple, Outlook, Google e qualquer outra agenda. */
function ics_(ctx, g) {
  var x = g[0], ini = Date.parse(x.ev.start.dateTime), fim = Date.parse(x.ev.end.dateTime);
  var t = function (v) { return String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); };
  var L = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Espaco LivreMente//Sistema//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', 'UID:' + (x.p.seriesId || x.ev.id) + '@livremente', 'DTSTAMP:' + utc_(Date.now()),
    'DTSTART:' + utc_(ini), 'DTEND:' + utc_(fim),
    'SUMMARY:' + t('Sessão de ' + (x.p.patientName || 'terapia') + ' · ' + ctx.clinica.nome),
    'DESCRIPTION:' + t('Profissional: ' + profs_(x).join(' + ') + '\n' + (x.ev.location || '')),
    'LOCATION:' + t(ctx.clinica.endereco || ctx.clinica.nome)
  ];
  if (semanal_(g)) L.push('RRULE:FREQ=WEEKLY;COUNT=' + g.length);
  L.push('BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Sessão em 1 hora', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
  return Utilities.newBlob(L.join('\r\n'), 'text/calendar; charset=UTF-8', 'sessao-livremente.ics');
}

function tabelaSerie_(g) {
  var h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ' + COR.linha + ';border-radius:12px;border-collapse:separate">';
  h += '<tr><td colspan="3" style="padding:16px 20px 8px"><div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:' + COR.azul + ';font-weight:700">' + g.length + ' sessões</div>';
  h += '<div style="font-size:15px;color:' + COR.texto + ';margin-top:4px">' + profs_(g[0]).map(esc_).join(' + ') + ' · ' + esc_(g[0].ev.location || '') + '</div></td></tr>';
  g.forEach(function (x) {
    var q = quando_(x);
    h += '<tr><td style="padding:9px 20px;border-top:1px solid ' + COR.linha + ';font-weight:700;color:' + COR.navy + ';width:90px">' + esc_(q.data) + '</td>' +
      '<td style="padding:9px 0;border-top:1px solid ' + COR.linha + ';color:' + COR.cinza + '">' + esc_(q.semana) + '</td>' +
      '<td style="padding:9px 20px;border-top:1px solid ' + COR.linha + ';text-align:right;font-weight:700;color:' + COR.texto + '">' + esc_(q.hora) + '</td></tr>';
  });
  return h + '<tr><td colspan="3" style="height:8px"></td></tr></table>';
}

function moldura_(ctx, titulo, corpo, interno) {
  var c = ctx.clinica;
  var contato = [];
  if (c.telefone) contato.push(esc_(c.telefone));
  if (c.instagram) contato.push(esc_(c.instagram));
  if (c.email) contato.push(esc_(c.email));
  if (ctx.logo === undefined) ctx.logo = logo_();
  var logo = ctx.logo ? '<img src="cid:logo" width="56" height="56" alt="" style="display:block;border-radius:50%;background:#fff">' : '';
  return '<!doctype html><html><body style="margin:0;padding:0;background:' + COR.fundo + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + COR.fundo + ';font-family:Helvetica,Arial,sans-serif;color:' + COR.texto + '">' +
    '<tr><td align="center" style="padding:28px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid ' + COR.linha + '">' +
    '<tr><td style="background:' + COR.navy + ';padding:20px 24px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
    (logo ? '<td style="padding-right:14px">' + logo + '</td>' : '') +
    '<td><div style="color:#ffffff;font-size:18px;font-weight:700;font-family:Georgia,serif">' + esc_(c.nome) + '</div>' +
    '<div style="color:#b9c6dc;font-size:13px;margin-top:2px">' + esc_(titulo) + '</div></td></tr></table></td></tr>' +
    '<tr><td style="padding:26px 24px 28px;font-size:15px;line-height:1.55">' + corpo + '</td></tr>' +
    '<tr><td style="padding:18px 24px;background:#fafbfd;border-top:1px solid ' + COR.linha + ';font-size:12px;line-height:1.6;color:' + COR.cinza + '">' +
    (c.endereco ? esc_(c.endereco) + '<br>' : '') + contato.join(' · ') +
    (interno ? '' : '<br><span style="color:#8a96a6">Mensagem automática do sistema da clínica. Para falar com a gente, responda este e-mail.</span>') +
    '</td></tr></table></td></tr></table></body></html>';
}

/* ---------------------------------------------------------------- página da sessão */

function paginaSessao_(token, acao) {
  var alvo = abrir_(token);
  if (!alvo.ok) return pagina_(alvo.titulo, cartaoMensagem_(alvo.titulo, alvo.msg));
  var ctx = contexto_();
  var x = { sala: alvo.sala, ev: alvo.ev, p: priv_(alvo.ev) };
  var q = quando_(x);
  acao = ACOES[acao] ? acao : 'confirmar';
  var st = x.p.conf || '';
  var stTxt = { confirmada: 'Presença confirmada', reagendar: 'Pedido de reagendamento enviado', cancelou: 'Cancelamento registrado', nao_vem: 'A clínica registrou que não vai comparecer' }[st];
  var h = '<div class="card">';
  h += '<div class="k">' + esc_(q.semana) + '</div><div class="big">' + esc_(q.data) + ' · ' + esc_(q.hora) + '</div>';
  h += '<dl><dt>Paciente</dt><dd>' + esc_(x.p.patientName || '') + '</dd><dt>Duração</dt><dd>' + q.duracao + ' minutos</dd>' +
    '<dt>' + (profs_(x).length > 1 ? 'Profissionais' : 'Profissional') + '</dt><dd>' + profs_(x).map(esc_).join('<br>') + '</dd>' +
    '<dt>Sala</dt><dd>' + esc_(x.ev.location || '') + '</dd>' + (ctx.clinica.endereco ? '<dt>Endereço</dt><dd>' + esc_(ctx.clinica.endereco) + '</dd>' : '') + '</dl>';
  if (stTxt) h += '<div class="st st-' + st + '">' + esc_(stTxt) + '</div>';
  h += '</div>';
  h += '<div class="card" id="acao">';
  h += '<div class="tabs">' + Object.keys(ACOES).map(function (k) { return '<button type="button" class="tab' + (k === acao ? ' on' : '') + '" data-a="' + k + '">' + ACOES[k].aba + '</button>'; }).join('') + '</div>';
  h += '<p class="txt" id="txt"></p>';
  h += '<div id="rec"><label for="obs">Quer deixar um recado? (opcional)</label><textarea id="obs" maxlength="500" placeholder="Ex.: na quinta à tarde fica melhor pra gente."></textarea></div>';
  h += '<button type="button" class="go" id="go"></button><div id="res"></div></div>';
  var js = '<script>' +
    'var T=' + JSON.stringify(token) + ',A=' + JSON.stringify(acao) + ';' +
    'var INFO={confirmar:["Toque no botão para confirmar a presença.","Confirmar presença","g"],' +
    'reagendar:["A recepção vai entrar em contato para combinar um novo horário. Se quiser, diga os dias e horários que ficam melhores.","Pedir reagendamento","n"],' +
    'cancelar:["Vamos registrar o cancelamento desta sessão. As outras sessões continuam marcadas.","Cancelar esta sessão","r"]};' +
    'function show(a){A=a;document.querySelectorAll(".tab").forEach(function(b){b.classList.toggle("on",b.dataset.a===a)});' +
    'document.getElementById("txt").textContent=INFO[a][0];var g=document.getElementById("go");g.textContent=INFO[a][1];g.className="go "+INFO[a][2];' +
    'document.getElementById("rec").style.display=a==="confirmar"?"none":"block";}' +
    'document.querySelectorAll(".tab").forEach(function(b){b.onclick=function(){show(b.dataset.a)}});' +
    'document.getElementById("go").onclick=function(){var g=this;g.disabled=true;g.textContent="Enviando...";' +
    'google.script.run.withSuccessHandler(function(r){var c=document.getElementById("acao");' +
    'c.innerHTML="<div class=\\"done "+(r.ok?"ok":"bad")+"\\"><b>"+esc(r.titulo)+"</b><p>"+esc(r.msg)+"</p></div>";})' +
    '.withFailureHandler(function(){g.disabled=false;show(A);document.getElementById("res").innerHTML="<p class=\\"err\\">Não deu certo agora. Tente de novo em instantes.</p>";})' +
    '.responder(T,A,document.getElementById("obs").value)};' +
    'function esc(s){return String(s||"").replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}' +
    'show(A);</script>';
  return pagina_('Sua sessão · ' + ctx.clinica.nome, h + js, ctx);
}

function cartaoMensagem_(titulo, msg) {
  return '<div class="card"><div class="done"><b>' + esc_(titulo) + '</b><p>' + esc_(msg) + '</p></div></div>';
}

function pagina_(titulo, corpo, ctx) {
  var c = (ctx && ctx.clinica) || PADRAO_CLINICA;
  var css = '*{box-sizing:border-box}body{margin:0;background:#f3f6fa;font:16px/1.55 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#172233}' +
    '.top{background:#14284b;color:#fff;padding:18px 20px}.top .in{max-width:560px;margin:0 auto;display:flex;align-items:center;gap:12px}' +
    '.top img{width:46px;height:46px;border-radius:50%;background:#fff}.top b{font:700 18px Georgia,serif;display:block}.top span{color:#b9c6dc;font-size:13px}' +
    'main{max-width:560px;margin:0 auto;padding:18px 14px 40px}.card{background:#fff;border:1px solid #e1e7ee;border-radius:14px;padding:20px;margin-bottom:14px}' +
    '.k{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#2453a6;font-weight:700}.big{font-size:24px;font-weight:700;color:#14284b;margin:2px 0 8px}' +
    'dl{display:grid;grid-template-columns:96px 1fr;gap:6px 10px;margin:8px 0 0}dt{color:#5f6d80;font-size:13px;padding-top:2px}dd{margin:0}' +
    '.st{margin-top:14px;padding:10px 14px;border-radius:8px;font-weight:700;font-size:14px;background:#e8eef8;color:#2453a6}.st-confirmada{background:#e7f4ec;color:#1f7a4d}.st-cancelou,.st-nao_vem{background:#fdecea;color:#b3261e}.st-reagendar{background:#fff4e0;color:#8a5a00}' +
    '.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}.tab{flex:1;min-width:0;border:1px solid #cdd7e2;background:#fff;border-radius:8px;padding:10px;font-weight:600;font-size:14px;font-family:inherit;color:#14284b;cursor:pointer}' +
    '.tab.on{background:#14284b;border-color:#14284b;color:#fff}.txt{color:#5f6d80;margin:12px 0}label{display:block;font-size:13px;color:#5f6d80;margin-bottom:4px}' +
    'textarea{width:100%;min-height:80px;border:1px solid #cdd7e2;border-radius:8px;padding:10px;font:inherit;margin-bottom:12px}' +
    '.go{width:100%;border:0;border-radius:10px;padding:14px;font-weight:700;font-size:16px;font-family:inherit;color:#fff;cursor:pointer}.go.g{background:#1f7a4d}.go.n{background:#14284b}.go.r{background:#b3261e}.go:disabled{opacity:.6}' +
    '.done b{display:block;font-size:20px;color:#14284b;margin-bottom:6px}.done.ok b{color:#1f7a4d}.done p{margin:0;color:#5f6d80}.err{color:#b3261e}' +
    '.foot{text-align:center;color:#8a96a6;font-size:12px;margin-top:18px}';
  var logo = CONFIG.SITE ? '<img src="' + esc_(CONFIG.SITE + '/livremente-logo.png') + '" alt="">' : '';
  var html = '<!doctype html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body>' +
    '<div class="top"><div class="in">' + logo + '<div><b>' + esc_(c.nome) + '</b><span>Confirmação de sessão</span></div></div></div>' +
    '<main>' + corpo + '<div class="foot">' + esc_([c.telefone, c.instagram].filter(String).join(' · ')) + '</div></main></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(titulo).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------------------------------------------------------------- textos */

function tituloFeito_(status) {
  return { confirmada: 'Presença confirmada!', reagendar: 'Pedido de reagendamento recebido', cancelou: 'Cancelamento registrado' }[status];
}
function textoFeito_(status, q) {
  if (status === 'confirmada') return 'Obrigado! A presença na sessão de ' + q.longo + ' está confirmada. Até lá!';
  if (status === 'reagendar') return 'Recebemos o seu pedido para reagendar a sessão de ' + q.longo + '. A recepção vai entrar em contato para combinar um novo horário.';
  return 'Registramos o cancelamento da sessão de ' + q.longo + '. A recepção vai liberar o horário e, se precisar, entra em contato.';
}
function ola_(pac) {
  var n = String((pac && pac.responsavel) || '').trim().split(/\s+/)[0];
  return n ? 'Olá, ' + esc_(n) + '!' : 'Olá!';
}

/* ---------------------------------------------------------------- apoio */

function contexto_() {
  return { clinica: clinica_(), pacs: null, logo: undefined, erro: '' };
}
function clinica_() {
  var c = {};
  Object.keys(PADRAO_CLINICA).forEach(function (k) { c[k] = PADRAO_CLINICA[k]; });
  try {
    var r = Calendar.Events.list(CONFIG.DIRECTORY, { q: 'lm-clinic', maxResults: 10 });
    var f = (r.items || []).filter(function (e) { return e.summary === 'lm-clinic'; })[0];
    if (f) { var d = JSON.parse(f.description || '{}'); Object.keys(d).forEach(function (k) { if (d[k]) c[k] = d[k]; }); }
  } catch (e) { /* usa o padrão */ }
  return c;
}
function logo_() {
  var cache = CacheService.getScriptCache();
  try {
    var b64 = cache.get('logo');
    if (!b64 && CONFIG.SITE) {
      var r = UrlFetchApp.fetch(CONFIG.SITE + '/logo-email.png', { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) return null;
      b64 = Utilities.base64Encode(r.getBlob().getBytes());
      if (b64.length < 90000) cache.put('logo', b64, 21600);
      return r.getBlob().setName('logo.png');
    }
    return b64 ? Utilities.newBlob(Utilities.base64Decode(b64), 'image/png', 'logo.png') : null;
  } catch (e) { return null; }
}
function enviar_(ctx, para, assunto, html, interno, anexos) {
  var texto = html.replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g, '$2: $1 ').replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|tr|div)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n\s*\n+/g, '\n\n').trim();
  var o = { to: para.join(','), subject: assunto, htmlBody: html, body: texto, name: ctx.clinica.nome };
  if (!interno && valido_(ctx.clinica.email)) o.replyTo = ctx.clinica.email;
  if (ctx.logo) o.inlineImages = { logo: ctx.logo };
  if (anexos && anexos.length) o.attachments = anexos;
  MailApp.sendEmail(o);
}
function salas_() {
  return Object.keys(CONFIG.ROOMS).map(function (k) { return { key: k, cal: CONFIG.ROOMS[k] }; });
}
function listar_(cal, de, ate) {
  var out = [], tok = null;
  do {
    var opt = { timeMin: iso_(de), timeMax: iso_(ate), singleEvents: true, orderBy: 'startTime', maxResults: 250, privateExtendedProperty: 'lm=1' };
    if (tok) opt.pageToken = tok;
    var r = Calendar.Events.list(cal, opt);
    (r.items || []).forEach(function (e) { if (e.status !== 'cancelled') out.push(e); });
    tok = r.nextPageToken;
  } while (tok);
  return out;
}
function marca_(x, campos) {
  Calendar.Events.patch({ extendedProperties: { private: campos } }, x.sala.cal, x.ev.id);
}
function paciente_(ctx, id) {
  if (!ctx.pacs) {
    ctx.pacs = {};
    var sh = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName('Pacientes');
    var v = sh.getDataRange().getDisplayValues();
    var cab = v[0] || [];
    v.slice(1).forEach(function (r) {
      var o = {}; cab.forEach(function (k, i) { o[k] = r[i]; });
      if (o.id) ctx.pacs[o.id] = o;
    });
  }
  return ctx.pacs[id] || null;
}
function destinatarios_(pac) {
  if (!pac || pac.ativo === 'não' || pac.aceita_email !== 'sim') return [];
  var out = [];
  [pac.email1, pac.email2].forEach(function (e) { e = String(e || '').trim().toLowerCase(); if (valido_(e) && out.indexOf(e) < 0) out.push(e); });
  return out;
}
function profs_(x) {
  try { return JSON.parse(x.p.ther || '[]').map(function (t) { return t.n; }).filter(String); } catch (e) { return []; }
}
function quando_(x) {
  var s = new Date(x.ev.start.dateTime), e = new Date(x.ev.end.dateTime);
  var f = function (d, p) { return Utilities.formatDate(d, FUSO, p); };
  var sem = DIAS[Number(f(s, 'u'))];
  return {
    semana: sem, data: f(s, 'dd/MM'), hora: f(s, 'HH:mm'), fim: f(e, 'HH:mm'),
    duracao: Math.round((e - s) / 60000),
    diaCurto: sem.split('-')[0] + ', ' + f(s, 'dd/MM'),
    curto: f(s, 'dd/MM') + ' às ' + f(s, 'HH:mm'),
    longo: sem + ', ' + f(s, 'dd/MM') + ', às ' + f(s, 'HH:mm')
  };
}
function porInicio_(a, b) { return Date.parse(a.ev.start.dateTime) - Date.parse(b.ev.start.dateTime); }
function priv_(ev) { return (ev.extendedProperties && ev.extendedProperties.private) || {}; }
function iso_(ms) { return Utilities.formatDate(new Date(ms), FUSO, "yyyy-MM-dd'T'HH:mm:ss") + '-03:00'; }
function dataLocal_(ms) { return Utilities.formatDate(new Date(ms), FUSO, 'yyyy-MM-dd'); }
function valido_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '')); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function prop_(k, v) { var p = PropertiesService.getScriptProperties(); if (v === undefined) return p.getProperty(k); p.setProperty(k, v); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function dono_() {
  var ativo = Session.getActiveUser().getEmail(), dono = Session.getEffectiveUser().getEmail();
  if (!ativo || ativo !== dono) throw new Error('Só pode ser rodado pelo editor, na conta da clínica.');
}

/* Link assinado: só quem recebeu o e-mail consegue responder por aquela sessão. */
function assina_(txt) {
  var sig = Utilities.computeHmacSha256Signature(txt, prop_('SEGREDO') || '');
  return Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '').slice(0, 24);
}
function link_(x, acao, exemplo) {
  if (exemplo) return CONFIG.URL + '?a=exemplo';
  var base = x.sala.key + '.' + x.ev.id;
  var m = (CONFIG.URL.match(/\/macros\/s\/([\w-]+)\/exec/) || [])[1];
  if (CONFIG.SITE && m) return CONFIG.SITE + '/r.html?m=' + m + '&t=' + encodeURIComponent(base + '.' + assina_(base)) + '&r=' + acao;
  return CONFIG.URL + '?t=' + encodeURIComponent(base + '.' + assina_(base)) + '&r=' + acao;
}
function abrir_(token) {
  var partes = String(token || '').split('.');
  var erro = { ok: false, titulo: 'Link inválido', msg: 'Esse link não é válido. Use o link do e-mail mais recente ou fale com a clínica.' };
  if (partes.length !== 3 || !CONFIG.ROOMS[partes[0]] || !prop_('SEGREDO')) return erro;
  if (assina_(partes[0] + '.' + partes[1]) !== partes[2]) return erro;
  var sala = { key: partes[0], cal: CONFIG.ROOMS[partes[0]] }, ev;
  try { ev = Calendar.Events.get(sala.cal, partes[1]); } catch (e) { ev = null; }
  if (!ev || ev.status === 'cancelled' || !ev.start || !ev.start.dateTime) {
    return { ok: false, titulo: 'Sessão não encontrada', msg: 'Essa sessão não está mais na agenda. Ela pode ter sido remarcada ou cancelada pela clínica. Qualquer dúvida, fale com a gente.' };
  }
  if (Date.parse(ev.end.dateTime) < Date.now()) return { ok: false, titulo: 'Essa sessão já passou', msg: 'Não dá mais para responder por este link. Qualquer dúvida, fale com a clínica.' };
  return { ok: true, sala: sala, ev: ev };
}
