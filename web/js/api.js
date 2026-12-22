// Transport adapter. Same request/response contract over google.script.run (GAS) or fetch (PWA).
(function (H) {
  var TOKEN_KEY = 'hde.token';
  H.token = {
    get: function () { return sessionStorage.getItem(TOKEN_KEY); },
    set: function (t) { sessionStorage.setItem(TOKEN_KEY, t); },
    clear: function () { sessionStorage.removeItem(TOKEN_KEY); }
  };

  function send(json) {
    if (window.google && google.script && google.script.run) {
      return new Promise(function (resolve, reject) {
        google.script.run.withSuccessHandler(resolve).withFailureHandler(function (e) { reject(new Error(e && e.message || 'Gagal terhubung')); }).apiDispatch(json);
      });
    }
    if (!H.config.API_URL) return Promise.reject(new Error('API_URL belum dikonfigurasi.'));
    // text/plain avoids a CORS preflight, which Apps Script cannot answer.
    return fetch(H.config.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: json, redirect: 'follow' })
      .then(function (r) { return r.text(); });
  }

  H.api = function (action, payload) {
    var req = JSON.stringify({ action: action, payload: payload || {}, token: H.token.get() });
    return send(req).then(function (txt) {
      var res;
      try { res = JSON.parse(txt); } catch (e) { throw new Error('Respons server tidak valid.'); }
      if (!res.success) {
        var err = new Error(res.error && res.error.message || 'Terjadi kesalahan.');
        err.code = res.error && res.error.code;
        if (err.code === 'UNAUTHENTICATED') { H.token.clear(); H.session = null; if (H.onSessionEnd) H.onSessionEnd(); }
        throw err;
      }
      return res.data;
    });
  };
})(window.HDE);
