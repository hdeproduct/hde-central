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

  // Display labels only; stored values stay as the backend enums.
  var LABEL = { RECEIVED: 'Diterima', VALIDATED: 'Divalidasi', CONFIRMED: 'Dikonfirmasi', IN_PROGRESS: 'Berjalan', ON_HOLD: 'Ditahan', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan',
    NOT_STARTED: 'Belum mulai', SCHEDULED: 'Terjadwal', NOT_REQUIRED: 'Tidak perlu', PENDING: 'Menunggu', PASS: 'Lulus', FAIL: 'Gagal', CONDITIONAL: 'Bersyarat',
    PENDING_SERIAL: 'Menunggu SN', REGISTERED: 'Terdaftar', NOT_READY: 'Belum siap', PREPARATION: 'Persiapan', READY: 'Siap kirim', SHIPPED: 'Dikirim', IN_TRANSIT: 'Dalam perjalanan',
    DELIVERED: 'Diterima', PARTIAL_DELIVERED: 'Diterima sebagian', FAILED: 'Gagal kirim', OPEN: 'Terbuka', ASSIGNED: 'Ditugaskan', WAITING_PART: 'Menunggu part', WAITING_VENDOR: 'Menunggu vendor',
    RESOLVED: 'Teratasi', CLOSED: 'Ditutup', REJECTED: 'Ditolak', ACTIVE: 'Aktif', EXPIRING_SOON: 'Segera berakhir', EXPIRED: 'Berakhir', VOID: 'Void', LOW: 'Rendah', NORMAL: 'Normal', HIGH: 'Tinggi', URGENT: 'Mendesak',
    REPLACED: 'Diganti', B2B: 'B2B', B2G: 'B2G', B2C: 'B2C', SPK_ISSUED: 'SPK turun', UNPAID: 'Belum dibayar', DP_PAID: 'DP dibayar', SETTLING: 'Pelunasan', PAID: 'Lunas', WAITING_CONFIRMATION: 'Menunggu konfirmasi', ON_GOING: 'On going', READY_FOR_QC: 'Siap QC', ONSITE: 'Onsite', ONLINE: 'Online', INTERNAL: 'Internal', VENDOR: 'Vendor', PRINCIPAL: 'Principal', NONE: 'Tanpa assembly', CONFIGURATION: 'Konfigurasi', COMPLAINT: 'Komplain', SERVICE: 'Service', RETURN: 'Return', REPLACEMENT: 'Penggantian', WARRANTY_CLAIM: 'Klaim garansi' };
  H.label = function (v) { var s = String(v == null ? '' : v); return LABEL[s] || s.replace(/_/g, ' '); };
  var KIND = { ok: ['COMPLETED', 'PASS', 'DELIVERED', 'REGISTERED', 'ACTIVE', 'RESOLVED', 'NOT_REQUIRED'], info: ['IN_PROGRESS', 'CONFIRMED', 'VALIDATED', 'SCHEDULED', 'SHIPPED', 'IN_TRANSIT', 'ASSIGNED', 'READY'],
    warn: ['RECEIVED', 'PENDING_SERIAL', 'PENDING', 'ON_HOLD', 'NOT_STARTED', 'HIGH', 'URGENT', 'CONDITIONAL', 'EXPIRING_SOON', 'OPEN', 'WAITING_PART', 'WAITING_VENDOR', 'PARTIAL_DELIVERED', 'PREPARATION'],
    bad: ['CANCELLED', 'FAIL', 'FAILED', 'EXPIRED', 'REJECTED', 'VOID'] };
  H.statusBadge = function (st) {
    var kind = 'idle', txt = String(st || '-'), i = txt.indexOf(': '), raw = i > 0 ? txt.slice(i + 2) : txt;
    Object.keys(KIND).forEach(function (k) { if (KIND[k].indexOf(raw) >= 0) kind = k; });
    return H.badge(i > 0 ? txt.slice(0, i + 2) + H.label(txt.slice(i + 2)) : H.label(txt), kind);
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
    } else if (f.type === 'unit') {
      h = '<div class="unitpick" data-params="' + E(JSON.stringify(f.params || {})) + '"><input type="search" placeholder="Cari unit, SN, order, produk…" aria-label="Cari unit"><select id="' + id + '" name="' + f.name + '"' + req + '></select></div>';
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
    H.bindPickers(m.el);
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
    return (blank != null ? [{ value: '', label: blank }] : []).concat(list.map(function (x) { return typeof x === 'string' ? { value: x, label: H.label(x) } : x; }));
  };
})(window.HDE);

