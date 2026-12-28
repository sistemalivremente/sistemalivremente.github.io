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
  window.LM_PEDE = function (base, q, post) {
    if (navigator.onLine === false) return Promise.reject(new Error('sem internet'));
    if (quebrou) return ponte(base, q, post);
    return direto(base, q, post).catch(function () { return ponte(base, q, post).then(function (d) { quebrou = true; return d; }); });
  };
})();
