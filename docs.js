/* Espaço LivreMente - documentos (evolução, relatório, anamnese) em PDF (impressão) e Word */
(function () {
  'use strict';
  const LM = window.LM;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl = s => esc(s).replace(/\n/g, '<br>');
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const br = d => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return dd ? `${dd}/${m}/${y}` : d; };
  const longDate = d => { const [y, m, dd] = d.split('-'); return `${Number(dd)} de ${MESES[Number(m) - 1]} de ${y}`; };
  function age(nasc, ref) {
    if (!nasc) return '';
    const [y, m, d] = nasc.split('-').map(Number), [ty, tm, td] = (ref || LM.today()).split('-').map(Number);
    let a = ty - y; if (tm < m || (tm === m && td < d)) a--;
    if (isNaN(a) || a < 0) return '';
    let months = (ty - y) * 12 + (tm - m) - (td < d ? 1 : 0);
    if (a < 3) return `${Math.floor(months / 12)} ano${Math.floor(months / 12) === 1 ? '' : 's'} e ${months % 12} ${months % 12 === 1 ? 'mês' : 'meses'}`;
    return a + (a === 1 ? ' ano' : ' anos');
  }

  /* ---------- ficha de anamnese (mesma da documentação da clínica) ---------- */
  const ANAM = window.LM_ANAM.ANAM, DIA = window.LM_ANAM.DIA, valor = window.LM_ANAM.valor;
  const AREAS = {
    psicologia: ['Psicologia', 'Como a criança lida com frustração e com o "não"? Como são os limites em casa e quem os coloca? Medos, ansiedade ou tristeza frequentes? Relação com irmãos e colegas? Uso de telas: quanto tempo por dia e em que horários?'],
    fono: ['Fonoaudiologia', 'Como a criança se comunica hoje (palavras, frases, gestos, apontar, levar o adulto pela mão)? Entende ordens simples? Troca ou omite sons? Gagueja? Repete falas (ecolalia)? Respira pela boca? Teve muitas otites? Mastiga bem alimentos sólidos?'],
    to: ['Terapia Ocupacional', 'Como é a independência em vestir, tomar banho, usar o banheiro e comer? Incomoda-se com barulho, etiquetas de roupa, corte de cabelo ou certas texturas? Busca muito movimento (pular, girar) ou evita? Como é a coordenação pra recortar, pintar e segurar o lápis?'],
    psicomotricidade: ['Psicomotricidade', 'Cai ou esbarra com frequência? Consegue pular com os dois pés, num pé só, subir escada alternando os pés? Tem preferência de mão? Como é a noção de corpo e de espaço (direita e esquerda, em cima e embaixo)?'],
    psicopedagogia: ['Psicopedagogia', 'Em que ano/série está? Já repetiu? Como está a leitura, a escrita e a matemática? Como são as tarefas de casa e quem ajuda? A escola usa algum plano individual (PEI)?'],
    musicoterapia: ['Musicoterapia', 'Como reage à música (acalma, agita, incomoda)? Que músicas ou sons prefere? Canta, dança ou batuca? Algum som que a criança não tolera?'],
    neuro: ['Avaliação neuropsicológica', 'Qual a pergunta que a avaliação precisa responder? Quem pediu (médico, escola, família)? Já fez avaliação antes? Como estão atenção, memória e organização no dia a dia? Peça: relatório da escola, laudos médicos, últimos boletins e cadernos.']
  };
  function areaFor(esp) {
    const s = String(esp || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/neuro/.test(s)) return 'neuro';
    if (/psicoped/.test(s)) return 'psicopedagogia';
    if (/psicomot/.test(s)) return 'psicomotricidade';
    if (/music/.test(s)) return 'musicoterapia';
    if (/fono/.test(s)) return 'fono';
    if (/ocupac|\bto\b/.test(s)) return 'to';
    if (/psicolog/.test(s)) return 'psicologia';
    return '';
  }

  /* ---------- página base ---------- */
  const CSS = `
    body{font-family:Calibri,'Segoe UI',Arial,sans-serif;color:#1d2735;font-size:10.5pt;line-height:1.45;margin:0}
    .hd{width:100%;border-collapse:collapse;border-bottom:2.5pt solid #14305a;margin-bottom:14pt}
    .hd td{vertical-align:middle;padding:0 0 8pt}
    .hd .lg{width:74pt}
    .hd .cn{font-family:Georgia,'Times New Roman',serif;font-size:15pt;font-weight:bold;color:#14305a;margin:0}
    .hd .ci{font-size:8.5pt;color:#4d5a6b;line-height:1.35}
    .hd .tg{text-align:right;font-size:8pt;color:#7a8696}
    h1{font-family:Georgia,'Times New Roman',serif;font-size:14pt;color:#14305a;text-align:center;letter-spacing:.06em;text-transform:uppercase;margin:4pt 0 12pt}
    h2{font-size:10.5pt;color:#14305a;text-transform:uppercase;letter-spacing:.04em;border-bottom:.75pt solid #c9d3df;padding-bottom:2pt;margin:14pt 0 6pt}
    h3{font-size:10pt;color:#14305a;margin:10pt 0 4pt}
    .pt{width:100%;border-collapse:collapse;background:#eef3f9;margin-bottom:6pt}
    .pt td{padding:5pt 8pt;font-size:9.5pt;vertical-align:top;border:.75pt solid #d5dfeb}
    .pt b{color:#14305a}
    .lb{font-size:8pt;color:#5d6a7b;text-transform:uppercase;letter-spacing:.04em;display:block}
    .qa{margin:0 0 7pt}
    .qa .q{font-weight:bold;color:#2b3a4d;font-size:9.5pt}
    .qa .a{margin-top:1pt;white-space:normal}
    .blank{border-bottom:.75pt dotted #8a96a6;height:14pt;margin-bottom:2pt}
    .mt{width:100%;border-collapse:collapse;margin:4pt 0 8pt}
    .mt th,.mt td{border:.75pt solid #c9d3df;padding:3pt 6pt;font-size:9pt;text-align:left}
    .mt th{background:#eef3f9;color:#14305a}
    .ev{border:.75pt solid #d5dfeb;border-left:3pt solid #14305a;padding:6pt 9pt;margin:0 0 9pt;page-break-inside:avoid}
    .ev .dh{font-weight:bold;color:#14305a;margin-bottom:3pt}
    .cp{background:#f6f8fb;border:.75pt dashed #c9d3df;padding:5pt 8pt;margin:5pt 0 0;font-size:9.5pt}
    .warn{color:#a43f3f;font-weight:bold}
    .sg{margin-top:34pt;page-break-inside:avoid}
    .sg table{width:100%;border-collapse:collapse}
    .sg td{vertical-align:bottom;padding:0 10pt;text-align:center;font-size:9pt;width:50%}
    .sg .ln{border-top:.75pt solid #1d2735;padding-top:4pt}
    .sg .stamp{border:.75pt dashed #9aa6b5;height:62pt;color:#9aa6b5;font-size:8pt;text-align:center;vertical-align:middle}
    .place{text-align:right;margin:16pt 0 0;font-size:9.5pt}
    .ft{margin-top:18pt;border-top:.75pt solid #c9d3df;padding-top:4pt;font-size:7.5pt;color:#7a8696;text-align:center}
  `;
  const PRINT_CSS = `
    @page{size:A4;margin:16mm 15mm 16mm}
    html{background:#e9edf2}
    .sheet{background:#fff;max-width:180mm;margin:16px auto;padding:16mm 15mm;box-shadow:0 4px 24px rgba(0,0,0,.12);position:relative}
    .wm{position:fixed;top:50%;left:50%;width:120mm;height:120mm;margin:-60mm 0 0 -60mm;opacity:.07;z-index:0;pointer-events:none}
    .wm img{width:100%;height:100%;object-fit:contain}
    .content{position:relative;z-index:1}
    .bar{position:sticky;top:0;z-index:5;background:#14305a;color:#fff;padding:10px 16px;display:flex;gap:10px;align-items:center;font-family:'Segoe UI',Arial,sans-serif;font-size:14px}
    .bar button{border:0;border-radius:8px;padding:9px 16px;font-weight:600;cursor:pointer;font-size:14px}
    .bar .p{background:#fff;color:#14305a}.bar .c{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.4)}
    .bar span{flex:1;opacity:.85}
    @media print{html{background:#fff}.bar{display:none}.sheet{box-shadow:none;margin:0;padding:0;max-width:none}}
    @media (max-width:700px){.sheet{padding:8mm 6mm;margin:0}.bar span{display:none}}
  `;

  function header(clinic, logoSrc) {
    const info = [clinic.cnpj ? 'CNPJ ' + clinic.cnpj : '', clinic.endereco, [clinic.telefone, clinic.email].filter(Boolean).join(' · '), clinic.instagram].filter(Boolean);
    return `<table class="hd"><tr><td class="lg"><img src="${logoSrc}" width="64" height="64" style="width:64pt;height:64pt" alt=""></td>
      <td><p class="cn">${esc(clinic.nome)}</p><div class="ci">${info.map(esc).join('<br>')}</div></td>
      <td class="tg">Documento confidencial<br>Uso clínico</td></tr></table>`;
  }
  function signature(prof, clinic, opts) {
    opts = opts || {};
    const reg = prof && prof.registro ? esc(prof.registro) : '<span style="color:#a43f3f">Registro não cadastrado</span>';
    const left = opts.responsavel
      ? `<div style="height:62pt"></div><div class="ln">Assinatura do responsável</div>`
      : `<div class="stamp">Carimbo</div>`;
    return `<p class="place">${esc(clinic.cidade || 'Belford Roxo')}, ${opts.blank ? '..... de .................... de ..........' : longDate(LM.today())}.</p>
      <div class="sg"><table><tr><td>${left}</td>
      <td><div style="height:${opts.responsavel ? 62 : 0}pt"></div><div class="ln"><b>${prof ? esc(prof.nome) : '&nbsp;'}</b><br>${prof && prof.especialidade ? esc(prof.especialidade) + '<br>' : ''}${prof ? reg : 'Assinatura e registro do profissional'}</div></td></tr></table></div>`;
  }
  const footer = () => `<div class="ft">Este documento contém dados de saúde protegidos por sigilo profissional e pela LGPD (Lei 13.709/2018). Não compartilhe sem autorização.</div>`;
  function patientBox(rows) {
    const cells = rows.filter(r => r && r[1] !== undefined);
    let h = '<table class="pt"><tr>';
    cells.forEach((r, i) => { if (i && i % 3 === 0) h += '</tr><tr>'; h += `<td><span class="lb">${esc(r[0])}</span><b>${r[2] ? r[1] : esc(r[1] || '-')}</b></td>`; });
    const rest = (3 - (cells.length % 3)) % 3; for (let i = 0; i < rest; i++) h += '<td></td>';
    return h + '</tr></table>';
  }
  const qa = (q, a, blank) => `<div class="qa"><div class="q">${esc(q)}</div>${blank ? '<div class="blank"></div><div class="blank"></div>' : `<div class="a">${a ? nl(a) : '<span style="color:#8a96a6">Não informado</span>'}</div>`}</div>`;

  /* ---------- conteúdos ---------- */
  function evolutionBody(e, comps) {
    if (e.presenca === 'faltou') return `<p class="warn">Paciente faltou à sessão.</p>${e.evolucao ? qa('Observações', e.evolucao) : ''}${compsHtml(comps)}`;
    return qa('Intervenção e recursos utilizados', e.intervencao) +
      `<table style="width:100%;border-collapse:collapse"><tr><td style="width:50%;vertical-align:top;padding-right:8pt">${qa('Como a criança chegou', e.como_chegou)}</td><td style="vertical-align:top">${qa('Como a criança saiu', e.como_saiu)}</td></tr></table>` +
      qa('Evolução e observações', e.evolucao) + compsHtml(comps);
  }
  const compsHtml = comps => (comps || []).map(c => `<div class="cp"><b>Complemento de ${br(c.criado_em.slice(0, 10))}:</b> ${nl(c.evolucao)}</div>`).join('');

  function evolutionDoc(e, comps, prof, clinic) {
    if (!e) {   // ficha em branco, pra imprimir e preencher à mão
      const ln = n => Array.from({ length: n }, () => '<div class="blank"></div>').join('');
      const ops = ['Bem', 'Tranquila', 'Agitada', 'Chorosa', 'Sonolenta', 'Resistente', 'Outro: ............'].map(x => '( ) ' + esc(x)).join('&nbsp;&nbsp; ');
      const fld = w => `<div class="blank" style="width:${w}pt"></div>`;
      return {
        title: 'Registro de evolução', file: 'Ficha_Evolucao_em_branco', blank: true,
        body: patientBox([['Paciente', fld(150), true], ['Nascimento / idade', fld(100), true], ['Data da sessão', '..../..../........', true], ['Horário', '......:...... às ......:......', true], ['Sala', fld(90), true], ['Profissional', fld(140), true]]) +
          `<h2>Atendimento</h2><div class="qa"><span class="q">Presença:</span> ( ) Compareceu&nbsp;&nbsp; ( ) Faltou</div>` +
          `<div class="qa"><div class="q">Intervenção e recursos utilizados</div>${ln(5)}</div>` +
          `<div class="qa"><span class="q">Como a criança chegou:</span> ${ops}</div><div class="qa"><span class="q">Como a criança saiu:</span> ${ops}</div>` +
          `<div class="qa"><div class="q">Evolução e observações</div>${ln(9)}</div>`,
        prof: null, clinic
      };
    }
    return {
      title: 'Registro de evolução', file: `Evolucao_${slug(e.paciente_nome)}_${e.data_atendimento}`,
      body: patientBox([['Paciente', e.paciente_nome], ['Nascimento', e.nascimento ? `${br(e.nascimento)} (${age(e.nascimento, e.data_atendimento)})` : ''], ['Sessão', `${br(e.data_atendimento)}, ${e.inicio} às ${e.fim}`], ['Sala', e.sala], ['Presença', e.presenca === 'faltou' ? 'Faltou' : 'Compareceu'], ['Profissional', prof.nome]]) +
        `<h2>Atendimento</h2>` + evolutionBody(e, comps),
      prof, clinic
    };
  }
  function reportDoc(list, allComps, patient, period, prof, clinic) {
    const regs = list.slice().sort((a, b) => (a.data_atendimento + a.inicio).localeCompare(b.data_atendimento + b.inicio));
    const faltas = regs.filter(e => e.presenca === 'faltou').length;
    return {
      title: 'Relatório de evoluções', file: `Relatorio_Evolucoes_${slug(patient.nome)}`,
      body: patientBox([['Paciente', patient.nome], ['Nascimento', patient.nascimento ? `${br(patient.nascimento)} (${age(patient.nascimento)})` : ''], ['Período', period.de || period.ate ? `${period.de ? br(period.de) : 'início'} a ${period.ate ? br(period.ate) : 'hoje'}` : 'Todo o acompanhamento'],
        ['Profissional', prof.nome], ['Sessões registradas', String(regs.length)], ['Faltas', String(faltas)]]) +
        `<h2>Evoluções</h2>` + (regs.length ? regs.map(e => `<div class="ev"><div class="dh">${br(e.data_atendimento)} · ${esc(e.inicio)} às ${esc(e.fim)} · ${esc(e.sala)}</div>${evolutionBody(e, allComps.filter(c => c.referente_a === e.id))}</div>`).join('') : '<p>Nenhuma evolução no período.</p>'),
      prof, clinic
    };
  }
  function anamneseDoc(rec, prof, clinic) {
    const blank = !rec;
    const d = blank ? {} : LM.anamneseData(rec);
    let h = blank
      ? patientBox([['Nome da criança', '<div class="blank" style="width:150pt"></div>', true], ['Data de nascimento / idade', '<div class="blank" style="width:110pt"></div>', true], ['Data', '..../..../........', true]])
      : d.origem === window.LM_ANAM.ORIGEM_RESP
        ? patientBox([['Paciente', rec.paciente_nome], ['Nascimento', rec.nascimento ? `${br(rec.nascimento)} (${age(rec.nascimento, rec.data_atendimento)})` : ''], ['Respondida em', br(rec.data_atendimento)], ['Preenchida por', d.formato === 'texto' ? 'Responsável (' + (d.fonte || 'outro formulário') + ')' : 'Responsável, pelo link da clínica'], ['Encaminhada para', prof.nome]])
        : patientBox([['Paciente', rec.paciente_nome], ['Nascimento', rec.nascimento ? `${br(rec.nascimento)} (${age(rec.nascimento, rec.data_atendimento)})` : ''], ['Data da anamnese', br(rec.data_atendimento)], ['Profissional', prof.nome], ['Área', d.area ? (AREAS[d.area] || [d.area])[0] : (prof.especialidade || '')]]);
    if (!blank && d.formato === 'texto' && Array.isArray(d.itens)) {
      let sec = null;
      d.itens.forEach(x => { if (x.s !== sec) { sec = x.s; if (sec) h += `<h3>${esc(sec.charAt(0) + sec.slice(1).toLowerCase())}</h3>`; } h += qa(x.p, x.r); });
      h += `<p style="font-size:8.5pt;color:#5d6a7b;margin-top:10pt">Respostas da família copiadas de ${esc(d.fonte || 'outro formulário')}, sem alteração.</p>`;
      return { title: 'Anamnese preenchida pelo responsável', file: `Anamnese_responsavel_${slug(rec.paciente_nome)}_${rec.data_atendimento}`, body: h, prof: null, clinic, responsavel: false, blank: false, noSign: true };
    }
    h += '<h2>Parte geral</h2>';
    const secs = !blank && Object.keys(d).some(k => k.startsWith('dia_') && valor(d[k])) ? ANAM.concat([DIA]) : ANAM;
    secs.forEach(sec => {
      h += `<h3>${esc(sec.t)}</h3>`;
      if (sec.marcos) {
        h += '<table class="mt"><tr><th>Marco</th><th style="width:22%">Idade</th><th>Observação</th></tr>' + sec.marcos.map((m, i) => {
          const r = (d.marcos || [])[i] || {};
          return `<tr><td>${esc(m)}</td><td>${blank ? '&nbsp;' : esc(r.idade)}</td><td>${blank ? '&nbsp;' : esc(r.obs)}</td></tr>`;
        }).join('') + '</table>';
      }
      sec.f.forEach(([k, label, type, o]) => {
        if (type === 'multi') {
          h += `<div class="qa"><span class="q">${esc(label)}</span> ${blank ? o.map(x => '( ) ' + esc(x)).join('&nbsp;&nbsp; ') : (valor(d[k]) ? esc(valor(d[k])) : '<span style="color:#8a96a6">Não informado</span>')}</div>`;
        } else if (type === 'opt') {
          h += `<div class="qa"><span class="q">${esc(label)}</span> ${blank ? o.map(x => '( ) ' + esc(x)).join('&nbsp;&nbsp; ') : (d[k] ? esc(d[k]) : '<span style="color:#8a96a6">Não informado</span>')}</div>`;
        } else h += qa(label, d[k], blank);
      });
    });
    if (blank) {
      h += '<h2>Módulo da área</h2>' + Object.values(AREAS).map(([l, q]) => `<h3>${esc(l)}</h3><div class="qa"><div class="q" style="font-weight:normal;font-style:italic">${esc(q)}</div><div class="blank"></div><div class="blank"></div></div>`).join('');
    } else if (d.area || d.modulo) {
      const ar = AREAS[d.area] || [d.area || 'Área', ''];
      h += `<h2>Módulo: ${esc(ar[0])}</h2>${ar[1] ? `<p style="font-style:italic;color:#5d6a7b;font-size:9pt;margin:0 0 6pt">${esc(ar[1])}</p>` : ''}${qa('Respostas', d.modulo)}`;
    }
    if (!blank && d.origem === window.LM_ANAM.ORIGEM_RESP) {
      return { title: 'Anamnese preenchida pelo responsável', file: `Anamnese_responsavel_${slug(rec.paciente_nome)}_${rec.data_atendimento}`, body: h, prof: null, clinic, responsavel: false, blank: false, noSign: true };
    }
    if (!blank && d.obs_prof) h += '<h2>Observações do profissional</h2>' + qa('', d.obs_prof).replace('<div class="q"></div>', '');
    return { title: 'Ficha de anamnese infantojuvenil', file: blank ? 'Ficha_Anamnese_em_branco' : `Anamnese_${slug(rec.paciente_nome)}_${rec.data_atendimento}`, body: h, prof: blank ? null : prof, clinic, responsavel: true, blank };
  }
  const slug = s => String(s || 'paciente').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

  function page(doc, logoSrc, mode) {
    const content = header(doc.clinic, logoSrc) + `<h1>${esc(doc.title)}</h1>` + doc.body +
      (doc.noSign ? '' : signature(doc.prof, doc.clinic, { responsavel: doc.responsavel, blank: doc.blank })) + footer();
    if (mode === 'word') {
      return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
        <head><meta charset="utf-8"><title>${esc(doc.title)}</title>
        <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
        <style>@page Section1{size:21cm 29.7cm;margin:1.8cm 1.6cm 1.8cm 1.6cm}div.Section1{page:Section1}${CSS}</style></head>
        <body><div class="Section1">${content}</div></body></html>`;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.file)}</title><style>${CSS}${PRINT_CSS}</style></head>
      <body><div class="bar"><span>${esc(doc.title)}: para PDF, escolha "Salvar como PDF" na janela de impressão.</span><button class="p" onclick="window.print()">Imprimir / Salvar PDF</button><button class="c" onclick="window.close()">Fechar</button></div>
      <div class="sheet"><div class="wm"><img src="${logoSrc}" alt=""></div><div class="content">${content}</div></div></body></html>`;
  }

  /* ---------- saída ---------- */
  function openPrint(doc) {
    const logo = new URL('livremente-logo.png', location.href).href;
    const html = page(doc, logo, 'print').replace('</body>', '<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},400)});<\/script></body>');
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const w = window.open(url, '_blank');
    if (!w) { URL.revokeObjectURL(url); throw new Error('O navegador bloqueou a janela do documento. Libere pop-ups para este site e tente de novo.'); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }
  /* ---------- Word (.docx de verdade, montado aqui mesmo) ---------- */
  let logoBytes = null, wmBytes = null;
  async function getLogo() {
    if (!logoBytes) logoBytes = new Uint8Array(await (await fetch('livremente-logo.png')).arrayBuffer());
    return logoBytes;
  }
  async function getWatermark() {      // logo já clarinha: assim fica suave em Word, Google Docs e LibreOffice
    if (wmBytes) return wmBytes;
    const img = new Image(); img.src = URL.createObjectURL(new Blob([await getLogo()], { type: 'image/png' }));
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.globalAlpha = 0.08; g.drawImage(img, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    wmBytes = new Uint8Array(await blob.arrayBuffer());
    return wmBytes;
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {          // sem compressão: simples e aceito por Word, Google Docs e LibreOffice
    const enc = new TextEncoder(), parts = [], central = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    files.forEach(f => {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const head = [0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      parts.push(new Uint8Array(head), name, data);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += head.length + name.length + data.length;
    });
    const csize = central.reduce((n, p) => n + p.length, 0);
    const end = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)]);
    return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const NAVY = '14305A', CONTENT_W = 9906;
  let picId = 10;
  function pic(rid, cx, cy) {
    const id = ++picId;
    return `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="logo${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
  }
  const inlineImg = (cx) => `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cx}"/><wp:docPr id="${picId + 1}" name="Logo"/>${pic('rIdLogo', cx, cx)}</wp:inline></w:drawing></w:r>`;
  const watermark = () => { const cx = 4320000; return `<w:p><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="page"><wp:align>center</wp:align></wp:positionV><wp:extent cx="${cx}" cy="${cx}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="1" name="Marca"/><wp:cNvGraphicFramePr/>${pic('rIdWm', cx, cx)}</wp:anchor></w:drawing></w:r></w:p>`; };

  /* formatação por classe (mesmas classes do PDF) */
  const PFMT = {
    h1: { jc: 'center', b: 1, sz: 28, color: NAVY, caps: 1, before: 120, after: 240, font: 'Georgia' },
    h2: { b: 1, sz: 21, color: NAVY, caps: 1, before: 280, after: 120, bdrB: 'C9D3DF' },
    h3: { b: 1, sz: 20, color: NAVY, before: 200, after: 80 },
    cn: { b: 1, sz: 30, color: NAVY, font: 'Georgia', after: 40 }, ci: { sz: 17, color: '4D5A6B' }, tg: { jc: 'right', sz: 16, color: '7A8696' },
    q: { b: 1, sz: 19, color: '2B3A4D', after: 20 }, a: { after: 100 }, dh: { b: 1, color: NAVY, after: 60 },
    cp: { sz: 19, shade: 'F6F8FB', after: 80 }, warn: { b: 1, color: 'A43F3F' }, place: { jc: 'right', before: 320, sz: 19 },
    ln: { jc: 'center', bdrT: '1D2735', sz: 18, before: 0 }, ft: { jc: 'center', sz: 15, color: '7A8696', bdrT: 'C9D3DF', before: 360 }, blank: { bdrB: '8A96A6', dot: 1, after: 60 }
  };
  const isBlock = n => n.nodeType === 1 && /^(DIV|P|H1|H2|H3|TABLE)$/.test(n.tagName);
  function runFmt(base, el) {
    const f = Object.assign({}, base), st = (el.getAttribute && el.getAttribute('style')) || '', cl = el.classList || { contains: () => false };
    if (/^(B|STRONG|TH)$/.test(el.tagName)) f.b = 1;
    if (/font-weight:normal/.test(st)) f.b = 0;
    if (/font-style:italic/.test(st)) f.i = 1;
    const c = st.match(/(?:^|;)\s*color:\s*#([0-9a-f]{6})/i); if (c) f.color = c[1].toUpperCase();
    if (cl.contains('lb')) Object.assign(f, { sz: 15, color: '5D6A7B', caps: 1, b: 0, brAfter: 1 });
    return f;
  }
  function rPr(f) {
    return '<w:rPr>' + (f.font ? `<w:rFonts w:ascii="${f.font}" w:hAnsi="${f.font}"/>` : '') + (f.b ? '<w:b/>' : '') + (f.i ? '<w:i/>' : '') + (f.caps ? '<w:caps/>' : '') +
      (f.color ? `<w:color w:val="${f.color}"/>` : '') + (f.sz ? `<w:sz w:val="${f.sz}"/><w:szCs w:val="${f.sz}"/>` : '') + '</w:rPr>';
  }
  function runs(node, f) {
    let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, ' '); if (t.trim() || (t === ' ' && out)) out += `<w:r>${rPr(f)}<w:t xml:space="preserve">${X(t)}</w:t></w:r>`; return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'BR') { out += '<w:r><w:br/></w:r>'; return; }
      if (n.tagName === 'IMG') { out += inlineImg(Math.round(parseFloat(n.getAttribute('width') || 64) * 12700)); return; }
      const g = runFmt(f, n);
      out += runs(n, g);
      if (g.brAfter) out += '<w:r><w:br/></w:r>';
    });
    return out;
  }
  function para(inner, p) {
    p = p || {};
    let pPr = '<w:pPr>';
    if (p.bdrB || p.bdrT) pPr += '<w:pBdr>' + (p.bdrT ? `<w:top w:val="single" w:sz="6" w:space="4" w:color="${p.bdrT}"/>` : '') + (p.bdrB ? `<w:bottom w:val="${p.dot ? 'dotted' : 'single'}" w:sz="6" w:space="2" w:color="${p.bdrB}"/>` : '') + '</w:pBdr>';
    if (p.shade) pPr += `<w:shd w:val="clear" w:color="auto" w:fill="${p.shade}"/>`;
    pPr += `<w:spacing w:before="${p.before || 0}" w:after="${p.after === undefined ? 60 : p.after}"/>`;
    if (p.jc) pPr += `<w:jc w:val="${p.jc}"/>`;
    return `<w:p>${pPr}</w:pPr>${inner}</w:p>`;
  }
  function blockFmt(el) {
    let f = PFMT[el.tagName.toLowerCase()] || {};
    el.classList.forEach(c => { if (PFMT[c]) f = Object.assign({}, f, PFMT[c]); });
    const st = el.getAttribute('style') || '', h = st.match(/height:\s*(\d+)pt/);
    if (h && !el.textContent.trim()) f = Object.assign({}, f, { before: Number(h[1]) * 20, after: 0, empty: 1 });
    if (/text-align:\s*center/.test(st)) f = Object.assign({}, f, { jc: 'center' });
    return f;
  }
  function blocks(node, inherit) {
    let out = '', pending = [];
    const flush = () => {
      if (!pending.length) return;
      const tmp = document.createElement('div'); pending.forEach(n => tmp.appendChild(n.cloneNode(true)));
      const r = runs(tmp, inherit || {}); if (r) out += para(r, inherit); pending = [];
    };
    node.childNodes.forEach(n => {
      if (n.nodeType === 1 && n.tagName === 'TABLE') { flush(); out += table(n); return; }
      if (n.nodeType === 1 && n.classList.contains('stamp')) { flush(); out += stampBox(n.textContent); return; }
      if (isBlock(n)) {
        flush();
        const f = Object.assign({}, inherit && inherit.shade ? { shade: inherit.shade } : {}, blockFmt(n));
        if ([...n.childNodes].some(isBlock)) out += blocks(n, f);
        else { const r = runs(n, f); out += para(r, f); }
        return;
      }
      pending.push(n);
    });
    flush();
    return out;
  }
  const border = (val, sz, color) => ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="${val}" w:sz="${sz}" w:space="0" w:color="${color}"/>`).join('');
  function stampBox(text) {
    return `<w:tbl><w:tblPr><w:tblW w:w="3800" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${border('dashed', 6, '9AA6B5')}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="3800"/></w:tblGrid>
      <w:tr><w:trPr><w:trHeight w:val="1250" w:hRule="exact"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="3800" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${para(`<w:r>${rPr({ sz: 16, color: '9AA6B5' })}<w:t>${X(text)}</w:t></w:r>`, { jc: 'center', after: 0 })}</w:tc></w:tr></w:tbl>`;
  }
  function table(t) {
    const cls = t.className || '', rows = [...t.querySelectorAll(':scope > tbody > tr, :scope > tr, :scope > thead > tr')];
    const ncol = Math.max(...rows.map(r => r.children.length), 1);
    let widths = Array(ncol).fill(Math.floor(CONTENT_W / ncol));
    if (/\bhd\b/.test(cls)) widths = [1300, 6300, 2306];
    if (/\bmt\b/.test(cls)) widths = [4300, 2100, 3506];
    let tb = border('none', 0, 'auto');
    if (/\b(pt|mt)\b/.test(cls)) tb = border('single', 4, /\bpt\b/.test(cls) ? 'D5DFEB' : 'C9D3DF');
    if (/\bhd\b/.test(cls)) tb = border('none', 0, 'auto').replace('<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>', `<w:bottom w:val="single" w:sz="18" w:space="0" w:color="${NAVY}"/>`);
    let x = `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_W}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${tb}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
    rows.forEach(r => {
      x += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
      [...r.children].forEach((c, i) => {
        const shade = (/\bpt\b/.test(cls) || c.tagName === 'TH') ? 'EEF3F9' : '';
        const base = Object.assign({ after: 0 }, c.tagName === 'TH' ? { b: 1, color: NAVY, sz: 18 } : {}, /\bmt\b/.test(cls) ? { sz: 18 } : {}, /\bpt\b/.test(cls) ? { sz: 19 } : {});
        const st = c.getAttribute('style') || ''; if (/text-align:\s*center/.test(st) || /\bsg\b/.test(t.parentElement && t.parentElement.className || '')) base.jc = 'center';
        if (/text-align:\s*right/.test(st) || c.classList.contains('tg')) base.jc = 'right';
        Object.assign(base, c.classList.contains('tg') ? PFMT.tg : {});
        let inner = blocks(c, base); if (!/<w:p[ >]/.test(inner.replace(/<w:tbl>[\s\S]*<\/w:tbl>/, ''))) inner += para('', { after: 0 });
        x += `<w:tc><w:tcPr><w:tcW w:w="${widths[i] || widths[0]}" w:type="dxa"/>${shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ''}<w:vAlign w:val="${/\bsg\b/.test(t.parentElement && t.parentElement.className || '') ? 'bottom' : (/\bhd\b/.test(cls) ? 'center' : 'top')}"/></w:tcPr>${inner}</w:tc>`;
      });
      x += '</w:tr>';
    });
    return x + `</w:tbl>${para('', { after: 0 })}`;
  }

  async function downloadWord(doc) {
    picId = 10;
    const html = page(doc, 'LOGO', 'word');
    const dom = new DOMParser().parseFromString(html, 'text/html');
    const body = blocks(dom.querySelector('.Section1'), {});
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${watermark()}</w:hdr>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="1D2735"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
    const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const logo = await getLogo();
    const blob = zip([
      { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>` },
      { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rId1', 'officeDocument', 'word/document.xml')}</Relationships>` },
      { name: 'word/document.xml', data: documentXml },
      { name: 'word/styles.xml', data: styles },
      { name: 'word/header1.xml', data: headerXml },
      { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rIdLogo', 'image', 'media/logo.png')}${rel('rIdH', 'header', 'header1.xml')}${rel('rIdS', 'styles', 'styles.xml')}</Relationships>` },
      { name: 'word/_rels/header1.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rIdWm', 'image', 'media/marca.png')}</Relationships>` },
      { name: 'word/media/logo.png', data: logo },
      { name: 'word/media/marca.png', data: await getWatermark() }
    ]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = doc.file + '.docx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  /* Ficha de cadastro em meia folha (A5), com o que está no cadastro agora. */
  function fichaCadastro(p, clinic, ficha) {
    const logo = new URL('livremente-logo.png', location.href).href;
    const f = (l, v, w) => `<div class="c" style="flex:${w || 1}"><b>${esc(l)}</b><span>${esc(v || '') || '&nbsp;'}</span></div>`;
    const mesmo = !p.resp_fin;
    const quando = ficha && ficha.recebido_em ? br(String(ficha.recebido_em).slice(0, 10)) : '';
    const body = `<div class="top"><img src="${logo}" alt=""><div style="flex:1"><div class="cn">${esc(clinic.nome || 'Espaço LivreMente Terapias')}</div><div class="sb">Ficha de cadastro</div></div>
      <div class="dt">${quando ? 'Preenchida em ' + quando + '<br>pelo link da clínica' : 'Impressa em ' + br(LM.today())}</div></div>
      <h4>Criança ou adolescente</h4><div class="r">${f('Nome completo', p.nome, 2.4)}${f('Nascimento', p.nascimento ? br(p.nascimento) : '', 1)}</div>
      <h4>Responsável (contato)</h4><div class="r">${f('Nome', p.responsavel, 2)}${f('WhatsApp', p.telefone, 1.2)}</div>
      <div class="r">${f('E-mail', p.email1, 1.4)}${f('Outro e-mail', p.email2, 1)}</div>
      <h4>Responsável financeiro (nota fiscal)</h4>
      <div class="ck"><i class="${mesmo ? 'on' : ''}"></i>O mesmo do contato</div>
      <div class="r">${f('Nome', mesmo ? p.responsavel : p.resp_fin, 2)}${f('CPF', p.resp_cpf, 1.1)}</div>
      ${p.resp_rua ? `<div class="r">${f('Rua', p.resp_rua, 2.4)}${f('Nº', p.resp_numero, 0.6)}${f('Compl.', p.resp_compl, 1)}</div>
      <div class="r">${f('Bairro', p.resp_bairro, 1.3)}${f('Cidade', p.resp_cidade, 1.3)}${f('UF', p.resp_uf, 0.45)}${f('CEP', p.resp_cep, 0.95)}</div>`
        : `<div class="r">${f('Endereço', p.resp_endereco, 1)}</div>`}
      <h4>Autorizações</h4>
      <div class="ck"><i class="${p.aceita_email === 'sim' ? 'on' : ''}"></i>Aceito receber por e-mail confirmações e lembretes das sessões.</div>
      <div class="ck"><i class="${ficha ? 'on' : ''}"></i>Li como a clínica usa e protege estes dados (LGPD) e confirmo que são verdadeiros.</div>
      <div class="ft">${ficha ? `Conferida por: ${esc(ficha.conferido_por || '')}` : 'Assinatura do responsável: ______________________________'}<span>${esc([clinic.cnpj ? 'CNPJ ' + clinic.cnpj : '', clinic.telefone].filter(Boolean).join(' · '))}</span></div>`;
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha_cadastro_${slug(p.nome)}</title><style>
      @page{size:A5;margin:9mm}*{box-sizing:border-box}html{background:#e9edf2}body{margin:0;font:9pt/1.35 'Segoe UI',Arial,sans-serif;color:#1d2735}
      .sheet{background:#fff;width:148mm;min-height:210mm;margin:16px auto;padding:9mm;box-shadow:0 4px 24px rgba(0,0,0,.12)}
      .top{display:flex;gap:8pt;align-items:flex-end;border-bottom:1.2pt solid #14305a;padding-bottom:5pt}.top img{width:30pt;height:30pt}
      .cn{font:bold 12pt Georgia,serif;color:#14305a}.sb{color:#5d6a7b}.dt{text-align:right;color:#5d6a7b;font-size:8pt}
      h4{font-size:8.5pt;color:#14305a;margin:9pt 0 3pt;border-bottom:.6pt solid #c9d3df;padding-bottom:1.5pt;text-transform:uppercase;letter-spacing:.4pt}
      .r{display:flex;gap:7pt;margin-bottom:3pt}.c b{display:block;font-weight:normal;color:#5d6a7b;font-size:7.5pt}.c span{display:block;border-bottom:.6pt solid #8a96a6;min-height:12pt}
      .ck{display:flex;gap:6pt;align-items:flex-start;margin:2.5pt 0;color:#3d4a5c}.ck i{width:8pt;height:8pt;border:.7pt solid #3d4a5c;flex:none;margin-top:1.5pt}.ck i.on{background:#3d4a5c}
      .ft{display:flex;justify-content:space-between;margin-top:14pt;color:#5d6a7b;font-size:8pt}
      .bar{position:sticky;top:0;background:#14305a;color:#fff;padding:10px 16px;font:14px 'Segoe UI',Arial,sans-serif;display:flex;gap:10px;align-items:center}
      .bar button{border:0;border-radius:8px;padding:9px 16px;font-weight:600;cursor:pointer;background:#fff;color:#14305a}
      @media print{html{background:#fff}.bar{display:none}.sheet{box-shadow:none;margin:0;padding:0;width:auto;min-height:0}}
      </style></head><body><div class="bar"><span style="flex:1">Ficha em A5. Na impressora, escolha o papel A5 (ou A4 com "Ajustar").</span><button onclick="window.print()">Imprimir</button></div>
      <div class="sheet">${body}</div><script>window.addEventListener("load",function(){setTimeout(function(){window.print()},400)});<\/script></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const w = window.open(url, '_blank');
    if (!w) { URL.revokeObjectURL(url); throw new Error('O navegador bloqueou a janela da ficha. Libere pop-ups para este site e tente de novo.'); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return html;
  }
  function output(doc, fmt) { return fmt === 'word' ? downloadWord(doc) : openPrint(doc); }

  window.LMDocs = { ANAM, DIA, AREAS, areaFor, evolutionDoc, reportDoc, anamneseDoc, fichaCadastro, output, page, age };
})();
