(function (H) {
  var E = H.esc;
  var PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'], PARTIES = ['INTERNAL', 'VENDOR', 'PRINCIPAL'];
  var CASE_TYPES = ['COMPLAINT', 'SERVICE', 'RETURN', 'REPLACEMENT'];
  // Display hint only; the server enforces transitions.
  var CASE_NEXT = { OPEN: ['ASSIGNED', 'IN_PROGRESS', 'REJECTED'], ASSIGNED: ['IN_PROGRESS', 'REJECTED'], IN_PROGRESS: ['WAITING_PART', 'WAITING_VENDOR', 'RESOLVED', 'REJECTED'], WAITING_PART: ['IN_PROGRESS', 'RESOLVED'], WAITING_VENDOR: ['IN_PROGRESS', 'RESOLVED'], RESOLVED: ['CLOSED', 'IN_PROGRESS'] };
  function fail(e) { H.toast(e.message, 'bad'); }
  function opts(rows, v, label, blank) { return H.options(rows.map(function (r) { return { value: r[v], label: r[label] }; }), blank); }
  function listMaster(entity) { return H.api('master.list', { entity: entity, activeOnly: true, pageSize: 100 }).then(function (r) { return r.rows; }); }
  function bindPager(el, st, load) { el.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; }); }
  function unitLink(id) { return '<a class="nowrap" href="#/units/' + E(id) + '">' + E(id) + '</a>'; }

  // ================= AFTER-SALES =================
  H.pages.aftersales = function (el) {
    var st = { q: '', status: '', type: '', page: 1, open: false }, can = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>After-Sales</h1><p class="muted">Komplain, service, return, replacement, dan klaim garansi</p></div><div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari case, unit, SN, customer…" aria-label="Cari">' +
      '<select id="ty" aria-label="Jenis"><option value="">Semua jenis</option>' + CASE_TYPES.concat(['WARRANTY_CLAIM']).map(function (t) { return '<option value="' + t + '">' + H.label(t) + '</option>'; }).join('') + '</select>' +
      '<label class="inline"><input type="checkbox" id="op"> Masih terbuka</label><label class="inline"><input type="checkbox" id="od"> Lewat SLA</label>' + (can ? '<button class="btn primary" id="newCase">Case baru</button>' : '') + '</div><div id="list">' + H.skeleton(5) + '</div></div>';
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('ty').onchange = function (e) { st.type = e.target.value; st.page = 1; load(); };
    document.getElementById('op').onchange = function (e) { st.open = e.target.checked; st.page = 1; load(); };
    document.getElementById('od').onchange = function (e) { st.overdue = e.target.checked; st.page = 1; load(); };
    function load() {
      H.api('case.list', { q: st.q, case_type: st.type, open: st.open, overdue: st.overdue, page: st.page, pageSize: 25 }).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        h.innerHTML = H.table([{ key: 'case_number', label: 'Case', render: function (c) { return '<a class="nowrap" href="#" data-c="' + E(c.case_id) + '">' + E(c.case_number) + '</a>'; } }, { key: 'case_type', label: 'Jenis', render: function (c) { return E(H.label(c.case_type)); } },
          { key: 'unit_id', label: 'Unit', render: function (c) { return unitLink(c.unit_id) + '<br><small class="muted">' + E(c.serial_number) + '</small>'; } }, { key: 'customer_name', label: 'Customer' },
          { key: 'reported_date', label: 'Dilaporkan', render: function (c) { return E(H.fmtDate(c.reported_date)); } },
          { key: 'sla_due_date', label: 'SLA', render: function (c) { return c.sla_due_date ? E(H.fmtDate(c.sla_due_date)) + (c.overdue ? ' ' + H.badge('Lewat', 'bad') : '') : '-'; } },
          { key: 'priority', label: 'Prioritas', render: function (c) { return H.statusBadge(c.priority); } }, { key: 'case_status', label: 'Status', render: function (c) { return H.statusBadge(c.case_status); } }],
          res.rows, H.empty('Belum ada case', can ? 'Klik Case baru. Klaim garansi dibuat dari menu Garansi.' : 'Belum ada data.')) + H.pager(res);
        bindPager(h, st, load);
        h.querySelectorAll('[data-c]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); detail(a.getAttribute('data-c')); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    var nb = document.getElementById('newCase');
    if (nb) nb.onclick = function () {
      Promise.all([listMaster('pic'), listMaster('vendor')]).then(function (r) {
        H.formDialog('Case baru', [{ name: 'unit_id', label: 'Unit (sudah diterima customer)', type: 'unit', required: true, params: { delivery_status: 'DELIVERED' } },
          { name: 'case_type', label: 'Jenis', type: 'select', required: true, options: H.options(CASE_TYPES) }, { name: 'customer_complaint', label: 'Keluhan customer', type: 'textarea', required: true },
          { name: 'priority', label: 'Prioritas', type: 'select', value: 'NORMAL', options: H.options(PRIORITIES) }, { name: 'handling_party', label: 'Ditangani oleh', type: 'select', options: H.options(PARTIES) },
          { name: 'vendor_id', label: 'Vendor', type: 'select', options: opts(r[1], 'vendor_id', 'vendor_name', '(tidak ada)'), hint: 'Wajib jika ditangani VENDOR.' },
          { name: 'assigned_pic_id', label: 'PIC', type: 'select', options: opts(r[0], 'pic_id', 'pic_name', '(belum ditugaskan)') }, { name: 'sla_due_date', label: 'Batas SLA', type: 'date', hint: 'Kosongkan jika belum ada ketentuan SLA.' }],
          function (d) { Object.keys(d).forEach(function (k) { if (d[k] === '') delete d[k]; }); return H.api('case.create', d).then(function (c) { H.toast('Case ' + c.case_number + ' dibuat.', 'ok'); load(); }); }, 'Buat case');
      }).catch(fail);
    };

    function detail(caseId) {
      var m = H.modal('Case', H.skeleton(6)); m.el.parentNode.classList.add('wide');
      function render() {
        H.api('case.getDetail', { case_id: caseId }).then(function (r) {
          var c = r.case, open = ['CLOSED', 'REJECTED'].indexOf(c.case_status) < 0, act = '';
          if (can && open) {
            (CASE_NEXT[c.case_status] || []).forEach(function (n) { act += '<button class="btn ' + (n === 'REJECTED' ? 'danger' : (n === 'CLOSED' || n === 'RESOLVED' ? 'primary' : '')) + '" data-to="' + n + '">' + E(H.label(n)) + '</button>'; });
            act += '<button class="btn" data-edit>Ubah data</button><button class="btn" data-note>Tambah catatan</button>';
            if (c.case_type === 'REPLACEMENT' && !c.replacement_unit_id) act += '<button class="btn" data-link>Hubungkan unit pengganti</button>';
          }
          var tabs = [['info', 'Ringkasan'], ['docs', 'Dokumen'], ['log', 'Aktivitas']], tab = m.tab || 'info';
          m.el.innerHTML = '<div class="toolbar"><div class="grow"><strong>' + E(c.case_number) + '</strong> ' + H.statusBadge(c.case_status) + ' ' + H.statusBadge(c.priority) + (r.overdue ? ' ' + H.badge('Lewat SLA', 'bad') : '') + '</div>' + act + '</div>' +
            '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === tab) + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="cBody"></div>';
          var body = m.el.querySelector('#cBody');
          if (tab === 'info') {
            var kv = [['Jenis', H.label(c.case_type)], ['Unit', c.unit_id + ' · ' + (r.unit.serial_number || '-')], ['Customer', r.customer ? r.customer.customer_name : '-'], ['Dilaporkan', H.fmtDate(c.reported_date)], ['Batas SLA', c.sla_due_date ? H.fmtDate(c.sla_due_date) : '-'],
              ['Ditangani oleh', c.handling_party], ['Keluhan', c.customer_complaint], ['Diagnosis', c.diagnosis || '-'], ['Resolusi', c.resolution || '-'], ['Ditutup', c.closed_date ? H.fmtDate(c.closed_date) : '-']];
            if (r.replacement_unit) kv.push(['Unit pengganti', r.replacement_unit.unit_id + ' · ' + (r.replacement_unit.serial_number || '-')]);
            if (r.replaces_case) kv.push(['Pengganti untuk', r.replaces_case]);
            body.innerHTML = '<dl class="kv">' + kv.map(function (x) { return '<dt>' + E(x[0]) + '</dt><dd>' + E(x[1]) + '</dd>'; }).join('') + '</dl>';
          } else if (tab === 'docs') {
            H.docsPanel(body, 'CASE', c.case_id, [{ value: 'EVIDENCE', label: 'Bukti / foto' }, { value: 'REPORT', label: 'Laporan service' }, { value: 'OTHER', label: 'Lainnya' }]);
          } else {
            body.innerHTML = r.logs.length ? '<ol class="timeline">' + r.logs.map(function (l) { return '<li><div class="tl-time">' + E(H.fmtDateTime(l.activity_date)) + (l.pic_name ? ' · ' + E(l.pic_name) : '') + '</div><div>' + E(l.activity_type) + (l.status_after && l.status_before !== l.status_after ? ': ' + E(l.status_before || '-') + ' → ' + E(l.status_after) : '') + '</div><div class="muted">' + E(l.description) + '</div></li>'; }).join('') + '</ol>' : H.empty('Belum ada aktivitas', '');
          }
          m.el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { m.tab = b.getAttribute('data-tab'); render(); }; });
          m.el.querySelectorAll('[data-to]').forEach(function (b) { b.onclick = function () {
            var to = b.getAttribute('data-to'), fields = [{ name: 'note', label: 'Catatan', type: 'textarea', required: to === 'REJECTED' }];
            if (to === 'RESOLVED' || to === 'CLOSED') fields.unshift({ name: 'resolution', label: 'Resolusi', type: 'textarea', required: !c.resolution, value: c.resolution });
            H.formDialog('Ubah status ke ' + H.label(to), fields, function (d) { return H.api('case.updateStatus', { case_id: caseId, status: to, note: d.note, resolution: d.resolution }).then(function () { H.toast('Status diperbarui.', 'ok'); render(); load(); }); });
          }; });
          var ed = m.el.querySelector('[data-edit]');
          if (ed) ed.onclick = function () {
            Promise.all([listMaster('pic'), listMaster('vendor')]).then(function (x) {
              H.formDialog('Ubah data case', [{ name: 'diagnosis', label: 'Diagnosis', type: 'textarea', value: c.diagnosis }, { name: 'assigned_pic_id', label: 'PIC', type: 'select', options: opts(x[0], 'pic_id', 'pic_name', '(belum ditugaskan)'), value: c.assigned_pic_id },
                { name: 'handling_party', label: 'Ditangani oleh', type: 'select', options: H.options(PARTIES), value: c.handling_party }, { name: 'vendor_id', label: 'Vendor', type: 'select', options: opts(x[1], 'vendor_id', 'vendor_name', '(tidak ada)'), value: c.vendor_id },
                { name: 'priority', label: 'Prioritas', type: 'select', options: H.options(PRIORITIES), value: c.priority }, { name: 'sla_due_date', label: 'Batas SLA', type: 'date', value: c.sla_due_date }],
                function (d) { return H.api('case.update', Object.assign({ case_id: caseId }, d)).then(function () { H.toast('Tersimpan.', 'ok'); render(); load(); }); });
            }).catch(fail);
          };
          var nt = m.el.querySelector('[data-note]');
          if (nt) nt.onclick = function () { H.formDialog('Catatan aktivitas', [{ name: 'description', label: 'Catatan', type: 'textarea', required: true }], function (d) { return H.api('case.addLog', { case_id: caseId, description: d.description }).then(function () { render(); }); }); };
          var lk = m.el.querySelector('[data-link]');
          if (lk) lk.onclick = function () { H.formDialog('Hubungkan unit pengganti', [{ name: 'replacement_unit_id', label: 'Unit pengganti', type: 'unit', required: true, hint: 'Unit pengganti harus sudah tercatat di sistem (mis. dari order pengganti).' }],
            function (d) { return H.api('case.linkReplacement', { case_id: caseId, replacement_unit_id: d.replacement_unit_id }).then(function () { H.toast('Unit pengganti dihubungkan.', 'ok'); render(); load(); }); }); };
        }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); });
      }
      render();
    }
    load();
  };

  // ================= WARRANTY =================
  H.pages.warranty = function (el) {
    var st = { q: '', status: '', page: 1, soon: '' }, can = H.canWrite(), soonDays = 30;
    el.innerHTML = '<div class="page-head"><h1>Garansi</h1><p class="muted">Masa garansi ditetapkan dari dokumen sumber, bukan otomatis dari tanggal kirim</p></div><div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari unit, SN, customer, order…" aria-label="Cari">' +
      '<select id="st" aria-label="Status"><option value="">Semua status</option>' + ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'NOT_STARTED', 'CLAIMED', 'VOID'].map(function (s) { return '<option value="' + s + '">' + (s === 'CLAIMED' ? 'Ada klaim terbuka' : H.label(s)) + '</option>'; }).join('') + '</select>' +
      '<select id="ex" aria-label="Segera berakhir"><option value="">Semua masa</option><option value="30">Berakhir ≤ 30 hari</option><option value="60">Berakhir ≤ 60 hari</option><option value="90">Berakhir ≤ 90 hari</option></select>' +
      (can ? '<button class="btn primary" id="newW">Tambah garansi</button>' : '') + '</div><div id="list">' + H.skeleton(5) + '</div></div>';
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('st').onchange = function (e) { st.status = e.target.value; st.page = 1; load(); };
    document.getElementById('ex').onchange = function (e) { st.soon = e.target.value; st.page = 1; load(); };
    function load() {
      H.api('warranty.list', { q: st.q, status: st.status, expiring_within_days: st.soon, page: st.page, pageSize: 25 }).then(function (res) {
        soonDays = res.expiring_soon_days;
        var h = document.getElementById('list'); if (!h) return;
        h.innerHTML = H.table([{ key: 'unit_id', label: 'Unit', render: function (w) { return unitLink(w.unit_id) + '<br><small class="muted">' + E(w.serial_number) + '</small>'; } }, { key: 'product_name', label: 'Produk' }, { key: 'customer_name', label: 'Customer' },
          { key: 'warranty_start', label: 'Mulai', render: function (w) { return E(H.fmtDate(w.warranty_start)); } }, { key: 'warranty_end', label: 'Berakhir', render: function (w) { return E(H.fmtDate(w.warranty_end)) + (w.days_left !== '' && w.days_left >= 0 ? '<br><small class="muted">' + E(w.days_left) + ' hari lagi</small>' : ''); } },
          { key: 'warranty_type', label: 'Jenis' }, { key: 'effective_status', label: 'Status', render: function (w) { return H.statusBadge(w.effective_status) + (w.claimed ? ' ' + H.badge('Klaim terbuka', 'info') : ''); } },
          { key: '_a', label: 'Aksi', render: function (w) { return '<button class="btn sm" data-w="' + E(w.warranty_id) + '">Detail</button>'; } }], res.rows,
          H.empty('Belum ada data garansi', can ? 'Klik Tambah garansi dan isi tanggal mulai, durasi, dan dasar garansinya.' : 'Belum ada data.')) + H.pager(res) + '<p class="muted pager">Garansi dianggap "segera berakhir" jika sisa ≤ ' + E(soonDays) + ' hari (pengaturan sementara, dapat diubah di konfigurasi).</p>';
        bindPager(h, st, load);
        h.querySelectorAll('[data-w]').forEach(function (b) { b.onclick = function () { detail(res.rows.filter(function (x) { return x.warranty_id === b.getAttribute('data-w'); })[0]); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    var nb = document.getElementById('newW');
    if (nb) nb.onclick = function () {
      H.formDialog('Tambah garansi', [{ name: 'unit_id', label: 'Unit', type: 'unit', required: true }, { name: 'warranty_start', label: 'Tanggal mulai garansi', type: 'date', required: true, hint: 'Sesuai dokumen garansi/kontrak.' },
        { name: 'warranty_duration', label: 'Durasi (bulan)', type: 'number', required: true }, { name: 'warranty_type', label: 'Jenis garansi', hint: 'Mis. Principal, Toko, Perpanjangan.' },
        { name: 'warranty_terms', label: 'Ketentuan / dasar garansi', type: 'textarea', hint: 'Wajib diisi bila belum ada dokumen sumber. Dokumen dapat diunggah dari halaman Detail.' }],
        function (d) { Object.keys(d).forEach(function (k) { if (d[k] === '') delete d[k]; }); return H.api('warranty.create', d).then(function () { H.toast('Garansi dicatat.', 'ok'); load(); }); }, 'Simpan');
    };

    function detail(w) {
      var m = H.modal('Garansi ' + w.unit_id, H.skeleton(5)); m.el.parentNode.classList.add('wide');
      function render() {
        H.api('warranty.getHistory', { unit_id: w.unit_id }).then(function (r) {
          var cur = r.warranties.filter(function (x) { return x.warranty_id === w.warranty_id; })[0], voided = cur.effective_status === 'VOID', tab = m.tab || 'info', act = '';
          act += '<button class="btn" data-verify>Verifikasi hari ini</button>';
          if (can && !voided) act += '<button class="btn primary" data-claim>Ajukan klaim</button><button class="btn" data-edit>Ubah</button><button class="btn danger" data-void>VOID</button>';
          m.el.innerHTML = '<div class="toolbar"><div class="grow">' + H.statusBadge(cur.effective_status) + (cur.claimed ? ' ' + H.badge('Klaim terbuka', 'info') : '') + '</div>' + act + '</div>' +
            '<div class="tabs" role="tablist">' + [['info', 'Ringkasan'], ['docs', 'Dokumen sumber'], ['hist', 'Riwayat perubahan']].map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === tab) + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="wBody"></div>';
          var body = m.el.querySelector('#wBody');
          if (tab === 'info') {
            var kv = [['Unit', cur.unit_id + ' · ' + (w.serial_number || '-')], ['Mulai', H.fmtDate(cur.warranty_start)], ['Berakhir', H.fmtDate(cur.warranty_end)], ['Durasi', cur.warranty_duration + ' bulan'], ['Jenis', cur.warranty_type || '-'], ['Ketentuan', cur.warranty_terms || '-'], ['Dokumen sumber', cur.source_document_id || '-']];
            body.innerHTML = '<dl class="kv">' + kv.map(function (x) { return '<dt>' + E(x[0]) + '</dt><dd>' + E(x[1]) + '</dd>'; }).join('') + '</dl>' + (r.claims.length ? '<h2 style="margin-top:16px">Klaim</h2>' + H.table([{ key: 'case_number', label: 'Case' }, { key: 'reported_date', label: 'Tanggal', render: function (c) { return E(H.fmtDate(c.reported_date)); } }, { key: 'case_status', label: 'Status', render: function (c) { return H.statusBadge(c.case_status); } }], r.claims) : '');
          } else if (tab === 'docs') {
            H.docsPanel(body, 'WARRANTY', cur.warranty_id, [{ value: 'CONTRACT', label: 'Kontrak / dokumen garansi' }, { value: 'CARD', label: 'Kartu garansi' }, { value: 'OTHER', label: 'Lainnya' }], voided ? {} : { extraLabel: 'Jadikan sumber', onExtra: function (docId) {
              H.api('warranty.update', { warranty_id: cur.warranty_id, source_document_id: docId, reason: 'Dokumen sumber dilampirkan' }).then(function () { H.toast('Dokumen ditetapkan sebagai sumber.', 'ok'); render(); load(); }).catch(fail); } });
          } else {
            body.innerHTML = H.timeline(r.history.filter(function (h) { return h.reference_id === cur.warranty_id; }));
          }
          m.el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { m.tab = b.getAttribute('data-tab'); render(); }; });
          m.el.querySelector('[data-verify]').onclick = function () { H.api('warranty.verify', { unit_id: w.unit_id }).then(function (v) { H.modal('Hasil verifikasi', '<p>' + H.statusBadge(v.status) + '</p><p>' + E(v.message) + '</p><p class="actions"><button class="btn primary" data-close>Tutup</button></p>'); }).catch(fail); };
          var cl = m.el.querySelector('[data-claim]');
          if (cl) cl.onclick = function () { H.formDialog('Klaim garansi', [{ name: 'customer_complaint', label: 'Keluhan customer', type: 'textarea', required: true }, { name: 'priority', label: 'Prioritas', type: 'select', value: 'NORMAL', options: H.options(PRIORITIES) }],
            function (d) { d.unit_id = w.unit_id; return H.api('warranty.claim', d).then(function (x) { H.toast('Klaim dibuat: ' + x.case.case_number, 'ok'); render(); load(); }); }, 'Ajukan klaim'); };
          var ed = m.el.querySelector('[data-edit]');
          if (ed) ed.onclick = function () { H.formDialog('Ubah garansi', [{ name: 'warranty_start', label: 'Tanggal mulai', type: 'date', required: true, value: cur.warranty_start }, { name: 'warranty_duration', label: 'Durasi (bulan)', type: 'number', required: true, value: cur.warranty_duration },
            { name: 'warranty_type', label: 'Jenis', value: cur.warranty_type }, { name: 'warranty_terms', label: 'Ketentuan', type: 'textarea', value: cur.warranty_terms }, { name: 'reason', label: 'Alasan perubahan', type: 'textarea', required: true }],
            function (d) { d.warranty_id = cur.warranty_id; return H.api('warranty.update', d).then(function () { H.toast('Garansi diubah.', 'ok'); render(); load(); }); }); };
          var vd = m.el.querySelector('[data-void]');
          if (vd) vd.onclick = function () { H.formDialog('VOID garansi', [{ name: 'reason', label: 'Alasan', type: 'textarea', required: true }], function (d) { return H.api('warranty.void', { warranty_id: cur.warranty_id, reason: d.reason }).then(function () { H.toast('Garansi di-VOID.', 'ok'); render(); load(); }); }, 'VOID'); };
        }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); });
      }
      render();
    }
    load();
  };

  // ================= UNIT DETAIL (timeline) =================
  H.pages.unitDetail = function (el, unitId) {
    el.innerHTML = '<div class="page-head keep"><p class="muted"><a href="#/units">← Daftar unit</a></p><h1>' + E(unitId) + '</h1></div><div id="ud" class="card">' + H.skeleton(6) + '</div>';
    var tab = 'timeline';
    function render(d) {
      var u = d.unit, host = document.getElementById('ud'); if (!host) return;
      var tabs = [['timeline', 'Timeline'], ['info', 'Ringkasan'], ['docs', 'Dokumen']];
      host.innerHTML = '<div class="toolbar"><div class="grow">' + H.statusBadge(u.unit_status) + ' ' + H.statusBadge('Assembly: ' + u.assembly_status) + ' ' + H.statusBadge('QC: ' + u.qc_status) + ' ' + H.statusBadge('Kirim: ' + u.delivery_status) + '</div></div>' +
        '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === tab) + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="udBody"></div>';
      host.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-tab'); render(d); }; });
      var body = document.getElementById('udBody');
      if (tab === 'timeline') body.innerHTML = H.timeline(d.activity);
      else if (tab === 'docs') H.docsPanel(body, 'UNIT', u.unit_id, [{ value: 'PHOTO', label: 'Foto produk' }, { value: 'SERIAL', label: 'Foto Serial Number' }, { value: 'OTHER', label: 'Dokumen teknis' }]);
      else {
        var kv = [['Produk', d.item.product_name_snapshot + ' (' + d.item.model + ')'], ['Serial Number', u.serial_number || 'Belum diisi'], ['Order', d.order.order_id], ['Customer', d.customer ? d.customer.customer_name : '-'], ['Tipe assembly', d.item.assembly_type],
          ['Garansi', u.warranty_end ? H.fmtDate(u.warranty_start) + ' s/d ' + H.fmtDate(u.warranty_end) : 'Belum dicatat'], ['Jumlah QC', d.qc.length], ['Pengiriman', d.deliveries.length], ['Case after-sales', d.cases.length]];
        body.innerHTML = '<dl class="kv">' + kv.map(function (x) { return '<dt>' + E(x[0]) + '</dt><dd>' + E(x[1]) + '</dd>'; }).join('') + '</dl>';
      }
    }
    H.api('unit.getDetail', { unit_id: unitId }).then(render).catch(function (e) { var h = document.getElementById('ud'); if (h) h.innerHTML = H.errorState(e.message); });
  };
})(window.HDE);
