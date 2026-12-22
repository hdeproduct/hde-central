(function (H) {
  var E = H.esc;
  function opts(rows, v, label, blank) { return H.options(rows.map(function (r) { return { value: r[v], label: typeof label === 'function' ? label(r) : r[label] }; }), blank); }
  function listMaster(entity) { return H.api('master.list', { entity: entity, activeOnly: true, pageSize: 100 }).then(function (r) { return r.rows; }); }
  function fail(e) { H.toast(e.message, 'bad'); }
  function host() { return document.getElementById('list'); }
  function bindPager(el, st, load) { el.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; }); }
  function tabs(list, active, onPick) {
    return '<div class="tabs" role="tablist">' + list.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === active) + '" data-tab="' + t[0] + '">' + E(t[1]) + '</button>'; }).join('') + '</div>';
  }
  function bindTabs(root, fn) { root.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { fn(b.getAttribute('data-tab')); }; }); }
  function bar(pct) { return '<div class="bar" role="progressbar" aria-valuenow="' + E(pct) + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + E(pct) + '%"></span></div><small>' + E(pct) + '%</small>'; }
  function secretDialog(title, text, secret) {
    var m = H.modal(title, '<p>' + E(text) + '</p><p><code class="secret" id="secretVal">' + E(secret) + '</code></p><p class="muted">Password ini hanya tampil sekarang. Pengguna wajib menggantinya saat login pertama.</p><p class="actions"><button class="btn" id="copyBtn">Salin</button><button class="btn primary" data-close>Selesai</button></p>');
    m.el.querySelector('#copyBtn').onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(secret).then(function () { H.toast('Disalin.', 'ok'); }); };
  }

  // ================= ASSEMBLY =================
  H.pages.assembly = function (el, id, nav, args) {
    var tab = args[0] === 'queue' ? 'queue' : 'list', st = { q: '', page: 1, status: '' }, can = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>Assembly</h1><p class="muted">Pantau perakitan internal dan vendor</p></div>' +
      tabs([['list', 'Monitoring'], ['queue', 'Antrian penugasan']], tab) + '<div class="card"><div class="toolbar" id="tools"></div><div id="list">' + H.skeleton(5) + '</div></div>';
    bindTabs(el, function (t) { location.hash = '#/assembly/' + (t === 'queue' ? 'queue' : ''); });
    var tools = document.getElementById('tools');
    if (tab === 'queue') return queue(); else return monitor();

    function monitor() {
      tools.innerHTML = '<input class="grow" id="q" type="search" placeholder="Cari unit, SN, order, PIC…" aria-label="Cari"><select id="st" aria-label="Status"><option value="">Semua status</option>' +
        ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select><label class="inline"><input type="checkbox" id="od"> Terlambat saja</label>';
      document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
      document.getElementById('st').onchange = function (e) { st.status = e.target.value; st.page = 1; load(); };
      document.getElementById('od').onchange = function (e) { st.overdue = e.target.checked; st.page = 1; load(); };
      function load() {
        H.api('assembly.list', { q: st.q, status: st.status, overdue: st.overdue, page: st.page, pageSize: 25 }).then(function (res) {
          var cols = [
            { key: 'unit_id', label: 'Unit', render: function (a) { return '<strong class="nowrap">' + E(a.unit_id) + '</strong><br><small class="muted">' + E(a.serial_number || 'SN belum diisi') + '</small>'; } },
            { key: 'product_name', label: 'Produk' }, { key: 'assembly_type', label: 'Tipe / PIC', render: function (a) { return E(a.assembly_type) + (a.vendor_name ? ' · ' + E(a.vendor_name) : '') + '<br><small class="muted">' + E(a.pic_name) + '</small>'; } },
            { key: 'target_date', label: 'Target', render: function (a) { return E(H.fmtDate(a.target_date)) + (a.overdue ? ' ' + H.badge('Terlambat', 'bad') : '') + '<br><small class="muted">update: ' + E(H.fmtDate(a.last_update)) + '</small>'; } },
            { key: 'progress_percent', label: 'Progres', render: function (a) { return bar(a.progress_percent); } },
            { key: 'status', label: 'Status', render: function (a) { return H.statusBadge(a.status) + (a.blocker ? '<br><small class="muted">' + E(a.blocker) + '</small>' : ''); } },
            { key: '_a', label: 'Aksi', render: function (a) {
              var open = ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD'].indexOf(a.status) >= 0, b = '<button class="btn sm" data-hist="' + E(a.assembly_id) + '">Riwayat</button>';
              if (can && open) b = '<button class="btn sm" data-upd="' + E(a.assembly_id) + '">Update</button><button class="btn sm" data-done="' + E(a.assembly_id) + '">Selesaikan</button><button class="btn sm danger" data-cx="' + E(a.assembly_id) + '">Batalkan</button>' + b;
              return '<div class="row-actions">' + b + '</div>'; } }];
          var h = host(); if (!h) return;
          h.innerHTML = H.table(cols, res.rows, H.empty('Belum ada assembly', 'Tugaskan unit dari tab Antrian penugasan.')) + H.pager(res);
          bindPager(h, st, load);
          h.querySelectorAll('[data-upd]').forEach(function (b) { b.onclick = function () {
            H.formDialog('Update progres', [{ name: 'progress_percent', label: 'Progres (0-99%)', type: 'number' }, { name: 'status', label: 'Status', type: 'select', options: H.options(['IN_PROGRESS', 'ON_HOLD'], '(otomatis)') },
              { name: 'description', label: 'Aktivitas / catatan', type: 'textarea', required: true }, { name: 'blocker', label: 'Kendala', hint: 'Wajib jika ON_HOLD.' }, { name: 'activity_date', label: 'Tanggal aktivitas', type: 'date', value: H.today() }],
              function (d) { var p = { assembly_id: b.getAttribute('data-upd') }; Object.keys(d).forEach(function (k) { if (d[k] !== '') p[k] = d[k]; }); if (d.blocker === '') p.blocker = ''; return H.api('assembly.updateProgress', p).then(function () { H.toast('Progres dicatat.', 'ok'); load(); }); }); }; });
          h.querySelectorAll('[data-done]').forEach(function (b) { b.onclick = function () {
            H.formDialog('Selesaikan assembly', [{ name: 'completion_date', label: 'Tanggal selesai', type: 'date', required: true, value: H.today() }, { name: 'description', label: 'Catatan', type: 'textarea' }],
              function (d) { return H.api('assembly.complete', { assembly_id: b.getAttribute('data-done'), completion_date: d.completion_date, description: d.description }).then(function () { H.toast('Assembly selesai.', 'ok'); load(); }); }, 'Selesaikan'); }; });
          h.querySelectorAll('[data-cx]').forEach(function (b) { b.onclick = function () {
            H.formDialog('Batalkan assembly', [{ name: 'reason', label: 'Alasan', type: 'textarea', required: true }],
              function (d) { return H.api('assembly.cancel', { assembly_id: b.getAttribute('data-cx'), reason: d.reason }).then(function () { H.toast('Assembly dibatalkan. Unit dapat ditugaskan ulang.', 'ok'); load(); }); }, 'Batalkan assembly'); }; });
          h.querySelectorAll('[data-hist]').forEach(function (b) { b.onclick = function () {
            var m = H.modal('Riwayat ' + b.getAttribute('data-hist'), H.skeleton(4));
            H.api('assembly.getHistory', { assembly_id: b.getAttribute('data-hist') }).then(function (r) {
              m.el.innerHTML = r.history.length ? '<ol class="timeline">' + r.history.map(function (l) { return '<li><div class="tl-time">' + E(H.fmtDate(l.activity_date)) + ' · ' + E(l.pic_name) + '</div><div>' + E(l.previous_progress) + '% → ' + E(l.current_progress) + '% · ' + H.statusBadge(l.status) + '</div><div>' + E(l.description) + '</div>' + (l.blocker ? '<div class="muted">Kendala: ' + E(l.blocker) + '</div>' : '') + '</li>'; }).join('') + '</ol>' : H.empty('Belum ada riwayat', 'Update progres akan muncul di sini.');
            }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); }); }; });
        }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
      }
      load();
    }

    // Marks units as passed with every checklist item PASS. Sends 25 units per call; reports each failure.
    function bulkPass(ids, reload) {
      listMaster('pic').then(function (pics) {
        if (!pics.length) { H.toast('Tambahkan PIC di Master Data terlebih dahulu.', 'bad'); return; }
        H.formDialog('QC lulus untuk ' + ids.length + ' unit', [{ name: 'inspector_pic_id', label: 'Inspektur', type: 'select', required: true, options: opts(pics, 'pic_id', 'pic_name', 'Pilih inspektur') },
          { name: 'inspection_date', label: 'Tanggal inspeksi', type: 'date', required: true, value: H.today() },
          { name: 'qc_method', label: 'Metode QC', type: 'select', options: H.options(['ONSITE', 'ONLINE'], 'Tidak dicatat') }],
          function (d) {
            var chunks = [], failed = [], passed = 0;
            for (var i = 0; i < ids.length; i += 25) chunks.push(ids.slice(i, i + 25));
            return chunks.reduce(function (p, c) {
              return p.then(function () { return H.api('qc.bulkPass', { unit_ids: c, inspector_pic_id: d.inspector_pic_id, inspection_date: d.inspection_date, qc_method: d.qc_method }).then(function (r) { passed += r.passed.length; failed = failed.concat(r.failed); }); });
            }, Promise.resolve()).then(function () {
              H.toast(passed + ' unit lulus QC.' + (failed.length ? ' ' + failed.length + ' gagal: ' + failed.slice(0, 3).map(function (f) { return f.unit_id + ' (' + f.message + ')'; }).join('; ') : ''), failed.length ? 'bad' : 'ok'); reload();
            });
          }, 'Tandai lulus semua checklist');
      }).catch(fail);
    }

    function queue() {
      tools.innerHTML = '<input class="grow" id="q" type="search" placeholder="Cari unit atau order…" aria-label="Cari">' + (can ? '<button class="btn primary" id="assignBtn">Tugaskan terpilih</button>' : '');
      document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
      function load() {
        H.api('unit.list', { assembly_status: 'NOT_STARTED', q: st.q, page: st.page, pageSize: 50 }).then(function (res) {
          var h = host(); if (!h) return;
          var rows = res.rows.filter(function (u) { return u.unit_status !== 'CANCELLED'; });
          var cols = [{ key: '_s', label: 'Pilih', render: function (u) { return '<input type="checkbox" class="pick" value="' + E(u.unit_id) + '" aria-label="Pilih ' + E(u.unit_id) + '">'; } },
            { key: 'unit_id', label: 'Unit', render: function (u) { return '<strong class="nowrap">' + E(u.unit_id) + '</strong>'; } }, { key: 'order_id', label: 'Order', render: function (u) { return '<a class="nowrap" href="#/orders/' + E(u.order_id) + '">' + E(u.order_id) + '</a>'; } },
            { key: 'product_name', label: 'Produk' }, { key: 'serial_number', label: 'SN', render: function (u) { return E(u.serial_number || '-'); } }];
          h.innerHTML = H.table(cols, rows, H.empty('Antrian kosong', 'Unit yang membutuhkan assembly akan muncul setelah order dikonfirmasi.')) + H.pager(res);
          bindPager(h, st, load);
        }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
      }
      var ab = document.getElementById('assignBtn');
      if (ab) ab.onclick = function () {
        var ids = [].map.call(document.querySelectorAll('.pick:checked'), function (c) { return c.value; });
        if (!ids.length) { H.toast('Pilih minimal satu unit.', 'bad'); return; }
        Promise.all([listMaster('pic'), listMaster('vendor')]).then(function (r) {
          if (!r[0].length) { H.toast('Tambahkan PIC di Master Data terlebih dahulu.', 'bad'); return; }
          H.formDialog('Tugaskan ' + ids.length + ' unit', [{ name: 'pic_id', label: 'PIC', type: 'select', required: true, options: opts(r[0], 'pic_id', 'pic_name', 'Pilih PIC') },
            { name: 'vendor_id', label: 'Vendor', type: 'select', options: opts(r[1], 'vendor_id', 'vendor_name', '(tidak ada)'), hint: 'Wajib untuk assembly VENDOR.' },
            { name: 'start_date', label: 'Tanggal mulai', type: 'date' }, { name: 'target_date', label: 'Target selesai', type: 'date', required: true }, { name: 'notes', label: 'Catatan', type: 'textarea' }],
            function (d) { d.unit_ids = ids; return H.api('assembly.assign', d).then(function () { H.toast('Unit ditugaskan.', 'ok'); load(); }); }, 'Tugaskan');
        }).catch(fail);
      };
      load();
    }
  };

  // ================= QC =================
  H.pages.qc = function (el, id, nav, args) {
    var tab = ['inspections', 'templates'].indexOf(args[0]) >= 0 ? args[0] : 'queue', st = { q: '', page: 1, open: false }, can = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>Quality Control</h1><p class="muted">Inspeksi internal berdasarkan template per kategori</p></div>' +
      tabs([['queue', 'Antrian QC'], ['inspections', 'Inspeksi'], ['templates', 'Template']], tab) + '<div class="card"><div class="toolbar" id="tools"></div><div id="list">' + H.skeleton(5) + '</div></div>';
    bindTabs(el, function (t) { location.hash = '#/qc/' + (t === 'queue' ? '' : t); });
    var tools = document.getElementById('tools');
    if (tab === 'queue') queue(); else if (tab === 'inspections') inspections(); else templates();

    function startInspection(unitId, reinsp) {
      listMaster('pic').then(function (pics) {
        if (!pics.length) { H.toast('Tambahkan PIC di Master Data terlebih dahulu.', 'bad'); return; }
        H.formDialog(reinsp ? 'Reinspeksi ' + unitId : 'Mulai QC ' + unitId, [{ name: 'inspector_pic_id', label: 'Inspektur', type: 'select', required: true, options: opts(pics, 'pic_id', 'pic_name', 'Pilih inspektur') },
          { name: 'inspection_date', label: 'Tanggal inspeksi', type: 'date', required: true, value: H.today() }],
          function (d) { d.unit_id = unitId; return H.api('qc.createInspection', d).then(function (q) { H.toast('Inspeksi dibuat.', 'ok'); openForm(q.qc_id); }); }, 'Buat inspeksi');
      }).catch(fail);
    }

    function queue() {
      tools.innerHTML = '<input class="grow" id="q" type="search" placeholder="Cari unit, SN, order…" aria-label="Cari">' + (can ? '<button class="btn primary" id="bulkPass" disabled>QC lulus terpilih</button>' : '');
      document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
      function load() {
        H.api('qc.getQueue', { q: st.q, page: st.page, pageSize: 25 }).then(function (res) {
          var h = host(); if (!h) return;
          h.innerHTML = H.table([{ key: '_s', label: 'Pilih', render: function (u) { return can && !u.reinspection ? '<input type="checkbox" class="pickQ" value="' + E(u.unit_id) + '" aria-label="Pilih ' + E(u.unit_id) + '">' : ''; } }, { key: 'unit_id', label: 'Unit', render: function (u) { return '<strong class="nowrap">' + E(u.unit_id) + '</strong>'; } }, { key: 'order_id', label: 'Order', render: function (u) { return '<a class="nowrap" href="#/orders/' + E(u.order_id) + '">' + E(u.order_id) + '</a>'; } },
            { key: 'product_name', label: 'Produk' }, { key: 'serial_number', label: 'SN' }, { key: 'qc_status', label: 'Status QC', render: function (u) { return H.statusBadge(u.reinspection ? 'FAIL' : 'PENDING') + (u.reinspection ? ' <small class="muted">perlu reinspeksi</small>' : ''); } },
            { key: '_a', label: 'Aksi', render: function (u) { return can ? '<button class="btn sm primary" data-qc="' + E(u.unit_id) + '" data-re="' + (u.reinspection ? 1 : 0) + '">' + (u.reinspection ? 'Reinspeksi' : 'Mulai QC') + '</button>' : ''; } }],
            res.rows, H.empty('Tidak ada unit dalam antrian', 'Unit masuk antrian setelah memiliki Serial Number dan assembly selesai.')) + H.pager(res);
          bindPager(h, st, load);
          h.querySelectorAll('[data-qc]').forEach(function (b) { b.onclick = function () { startInspection(b.getAttribute('data-qc'), b.getAttribute('data-re') === '1'); }; });
          var bp = document.getElementById('bulkPass');
          if (bp) {
            var sync = function () { var n = h.querySelectorAll('.pickQ:checked').length; bp.disabled = !n; bp.textContent = n ? 'QC lulus terpilih (' + n + ')' : 'QC lulus terpilih'; };
            h.querySelectorAll('.pickQ').forEach(function (c) { c.onchange = sync; }); sync();
            bp.onclick = function () { bulkPass([].map.call(h.querySelectorAll('.pickQ:checked'), function (c) { return c.value; }), load); };
          }
        }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
      }
      load();
    }

    function inspections() {
      tools.innerHTML = '<input class="grow" id="q" type="search" placeholder="Cari QC, unit, SN, order…" aria-label="Cari"><label class="inline"><input type="checkbox" id="op"> Belum selesai saja</label>';
      document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
      document.getElementById('op').onchange = function (e) { st.open = e.target.checked; st.page = 1; load(); };
      function load() {
        H.api('qc.list', { q: st.q, open: st.open, page: st.page, pageSize: 25 }).then(function (res) {
          var h = host(); if (!h) return;
          h.innerHTML = H.table([{ key: 'qc_id', label: 'QC', render: function (q) { return '<span class="nowrap">' + E(q.qc_id) + '</span>' + (q.reinspection_of ? '<br><small class="muted">reinspeksi</small>' : ''); } }, { key: 'unit_id', label: 'Unit', render: function (q) { return '<span class="nowrap">' + E(q.unit_id) + '</span><br><small class="muted">' + E(q.serial_number) + '</small>'; } },
            { key: 'product_name', label: 'Produk' }, { key: 'inspection_date', label: 'Tanggal', render: function (q) { return E(H.fmtDate(q.inspection_date)); } }, { key: 'inspector_name', label: 'Inspektur' },
            { key: 'template_version', label: 'Versi templ.' }, { key: 'qc_result', label: 'Hasil', render: function (q) { return q.qc_result ? H.statusBadge(q.qc_result) : H.badge('Belum selesai', 'warn'); } },
            { key: '_a', label: 'Aksi', render: function (q) { return '<button class="btn sm" data-open="' + E(q.qc_id) + '">' + (q.open && can ? 'Isi hasil' : 'Lihat') + '</button>'; } }],
            res.rows, H.empty('Belum ada inspeksi', 'Mulai dari tab Antrian QC.')) + H.pager(res);
          bindPager(h, st, load);
          h.querySelectorAll('[data-open]').forEach(function (b) { b.onclick = function () { openForm(b.getAttribute('data-open'), load); }; });
        }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
      }
      load();
    }

    function openForm(qcId, after) {
      var m = H.modal('Inspeksi ' + qcId, H.skeleton(6));
      m.el.parentNode.classList.add('wide');
      H.api('qc.getDetail', { qc_id: qcId }).then(function (r) {
        var qc = r.qc, done = qc.qc_result !== '', editable = !done && can;
        var rows = r.details.map(function (d) {
          if (!editable) return '<tr><td data-label="Item">' + E(d.item_name_snapshot) + '</td><td data-label="Hasil">' + (d.result ? H.statusBadge(d.result) : '-') + '</td><td data-label="Catatan">' + E(d.notes) + '</td></tr>';
          return '<tr data-item="' + E(d.template_item_id) + '"><td data-label="Item"><strong>' + E(d.item_name_snapshot) + '</strong>' + (d.is_mandatory ? ' *' : '') + (d.inspection_method ? '<br><small class="muted">' + E(d.inspection_method) + '</small>' : '') + '</td>' +
            '<td data-label="Hasil"><select name="result" aria-label="Hasil ' + E(d.item_name_snapshot) + '"><option value="">-</option><option>PASS</option><option>FAIL</option><option>NOT_APPLICABLE</option></select></td>' +
            '<td data-label="Catatan"><input name="notes" placeholder="Catatan / defect" aria-label="Catatan ' + E(d.item_name_snapshot) + '"><input name="measurement_value" placeholder="Nilai ukur (opsional)"></td></tr>';
        }).join('');
        m.el.innerHTML = '<dl class="kv"><dt>Unit</dt><dd>' + E(qc.unit_id) + ' · ' + E(r.unit.serial_number) + '</dd><dt>Template</dt><dd>versi ' + E(qc.template_version) + '</dd><dt>Tanggal</dt><dd>' + E(H.fmtDate(qc.inspection_date)) + '</dd><dt>Hasil</dt><dd>' + (done ? H.statusBadge(qc.qc_result) : H.badge('Belum selesai', 'warn')) + '</dd></dl>' +
          '<div class="table-wrap"><table class="table qc-table"><thead><tr><th>Item</th><th>Hasil</th><th>Catatan</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
          (done ? (qc.defect_summary ? '<p><strong>Defect / tindakan:</strong> ' + E(qc.defect_summary) + '</p>' : '') + (qc.conditional_approved_by ? '<p><strong>Disetujui oleh:</strong> ' + E(qc.conditional_approved_by) + ' — ' + E(qc.conditional_approval_note) + '</p>' : '') :
          (editable ? '<div class="field" style="margin-top:16px"><label for="dsum">Ringkasan defect / tindakan perbaikan</label><textarea id="dsum" rows="2"></textarea><small class="muted">Wajib jika ada item FAIL.</small></div>' +
            '<div class="field check"><label><input type="checkbox" id="cond"> Terima bersyarat (CONDITIONAL) dengan persetujuan teknis</label></div><div id="condBox" hidden><div class="field"><label for="appr">Disetujui oleh</label><input id="appr"></div><div class="field"><label for="apprn">Catatan persetujuan</label><input id="apprn"></div></div>' +
            '<div class="err" id="qErr" role="alert"></div><p class="actions"><button class="btn" data-close>Tutup</button><button class="btn primary" id="qSubmit">Simpan hasil</button></p>' : '')) ;
        if (!editable) return;
        document.getElementById('cond').onchange = function (e) { document.getElementById('condBox').hidden = !e.target.checked; };
        document.getElementById('qSubmit').onclick = function () {
          var btn = this, err = document.getElementById('qErr');
          var details = [].map.call(m.el.querySelectorAll('tr[data-item]'), function (tr) { return { template_item_id: tr.getAttribute('data-item'), result: tr.querySelector('[name=result]').value, notes: tr.querySelector('[name=notes]').value.trim(), measurement_value: tr.querySelector('[name=measurement_value]').value.trim() }; });
          var cond = document.getElementById('cond').checked, body = { qc_id: qcId, details: details, defect_summary: document.getElementById('dsum').value.trim() };
          if (cond) { body.result = 'CONDITIONAL'; body.approved_by = document.getElementById('appr').value.trim(); body.approval_note = document.getElementById('apprn').value.trim(); }
          btn.disabled = true; err.textContent = '';
          H.api('qc.submitResult', body).then(function (q) { H.toast('Hasil QC: ' + q.qc_result, q.qc_result === 'FAIL' ? 'bad' : 'ok'); m.close(); if (after) after(); else location.hash = '#/qc/inspections'; }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
        };
      }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); });
    }

    function templates() {
      tools.innerHTML = '<div class="grow muted">Versi template tidak dapat diubah setelah dibuat. Untuk memperbaiki, buat versi baru.</div>' + (can ? '<button class="btn primary" id="newTpl">Template baru</button>' : '');
      function load() {
        H.api('qc.listTemplates', {}).then(function (res) {
          var h = host(); if (!h) return;
          h.innerHTML = H.table([{ key: 'template_name', label: 'Template' }, { key: 'category_name', label: 'Kategori' }, { key: 'version', label: 'Versi' }, { key: 'effective_date', label: 'Berlaku', render: function (t) { return E(H.fmtDate(t.effective_date)); } },
            { key: 'item_count', label: 'Item' }, { key: 'is_active', label: 'Status', render: function (t) { return String(t.is_active).toUpperCase() === 'TRUE' ? H.badge('Aktif', 'ok') : H.badge('Nonaktif', 'idle'); } },
            { key: '_a', label: 'Aksi', render: function (t) { var on = String(t.is_active).toUpperCase() === 'TRUE'; return '<div class="row-actions"><button class="btn sm" data-view="' + E(t.qc_template_id) + '">Lihat</button>' + (can ? '<button class="btn sm" data-tog="' + E(t.qc_template_id) + '" data-on="' + (on ? 0 : 1) + '">' + (on ? 'Nonaktifkan' : 'Aktifkan') + '</button>' : '') + '</div>'; } }],
            res.rows, H.empty('Belum ada template QC', can ? 'Buat template checklist per kategori produk. Checklist resmi perusahaan belum diisi oleh sistem.' : 'Template belum dibuat.'));
          h.querySelectorAll('[data-view]').forEach(function (b) { b.onclick = function () {
            var m = H.modal('Checklist template', H.skeleton(4));
            H.api('qc.getTemplate', { qc_template_id: b.getAttribute('data-view') }).then(function (r) { m.el.innerHTML = H.table([{ key: 'sort_order', label: '#' }, { key: 'item_name', label: 'Item' }, { key: 'inspection_method', label: 'Metode' }, { key: 'is_mandatory', label: 'Wajib', render: function (i) { return String(i.is_mandatory).toUpperCase() === 'TRUE' ? 'Ya' : 'Tidak'; } }], r.items); }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); }); }; });
          h.querySelectorAll('[data-tog]').forEach(function (b) { b.onclick = function () { H.api('qc.setTemplateActive', { qc_template_id: b.getAttribute('data-tog'), is_active: b.getAttribute('data-on') === '1' }).then(function () { load(); }).catch(fail); }; });
        }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
      }
      var nb = document.getElementById('newTpl');
      if (nb) nb.onclick = function () {
        listMaster('category').then(function (cats) {
          H.formDialog('Template QC baru', [{ name: 'category_id', label: 'Kategori', type: 'select', required: true, options: opts(cats, 'category_id', 'category_name', 'Pilih kategori') }, { name: 'template_name', label: 'Nama template', required: true },
            { name: 'version', label: 'Versi', required: true, value: '1' }, { name: 'effective_date', label: 'Berlaku sejak', type: 'date', required: true, value: H.today() },
            { name: 'items', label: 'Checklist (satu item per baris)', type: 'textarea', required: true, hint: 'Format: Nama item | Metode pemeriksaan | W atau O (W = wajib, O = opsional; kosong = wajib)' }],
            function (d) {
              var items = d.items.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { item_name: p[0], inspection_method: p[1] || '', is_mandatory: (p[2] || 'W').toUpperCase() !== 'O' }; });
              return H.api('qc.createTemplate', { category_id: d.category_id, template_name: d.template_name, version: d.version, effective_date: d.effective_date, items: items }).then(function () { H.toast('Template dibuat.', 'ok'); load(); });
            });
        }).catch(fail);
      };
      load();
    }
  };

  // ================= DELIVERY =================
  H.pages.delivery = function (el) {
    var st = { q: '', status: '', page: 1 }, can = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>Delivery</h1><p class="muted">Satu order dapat dikirim bertahap (partial delivery)</p></div><div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari no. pengiriman, order, customer, resi…" aria-label="Cari">' +
      '<select id="st" aria-label="Status"><option value="">Semua status</option>' + ['PREPARATION', 'READY', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'PARTIAL_DELIVERED', 'FAILED', 'CANCELLED'].map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
      (can ? '<button class="btn primary" id="newDlv">Pengiriman baru</button>' : '') + '</div><div id="list">' + H.skeleton(5) + '</div></div>';
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('st').onchange = function (e) { st.status = e.target.value; st.page = 1; load(); };
    function load() {
      H.api('delivery.list', { q: st.q, status: st.status, page: st.page, pageSize: 25 }).then(function (res) {
        var h = host(); if (!h) return;
        h.innerHTML = H.table([{ key: 'delivery_number', label: 'No. pengiriman', render: function (d) { return '<a class="nowrap" href="#" data-d="' + E(d.delivery_id) + '">' + E(d.delivery_number) + '</a>'; } },
          { key: 'order_id', label: 'Order', render: function (d) { return '<a class="nowrap" href="#/orders/' + E(d.order_id) + '">' + E(d.order_id) + '</a>'; } }, { key: 'customer_name', label: 'Customer' },
          { key: 'scheduled_date', label: 'Jadwal', render: function (d) { return E(H.fmtDate(d.scheduled_date)); } }, { key: 'unit_count', label: 'Unit' }, { key: 'courier', label: 'Kurir' },
          { key: 'delivery_status', label: 'Status', render: function (d) { return H.statusBadge(d.delivery_status); } }], res.rows, H.empty('Belum ada pengiriman', can ? 'Klik Pengiriman baru. Hanya unit yang lolos QC yang dapat dikirim.' : 'Belum ada data.')) + H.pager(res);
        bindPager(h, st, load);
        h.querySelectorAll('[data-d]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); detail(a.getAttribute('data-d')); }; });
      }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
    }

    function unitChecks(units) {
      return units.length ? '<div class="field"><label>Unit (lolos QC) <button type="button" class="btn sm" data-all>Pilih semua</button></label>' + units.map(function (u) { return '<label class="inline"><input type="checkbox" class="pickU" value="' + E(u.unit_id) + '"> ' + E(u.unit_id) + ' · ' + E(u.serial_number) + ' · ' + E(u.product_name) + '</label>'; }).join('') + '</div>' : '<p class="muted">Tidak ada unit yang siap dikirim untuk order ini.</p>';
    }

    var nd = document.getElementById('newDlv');
    if (nd) nd.onclick = function () {
      Promise.all([H.api('order.list', { status: 'IN_PROGRESS', pageSize: 100 }), H.api('order.list', { status: 'CONFIRMED', pageSize: 100 })]).then(function (r) {
        var orders = r[0].rows.concat(r[1].rows);
        if (!orders.length) { H.toast('Belum ada order CONFIRMED atau IN_PROGRESS.', 'bad'); return; }
        var m = H.modal('Pengiriman baru', '<form novalidate>' + H.fieldHtml({ name: 'order_id', label: 'Order', type: 'select', required: true, options: opts(orders, 'order_id', function (o) { return o.order_id + ' · ' + o.customer_name; }, 'Pilih order') }, 'nd') +
          '<div id="unitBox"></div>' + H.fieldHtml({ name: 'scheduled_date', label: 'Tanggal jadwal', type: 'date', required: true, value: H.today() }, 'nd') + H.fieldHtml({ name: 'courier', label: 'Kurir / ekspedisi' }, 'nd') + H.fieldHtml({ name: 'sender_name', label: 'PIC pengirim' }, 'nd') + H.fieldHtml({ name: 'estimated_arrival', label: 'Estimasi tiba', type: 'date' }, 'nd') +
          H.fieldHtml({ name: 'delivery_address', label: 'Alamat pengiriman', type: 'textarea', hint: 'Kosongkan untuk memakai alamat customer.' }, 'nd') + H.fieldHtml({ name: 'notes', label: 'Catatan' }, 'nd') +
          '<div class="err" id="ndErr" role="alert"></div><p class="actions"><button type="button" class="btn" data-close>Batal</button><button class="btn primary" type="submit">Buat pengiriman</button></p></form>');
        var f = m.el.querySelector('form'); m.el.parentNode.classList.add('wide');
        f.querySelector('[name=order_id]').onchange = function (e) {
          var box = document.getElementById('unitBox'); box.innerHTML = e.target.value ? H.skeleton(3) : '';
          if (e.target.value) H.api('delivery.getEligibleUnits', { order_id: e.target.value }).then(function (u) { box.innerHTML = unitChecks(u); var all = box.querySelector('[data-all]'); if (all) all.onclick = function () { box.querySelectorAll('.pickU').forEach(function (c) { c.checked = true; }); }; }).catch(function (x) { box.innerHTML = H.errorState(x.message); });
        };
        f.onsubmit = function (ev) {
          ev.preventDefault();
          var err = document.getElementById('ndErr'), d = H.readFields(f, [{ name: 'order_id' }, { name: 'scheduled_date' }, { name: 'courier' }, { name: 'sender_name' }, { name: 'estimated_arrival' }, { name: 'delivery_address' }, { name: 'notes' }]);
          d.unit_ids = [].map.call(f.querySelectorAll('.pickU:checked'), function (c) { return c.value; });
          if (!d.order_id || !d.scheduled_date) { err.textContent = 'Order dan tanggal jadwal wajib diisi.'; return; }
          if (!d.unit_ids.length) { err.textContent = 'Pilih minimal satu unit.'; return; }
          H.api('delivery.create', d).then(function (x) { H.toast('Pengiriman ' + x.delivery_number + ' dibuat.', 'ok'); m.close(); load(); }).catch(function (e) { err.textContent = e.message; });
        };
      }).catch(fail);
    };

    function detail(deliveryId) {
      var m = H.modal('Pengiriman', H.skeleton(6)); m.el.parentNode.classList.add('wide');
      function render() {
        H.api('delivery.getDetail', { delivery_id: deliveryId }).then(function (r) {
          var d = r.delivery, editable = ['PREPARATION', 'READY'].indexOf(d.delivery_status) >= 0 && can, act = '';
          var live = r.items.filter(function (i) { return i.received_status === 'PENDING'; });
          var S = function (to, label, cls) { return '<button class="btn ' + (cls || '') + '" data-to="' + to + '">' + label + '</button>'; };
          if (can) {
            if (d.delivery_status === 'PREPARATION') act = S('READY', 'Tandai siap kirim', 'primary');
            if (d.delivery_status === 'READY') act = S('SHIPPED', 'Kirim', 'primary');
            if (d.delivery_status === 'SHIPPED') act = S('IN_TRANSIT', 'Dalam perjalanan');
            if (['SHIPPED', 'IN_TRANSIT'].indexOf(d.delivery_status) >= 0) act += '<button class="btn primary" data-recv>Konfirmasi diterima</button>' + S('FAILED', 'Gagal kirim', 'danger');
            if (editable) act += '<button class="btn" data-add>Tambah unit</button>' + S('CANCELLED', 'Batalkan', 'danger');
          }
          m.el.innerHTML = '<div class="toolbar"><div class="grow"><strong>' + E(d.delivery_number) + '</strong> ' + H.statusBadge(d.delivery_status) + '</div>' + act + '</div>' +
            '<dl class="kv"><dt>Order</dt><dd><a href="#/orders/' + E(d.order_id) + '">' + E(d.order_id) + '</a></dd><dt>Jadwal</dt><dd>' + E(H.fmtDate(d.scheduled_date)) + '</dd><dt>Kirim aktual</dt><dd>' + E(H.fmtDate(d.actual_ship_date)) + '</dd><dt>Kurir / resi</dt><dd>' + E(d.courier || '-') + ' / ' + E(d.tracking_number || '-') + '</dd><dt>Alamat</dt><dd>' + E(d.delivery_address) + '</dd>' +
            (d.received_date ? '<dt>Diterima</dt><dd>' + E(H.fmtDate(d.received_date)) + ' oleh ' + E(d.receiver_name) + (d.bast_number ? ' (BAST ' + E(d.bast_number) + ')' : '') + '</dd>' : '') + '</dl>' +
            '<h2 style="margin-top:16px">Unit</h2>' + H.table([{ key: 'unit_id', label: 'Unit', render: function (i) { return '<span class="nowrap">' + E(i.unit_id) + '</span>'; } }, { key: 'serial_number', label: 'SN' }, { key: 'product_name', label: 'Produk' },
              { key: 'received_status', label: 'Status', render: function (i) { return H.statusBadge(i.received_status) + (i.notes ? '<br><small class="muted">' + E(i.notes) + '</small>' : ''); } },
              { key: '_a', label: '', render: function (i) { return editable && i.received_status === 'PENDING' ? '<button class="btn sm danger" data-rm="' + E(i.unit_id) + '">Keluarkan</button>' : ''; } }], r.items) + '<h2 style="margin-top:16px">Riwayat</h2>' + H.timeline(r.activity);
          m.el.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { H.api('delivery.removeUnits', { delivery_id: deliveryId, unit_ids: [b.getAttribute('data-rm')] }).then(function () { render(); load(); }).catch(fail); }; });
          var add = m.el.querySelector('[data-add]');
          if (add) add.onclick = function () {
            H.api('delivery.getEligibleUnits', { order_id: d.order_id }).then(function (u) {
              var mm = H.modal('Tambah unit', '<div>' + unitChecks(u) + '</div><p class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="addGo">Tambahkan</button></p>');
              mm.el.querySelector('#addGo').onclick = function () { var ids = [].map.call(mm.el.querySelectorAll('.pickU:checked'), function (c) { return c.value; }); if (!ids.length) return; H.api('delivery.addUnits', { delivery_id: deliveryId, unit_ids: ids }).then(function () { mm.close(); render(); load(); }).catch(fail); };
            }).catch(fail);
          };
          m.el.querySelectorAll('[data-to]').forEach(function (b) { b.onclick = function () {
            var to = b.getAttribute('data-to'), go = function (extra) { return H.api('delivery.updateStatus', Object.assign({ delivery_id: deliveryId, status: to }, extra || {})).then(function () { H.toast('Status diperbarui.', 'ok'); render(); load(); }); };
            if (to === 'SHIPPED') H.formDialog('Kirim', [{ name: 'actual_ship_date', label: 'Tanggal kirim aktual', type: 'date', required: true, value: H.today() }, { name: 'courier', label: 'Kurir', value: d.courier }, { name: 'tracking_number', label: 'No. resi' }], go, 'Kirim');
            else if (to === 'FAILED' || to === 'CANCELLED') H.formDialog('Alasan', [{ name: 'reason', label: 'Alasan', type: 'textarea', required: true }], go);
            else go().catch(fail);
          }; });
          var rv = m.el.querySelector('[data-recv]');
          if (rv) rv.onclick = function () {
            var fields = [{ name: 'received_date', label: 'Tanggal terima', type: 'date', required: true, value: H.today() }, { name: 'receiver_name', label: 'Nama penerima', required: true }, { name: 'bast_number', label: 'No. BAST' }];
            var mm = H.modal('Konfirmasi diterima', '<form novalidate>' + fields.map(function (f) { return H.fieldHtml(f, 'rv'); }).join('') + '<h2>Kondisi unit</h2>' + live.map(function (i) { return '<div class="item-row recv" data-u="' + E(i.unit_id) + '"><label class="inline"><input type="checkbox" name="ok" checked> ' + E(i.unit_id) + ' diterima</label><div class="field"><input name="n" placeholder="Catatan (wajib jika tidak diterima)" aria-label="Catatan ' + E(i.unit_id) + '"></div></div>'; }).join('') +
              '<div class="err" id="rvErr" role="alert"></div><p class="actions"><button type="button" class="btn" data-close>Batal</button><button class="btn primary" type="submit">Konfirmasi</button></p></form>');
            mm.el.querySelector('form').onsubmit = function (ev) {
              ev.preventDefault();
              var p = H.readFields(ev.target, fields); p.delivery_id = deliveryId;
              p.items = [].map.call(ev.target.querySelectorAll('.recv'), function (row) { return { unit_id: row.getAttribute('data-u'), received: row.querySelector('[name=ok]').checked, notes: row.querySelector('[name=n]').value.trim() }; });
              H.api('delivery.confirmReceived', p).then(function () { mm.close(); H.toast('Penerimaan dikonfirmasi.', 'ok'); render(); load(); }).catch(function (e) { document.getElementById('rvErr').textContent = e.message; });
            };
          };
        }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); });
      }
      render();
    }
    load();
  };

  // ================= USERS (SUPER_ADMIN) =================
  H.pages.users = function (el) {
    el.innerHTML = '<div class="page-head"><h1>Pengguna</h1><p class="muted">Hanya akun terdaftar yang dapat masuk</p></div><div class="card"><div class="toolbar"><div class="grow"></div><button class="btn primary" id="newUser">Tambah pengguna</button></div><div id="list">' + H.skeleton(4) + '</div></div>';
    var ROLES = [{ value: 'ADMIN_HDE', label: 'Admin HDe' }, { value: 'LEAD_PBS', label: 'Lead PBS' }, { value: 'SUPER_ADMIN', label: 'Super Admin' }];
    function load() {
      H.api('user.list').then(function (rows) {
        var h = host(); if (!h) return;
        h.innerHTML = H.table([{ key: 'full_name', label: 'Nama' }, { key: 'email', label: 'Email' }, { key: 'role_id', label: 'Role' }, { key: 'is_active', label: 'Status', render: function (u) { return u.is_active ? H.badge('Aktif', 'ok') : H.badge('Nonaktif', 'idle'); } },
          { key: 'last_login_at', label: 'Login terakhir', render: function (u) { return E(H.fmtDateTime(u.last_login_at)); } },
          { key: '_a', label: 'Aksi', render: function (u) { return '<div class="row-actions"><button class="btn sm" data-role="' + E(u.user_id) + '" data-cur="' + E(u.role_id) + '">Role</button><button class="btn sm" data-act="' + E(u.user_id) + '" data-on="' + (u.is_active ? 0 : 1) + '">' + (u.is_active ? 'Nonaktifkan' : 'Aktifkan') + '</button><button class="btn sm" data-rs="' + E(u.user_id) + '">Reset password</button></div>'; } }], rows);
        h.querySelectorAll('[data-act]').forEach(function (b) { b.onclick = function () { H.api('user.setActive', { user_id: b.getAttribute('data-act'), is_active: b.getAttribute('data-on') === '1' }).then(function () { load(); }).catch(fail); }; });
        h.querySelectorAll('[data-role]').forEach(function (b) { b.onclick = function () { H.formDialog('Ubah role', [{ name: 'role_id', label: 'Role', type: 'select', options: ROLES, value: b.getAttribute('data-cur') }], function (d) { return H.api('user.changeRole', { user_id: b.getAttribute('data-role'), role_id: d.role_id }).then(function () { load(); }); }); }; });
        h.querySelectorAll('[data-rs]').forEach(function (b) { b.onclick = function () { H.confirmBox('Reset password pengguna ini? Password lama tidak berlaku lagi.', 'Reset').then(function (ok) { if (ok) H.api('user.resetPassword', { user_id: b.getAttribute('data-rs') }).then(function (r) { secretDialog('Password sementara', 'Berikan password ini kepada pengguna.', r.temporaryPassword); }).catch(fail); }); }; });
      }).catch(function (e) { var h = host(); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('newUser').onclick = function () {
      H.formDialog('Tambah pengguna', [{ name: 'full_name', label: 'Nama lengkap', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'role_id', label: 'Role', type: 'select', options: ROLES, value: 'ADMIN_HDE' }],
        function (d) { return H.api('user.create', d).then(function (r) { load(); secretDialog('Pengguna dibuat', 'Password sementara untuk ' + r.user.email + ':', r.temporaryPassword); }); }, 'Buat pengguna');
    };
    load();
  };
})(window.HDE);
