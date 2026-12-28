/* Conversa das páginas públicas com o robô. Tenta o caminho direto; se o Google falhar
   ("Não foi possível abrir o arquivo"), usa uma página do próprio robô como ponte. */
(function () {
  var quebrou = false, pronta = null;
  var ORIGEM = /^https:\/\/([\w-]+\.googleusercontent\.com|script\.google\.com)$/;
  function direto(base, q, post) {
    var ctl = window.AbortController ? new AbortController() : null, o = post
      ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(q) } : { cache: 'no-store' };
    var rel = !post && ctl ? setTimeout(function () { ctl.abort(); }, 12000) : 0;
    if (ctl) o.signal = ctl.signal;
    var url = post ? base : base + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
    return fetch(url, o).then(function (r) { return r.json(); }).then(function (d) { clearTimeout(rel); return d; }, function (e) { clearTimeout(rel); throw e; });
  }
  function abre(base) {
    if (pronta) return pronta;
    pronta = new Promise(function (ok, erro) {
      var f = document.createElement('iframe'), n = 0, fila = {};
      f.title = 'Conexão com a clínica'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
      f.credentialless = true;   // sem os logins do Google deste navegador: várias contas abertas quebram o endereço
      f.style.cssText = 'position:absolute;left:-9999px;top:0;width:10px;height:10px;border:0';
      function ouve(ev) {
        var d = ev.data;
        if (!ORIGEM.test(ev.origin) || !d || d.lm !== 'ponte') return;
        if (d.pronta) {
          clearTimeout(rel); f.onload = null;
          var para = ev.source, origem = ev.origin;
          ok(function (q, post) {
            return new Promise(function (sim, nao) {
              var id = ++n; fila[id] = { sim: sim, nao: nao, rel: setTimeout(function () { delete fila[id]; nao(new Error('demorou')); }, 60000) };
              para.postMessage({ lm: 'ponte', id: id, post: !!post, q: JSON.stringify(q) }, origem);
            });
          });
          return;
        }
        var p = fila[d.id]; if (!p) return;
        delete fila[d.id]; clearTimeout(p.rel);
        try { if (d.erro) throw new Error('robô'); p.sim(JSON.parse(d.r)); } catch (e) { p.nao(e); }
      }
      function desiste() { clearTimeout(rel); window.removeEventListener('message', ouve); f.remove(); pronta = null; erro(new Error('ponte')); }
      var rel = setTimeout(desiste, 25000);
      f.onload = function () { clearTimeout(rel); rel = setTimeout(desiste, 12000); };   // abriu, mas a ponte não respondeu
      window.addEventListener('message', ouve);
      f.src = base + '?a=ponte';
      document.body.appendChild(f);
    });
    return pronta;
  }
  function ponte(base, q, post) { return abre(base).then(function (manda) { return manda(q, post); }); }
  function espera(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  /* Leitura: tenta os dois caminhos e fica com o que responder primeiro. Repetir não muda nada no robô. */
  function le(base, q) {
    return new Promise(function (ok, erro) {
      var feito = false, falta = 4, usou = false;
      function sim(d) { if (!feito) { feito = true; ok(d); } }
      function nao() { if (--falta === 0 && !feito) erro(new Error('robô')); }
      function usaPonte() { if (usou || feito) return; usou = true; ponte(base, q).then(function (d) { quebrou = true; sim(d); }).catch(nao); }
      function tenta() { return feito ? Promise.resolve() : direto(base, q).then(sim); }
      if (quebrou) usaPonte(); else setTimeout(usaPonte, 5000);
      tenta().catch(function () { nao(); usaPonte(); return espera(1500).then(tenta).catch(function () { nao(); return espera(3000).then(tenta).catch(nao); }); });
    });
  }
  /* Gravação: um caminho de cada vez. Se o primeiro gravou e só a resposta se perdeu, o robô avisa que já recebeu. */
  function grava(base, q, post) {
    var a = quebrou ? ponte : direto, b = quebrou ? direto : ponte;
    return a(base, q, post).catch(function () { return b(base, q, post); });
  }
  window.LM_PEDE = function (base, q, post) {
    if (navigator.onLine === false) return Promise.reject(new Error('sem internet'));
    return post || q.a === 'resp' ? grava(base, q, post) : le(base, q);
  };
  /* Botão pra tentar de novo, em vez de deixar a pessoa parada no aviso. */
  window.LM_TENTAR = function () {
    var c = document.querySelector('#m .done'); if (!c) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'go n'; b.style.marginTop = '14px'; b.textContent = 'Tentar de novo';
    b.onclick = function () { location.reload(); }; c.appendChild(b);
  };
})();
