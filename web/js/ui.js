(function (H) {
  H.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  H.toast = function (msg, kind) {
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    document.getElementById('toasts').appendChild(el);
    setTimeout(function () { el.remove(); }, 4500);
  };
  H.badge = function (text, kind) { return '<span class="badge ' + kind + '">' + H.esc(text) + '</span>'; };
  H.empty = function (title, text) { return '<div class="empty"><h2>' + H.esc(title) + '</h2><p>' + H.esc(text) + '</p></div>'; };
  H.skeleton = function (n) { return new Array(n || 4).join('<div class="skeleton"></div>') + '<div class="skeleton"></div>'; };
  H.errorState = function (msg) { return '<div class="banner bad" role="alert">' + H.esc(msg) + '</div>'; };
})(window.HDE);