// ---- Phase 4 components ----
(function (H) {
  var E = H.esc, MAX_MB = 10, OK = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

  function readBase64(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { rej(new Error('File tidak dapat dibaca.')); };
      r.readAsDataURL(file);
    });
  }

  function download(doc) {
    return H.api('document.getFile', { document_id: doc.document_id }).then(function (f) {
      var bin = atob(f.data_base64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([bytes], { type: f.mime_type }));
      var a = document.createElement('a'); a.href = url; a.download = f.file_name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    });
  }

  // Lists and uploads documents for one record. docTypes: [{value,label}]. extra(doc) returns extra button html; onExtra(doc) handles it.
  H.docsPanel = function (el, refType, refId, docTypes, opts) {
    opts = opts || {};
    var can = H.canWrite();
    el.innerHTML = (can ? '<div class="toolbar"><select id="dpType" aria-label="Jenis dokumen">' + docTypes.map(function (t) { return '<option value="' + E(t.value) + '">' + E(t.label) + '</option>'; }).join('') + '</select>' +
      '<input type="file" id="dpFile" accept=".pdf,.jpg,.jpeg,.png,.webp" aria-label="Pilih file"><button class="btn primary" id="dpGo">Unggah</button></div><p class="muted" style="margin-bottom:12px">PDF, JPG, PNG, atau WEBP. Maksimal ' + MAX_MB + ' MB. File tersimpan privat di Google Drive.</p>' : '') + '<div id="dpList">' + H.skeleton(3) + '</div>';
    function load() {
      H.api('document.list', { reference_type: refType, reference_id: refId }).then(function (docs) {
        var host = el.querySelector('#dpList'); if (!host) return;
        host.innerHTML = H.table([{ key: 'file_name', label: 'File', render: function (d) { return '<span class="break">' + E(d.file_name) + '</span>'; } }, { key: 'document_type', label: 'Jenis' },
          { key: 'uploaded_at', label: 'Diunggah', render: function (d) { return E(H.fmtDateTime(d.uploaded_at)) + '<br><small class="muted">' + E(d.uploaded_by) + '</small>'; } },
          { key: '_a', label: 'Aksi', render: function (d) { return '<div class="row-actions"><button class="btn sm" data-dl="' + E(d.document_id) + '">Unduh</button>' + (opts.extraLabel && can ? '<button class="btn sm" data-ex="' + E(d.document_id) + '">' + E(opts.extraLabel) + '</button>' : '') + '</div>'; } }],
          docs, H.empty('Belum ada dokumen', can ? 'Pilih file lalu klik Unggah.' : 'Belum ada dokumen.'));
        host.querySelectorAll('[data-dl]').forEach(function (b) { b.onclick = function () { b.disabled = true; download({ document_id: b.getAttribute('data-dl') }).catch(function (e) { H.toast(e.message, 'bad'); }).then(function () { b.disabled = false; }); }; });
        host.querySelectorAll('[data-ex]').forEach(function (b) { b.onclick = function () { opts.onExtra(b.getAttribute('data-ex')); }; });
      }).catch(function (e) { var h = el.querySelector('#dpList'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    var go = el.querySelector('#dpGo');
    if (go) go.onclick = function () {
      var f = el.querySelector('#dpFile').files[0];
      if (!f) { H.toast('Pilih file terlebih dahulu.', 'bad'); return; }
      if (f.size > MAX_MB * 1048576) { H.toast('Ukuran file melebihi ' + MAX_MB + ' MB.', 'bad'); return; }
      if (f.type && OK.indexOf(f.type) < 0) { H.toast('Tipe file tidak diizinkan.', 'bad'); return; }
      go.disabled = true; go.textContent = 'Mengunggah…';
      readBase64(f).then(function (b64) { return H.api('document.upload', { reference_type: refType, reference_id: refId, document_type: el.querySelector('#dpType').value, file_name: f.name, data_base64: b64 }); })
        .then(function () { H.toast('Dokumen diunggah.', 'ok'); el.querySelector('#dpFile').value = ''; load(); })
        .catch(function (e) { H.toast(e.message, 'bad'); }).then(function () { go.disabled = false; go.textContent = 'Unggah'; });
    };
    load();
  };

  // Unit search + select. Used through fieldHtml type "unit".
  H.bindPickers = function (root) {
    root.querySelectorAll('.unitpick').forEach(function (box) {
      var input = box.querySelector('input'), sel = box.querySelector('select'), params = JSON.parse(box.getAttribute('data-params') || '{}');
      function run() {
        H.api('unit.list', Object.assign({ q: input.value, pageSize: 20 }, params)).then(function (r) {
          sel.innerHTML = '<option value="">' + (r.rows.length ? 'Pilih unit (' + r.total + ' ditemukan)' : 'Tidak ada unit yang cocok') + '</option>' + r.rows.map(function (u) { return '<option value="' + E(u.unit_id) + '">' + E(u.unit_id) + ' · ' + E(u.serial_number || 'tanpa SN') + ' · ' + E(u.product_name) + '</option>'; }).join('');
        }).catch(function (e) { sel.innerHTML = '<option value="">' + E(e.message) + '</option>'; });
      }
      input.oninput = H.debounce(run, 300);
      run();
    });
  };
})(window.HDE);
