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

// ---- Phase 2 components ----
(function (H) {
  var E = H.esc;
  H.fmtDate = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : (s || '-'); };
  H.fmtDateTime = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : (s || '-'); };
  H.today = function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  H.debounce = function (fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; };
  H.canWrite = function () { return H.session && H.session.role !== 'LEAD_PBS'; };

  var KIND = { ok: ['COMPLETED', 'PASS', 'DELIVERED', 'REGISTERED', 'ACTIVE'], info: ['IN_PROGRESS', 'CONFIRMED', 'VALIDATED', 'SCHEDULED', 'SHIPPED'],
    warn: ['RECEIVED', 'PENDING_SERIAL', 'PENDING', 'ON_HOLD', 'NOT_STARTED', 'HIGH', 'URGENT'], bad: ['CANCELLED', 'FAIL', 'FAILED'] };
  H.statusBadge = function (st) {
    var kind = 'idle';
    Object.keys(KIND).forEach(function (k) { if (KIND[k].indexOf(st) >= 0) kind = k; });
    return H.badge(String(st || '-').replace(/_/g, ' '), kind);
  };

  H.modal = function (title, bodyHtml, opts) {
    var prev = document.activeElement, wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle"><div class="modal-head"><h2 id="mTitle">' + E(title) + '</h2><button class="btn" data-close aria-label="Tutup">Tutup</button></div><div class="modal-body">' + bodyHtml + '</div></div>';
    document.body.appendChild(wrap);
    function close() { document.removeEventListener('keydown', onKey); wrap.remove(); if (prev && prev.focus) prev.focus(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.hasAttribute('data-close')) close(); });
    var first = wrap.querySelector('input,select,textarea,button:not([data-close])'); if (first) first.focus();
    return { el: wrap.querySelector('.modal-body'), close: close };
  };

  H.confirmBox = function (msg, okLabel) {
    return new Promise(function (resolve) {
      var m = H.modal('Konfirmasi', '<p>' + E(msg) + '</p><p class="actions"><button class="btn" data-no>Batal</button><button class="btn primary" data-yes>' + E(okLabel || 'Ya, lanjutkan') + '</button></p>');
      m.el.querySelector('[data-no]').onclick = function () { m.close(); resolve(false); };
      m.el.querySelector('[data-yes]').onclick = function () { m.close(); resolve(true); };
    });
  };

  // field: {name,label,type,options,required,value,hint}
  H.fieldHtml = function (f, prefix) {
    var id = (prefix || 'f') + '_' + f.name, v = f.value == null ? '' : f.value, req = f.required ? ' required' : '', h = '';
    if (f.type === 'select') {
      h = '<select id="' + id + '" name="' + f.name + '"' + req + '>' + (f.options || []).map(function (o) { return '<option value="' + E(o.value) + '"' + (String(o.value) === String(v) ? ' selected' : '') + '>' + E(o.label) + '</option>'; }).join('') + '</select>';
    } else if (f.type === 'textarea') {
      h = '<textarea id="' + id + '" name="' + f.name + '" rows="3"' + req + '>' + E(v) + '</textarea>';
    } else if (f.type === 'checkbox') {
      return '<div class="field check"><label><input type="checkbox" id="' + id + '" name="' + f.name + '"' + (v === true || String(v).toUpperCase() === 'TRUE' ? ' checked' : '') + '> ' + E(f.label) + '</label></div>';
    } else {
      h = '<input id="' + id + '" name="' + f.name + '" type="' + (f.type || 'text') + '" value="' + E(v) + '"' + req + (f.type === 'number' ? ' min="0"' : '') + '>';
    }
    return '<div class="field"><label for="' + id + '">' + E(f.label) + (f.required ? ' *' : '') + '</label>' + h + (f.hint ? '<small class="muted">' + E(f.hint) + '</small>' : '') + '</div>';
  };
  H.readFields = function (root, fields) {
    var o = {};
    fields.forEach(function (f) {
      var el = root.querySelector('[name="' + f.name + '"]');
      if (el) o[f.name] = f.type === 'checkbox' ? el.checked : el.value.trim();
    });
    return o;
  };

  // Opens a form dialog. submit(data) must return a promise; the dialog closes on success.
  H.formDialog = function (title, fields, submit, okLabel) {
    var m = H.modal(title, '<form novalidate>' + fields.map(function (f) { return H.fieldHtml(f, 'fd'); }).join('') + '<div class="err" role="alert" id="fdErr"></div><p class="actions"><button type="button" class="btn" data-close>Batal</button><button class="btn primary" type="submit">' + E(okLabel || 'Simpan') + '</button></p></form>');
    var form = m.el.querySelector('form'), err = m.el.querySelector('#fdErr');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var data = H.readFields(form, fields);
      var miss = fields.filter(function (f) { return f.required && !data[f.name]; })[0];
      if (miss) { err.textContent = miss.label + ' wajib diisi.'; return; }
      var btn = form.querySelector('.primary'); btn.disabled = true; err.textContent = '';
      submit(data).then(function () { m.close(); }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
    return m;
  };

  // columns: [{key,label,render(row)->html}]. Cells carry data-label so CSS can turn rows into cards on mobile.
  H.table = function (columns, rows, emptyHtml) {
    if (!rows.length) return emptyHtml || H.empty('Tidak ada data', 'Belum ada data yang sesuai.');
    return '<div class="table-wrap"><table class="table"><thead><tr>' + columns.map(function (c) { return '<th scope="col">' + E(c.label) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + columns.map(function (c) { return '<td data-label="' + E(c.label) + '">' + (c.render ? c.render(r) : E(r[c.key])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  };

  H.pager = function (res) {
    if (!res || res.pages <= 1) return res ? '<p class="muted pager">' + res.total + ' data</p>' : '';
    return '<nav class="pager" aria-label="Halaman"><button class="btn" data-page="' + (res.page - 1) + '"' + (res.page <= 1 ? ' disabled' : '') + '>Sebelumnya</button><span>Halaman ' + res.page + ' dari ' + res.pages + ' (' + res.total + ' data)</span><button class="btn" data-page="' + (res.page + 1) + '"' + (res.page >= res.pages ? ' disabled' : '') + '>Berikutnya</button></nav>';
  };

  H.timeline = function (entries) {
    if (!entries.length) return H.empty('Belum ada riwayat', 'Aktivitas akan tercatat di sini.');
    return '<ol class="timeline">' + entries.map(function (a) {
      var what = a.field_name ? E(a.field_name) + ': ' + E(a.old_value || '-') + ' → ' + E(a.new_value || '-') : E(a.activity_action);
      return '<li><div class="tl-time">' + E(H.fmtDateTime(a.timestamp)) + ' · ' + E(a.actor) + '</div><div>' + what + '</div>' + (a.activity_description ? '<div class="muted">' + E(a.activity_description) + '</div>' : '') + '</li>';
    }).join('') + '</ol>';
  };

  H.options = function (list, blank) {
    return (blank != null ? [{ value: '', label: blank }] : []).concat(list.map(function (x) { return typeof x === 'string' ? { value: x, label: x.replace(/_/g, ' ') } : x; }));
  };
})(window.HDE);
