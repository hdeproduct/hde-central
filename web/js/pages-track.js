(function (H) {
  var E = H.esc;
  var D = H.fmtDate;
  var COLS = [ // key, label, csv formatter
    ['order_date', 'Tanggal PO', D], ['po_number', 'No. PO'], ['project_name', 'Project'], ['segment', 'Segmen'], ['customer_name', 'Customer'], ['sales_name', 'PIC Sales'],
    ['order_status', 'Status project', H.label], ['priority', 'Urgensi', H.label], ['target_delivery', 'Deadline kirim', D],
    ['product_name', 'Barang'], ['model', 'Model'], ['quantity', 'Qty'],
    ['vendor_name', 'Vendor'], ['vendor_pic', 'PIC vendor'], ['vendor_payment_status', 'Status PO', H.label], ['vendor_stage', 'Tahap PO', H.label], ['notes', 'Follow up'], ['target_ready_qc', 'Deadline ready QC', D],
    ['qc_date', 'Tanggal QC', D], ['qc_method', 'Metode QC', H.label], ['qc_inspector', 'PIC QC'], ['qc_pass', 'Unit lulus QC'], ['sn_filled', 'SN terisi'], ['sn_first', 'SN awal'], ['sn_last', 'SN akhir'],
    ['delivery_status', 'Status kirim', H.label], ['ship_date', 'Tanggal kirim', D], ['estimated_arrival', 'Estimasi tiba', D], ['received_date', 'Tanggal diterima', D], ['shipped', 'Qty dikirim'], ['received', 'Qty diterima'],
    ['courier', 'Ekspedisi'], ['sender_name', 'PIC pengirim'], ['tracking_number', 'No. resi'], ['receiver_name', 'PIC penerima'], ['warranty_end', 'Garansi s/d', D], ['updated_at', 'Last update', H.fmtDateTime]
  ];
  function cell(r, c) {
    var v = r[c[0]];
    if (v === '' || v == null) return '<span class="muted">-</span>';
    if (['order_status', 'priority', 'vendor_payment_status', 'vendor_stage', 'delivery_status'].indexOf(c[0]) >= 0) return H.statusBadge(v);
    if (c[0] === 'po_number') return '<a class="nowrap" href="#/orders/' + E(r.order_id) + '">' + E(v) + '</a>';
    if (c[0] === 'qc_pass') return '<span class="num">' + E(v) + ' / ' + E(r.units_total) + '</span>';
    if (c[0] === 'sn_filled') return '<span class="num">' + E(v) + ' / ' + E(r.units_total) + '</span>';
    if (c[0] === 'shipped' || c[0] === 'received') return '<span class="num">' + E(v) + '</span>';
    if (c[0] === 'notes' && String(v).length > 70) return '<span title="' + E(v) + '">' + E(String(v).slice(0, 70)) + '…</span>';
    return E(c[2] ? c[2](v) : v);
  }

  H.pages.tracking = function (el) {
    var st = { q: '', page: 1, segment: '', stage: '', pay: '', flag: '' };
    el.innerHTML = '<div class="page-head"><h1>Tracking PO</h1><p class="muted">Satu baris per barang di PO: vendor, QC, Serial Number, dan pengiriman. Data diisi dari menu masing-masing.</p></div>' +
      '<div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari PO, project, customer, barang, vendor, SN, resi…" aria-label="Cari">' +
      '<select id="fs" aria-label="Segmen"><option value="">Semua segmen</option><option>B2B</option><option>B2G</option></select>' +
      '<select id="fg" aria-label="Tahap PO"><option value="">Semua tahap PO</option>' + ['WAITING_CONFIRMATION', 'ON_GOING', 'READY_FOR_QC', 'COMPLETED'].map(function (s) { return '<option value="' + s + '">' + E(H.label(s)) + '</option>'; }).join('') + '</select>' +
      '<select id="fp" aria-label="Status PO"><option value="">Semua status PO</option>' + ['UNPAID', 'DP_PAID', 'SETTLING', 'PAID'].map(function (s) { return '<option value="' + s + '">' + E(H.label(s)) + '</option>'; }).join('') + '</select>' +
      '<select id="ff" aria-label="Filter khusus"><option value="">Semua baris</option><option value="siap">Siap dikirim</option><option value="telat">Terlambat</option></select>' +
      '<button class="btn" id="exp">Ekspor CSV</button></div><div id="list">' + H.skeleton(5) + '</div></div>';
    function params(extra) { return Object.assign({ q: st.q, segment: st.segment, vendor_stage: st.stage, vendor_payment_status: st.pay, siap_kirim: st.flag === 'siap', terlambat: st.flag === 'telat' }, extra); }
    function load() {
      H.api('order.listTracking', params({ page: st.page, pageSize: 25 })).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        var cols = COLS.map(function (c) { return { key: c[0], label: c[1], render: function (r) { return cell(r, c); } }; });
        cols.unshift({ key: '_f', label: 'Peringatan', render: function (r) { return (r.late_ready_qc ? H.badge('Telat ready QC', 'bad') + ' ' : '') + (r.late_ship ? H.badge('Telat kirim', 'bad') + ' ' : '') + (r.can_ship ? H.badge(r.ready_to_ship + ' siap kirim', 'info') : ''); } });
        h.innerHTML = H.table(cols, res.rows, H.empty('Belum ada data tracking', 'Baris muncul otomatis setelah order dibuat di menu Order. Isi vendor, SN, QC, dan pengiriman dari menu masing-masing.')) + H.pager(res);
        h.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    [['fs', 'segment'], ['fg', 'stage'], ['fp', 'pay'], ['ff', 'flag']].forEach(function (p) { document.getElementById(p[0]).onchange = function (e) { st[p[1]] = e.target.value; st.page = 1; load(); }; });
    document.getElementById('exp').onclick = function () {
      var b = this; b.disabled = true;
      var all = [];
      (function go(page) {
        return H.api('order.listTracking', params({ page: page, pageSize: 100 })).then(function (r) { all = all.concat(r.rows); return r.page < r.pages && page < 50 ? go(page + 1) : null; });
      })(1).then(function () {
        var blob = new Blob([H.pages.__csv({ cols: COLS }, all)], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'hde-tracking-po-' + H.today() + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        H.toast(all.length + ' baris diekspor.', 'ok');
      }).catch(function (e) { H.toast(e.message, 'bad'); }).then(function () { b.disabled = false; });
    };
    load();
  };

  // Where each column of the old PO / QC spreadsheet is entered now.
  var GUIDE = [
    ['PO & project', [
      ['TANGGAL PO', 'Order → Order baru', 'Tanggal order'], ['NOMOR PO', 'Order → Order baru', 'No. PO (revisi / pecahan seperti -rev1 atau -1 ditulis apa adanya)'],
      ['PROJECT NAME', 'Order → Order baru', 'Nama project'], ['SEGMEN (B2B / B2G)', 'Order → Order baru', 'Segmen'], ['TANGGAL KONTRAK PROJECT', 'Order → Order baru', 'Tanggal kontrak project'],
      ['CUSTOMER', 'Master Data → Customer', 'Dipilih saat Order baru'], ['PIC SALES', 'Order → Order baru', 'Sales'], ['TINGKAT URGENSI', 'Order → Order baru', 'Prioritas'],
      ['DEADLINE KIRIM', 'Order → Order baru', 'Target delivery'], ['STATUS PROJECT', 'Order → detail order', 'Tombol status di atas tab (Validasi, Konfirmasi, Mulai proses, Selesai, Tahan)'],
      ['NAMA BARANG / JENIS PRODUCT / QTY', 'Order → Order baru → Item order', 'Produk (dari Master Data → Produk) dan Qty. Satu barang per baris item']]],
    ['Vendor & progres PO', [
      ['VENDOR / PIC VENDOR', 'Order → Order baru (item) atau Order → detail → tab Item → Ubah', 'Vendor (dari Master Data → Vendor), PIC vendor'],
      ['STATUS PO (Lunas / DP / Pelunasan)', 'Order → tab Item → Ubah', 'Status PO ke vendor: Belum dibayar, DP dibayar, Pelunasan, Lunas. "Sudah pick up" dicatat di Delivery'],
      ['TAHAP PO (Waiting Confirmation / On Going / Ready for QC / Completed)', 'Order → tab Item → Ubah', 'Tahap PO. Menjadi "Siap QC" otomatis saat memakai tombol Siap QC'],
      ['HASIL FOLLOW UP', 'Order → tab Item → Ubah', 'Hasil follow up / catatan'], ['DEADLINE READY QC', 'Order → tab Item → Ubah', 'Deadline ready QC']]],
    ['Serial Number & QC', [
      ['SN (rentang atau daftar)', 'Order → tab Item → Isi SN massal', 'Awalan + nomor awal + nomor akhir, atau tempel daftar SN. Perorangan: menu Unit & SN'],
      ['Barang sudah siap untuk QC', 'Order → tab Item → Siap QC', 'Menandai assembly semua unit selesai sekaligus'],
      ['TANGGAL QC, PIC QC, METODE QC', 'Quality Control → Antrian QC → pilih unit → QC lulus terpilih', 'Inspektur, tanggal, metode Onsite / Online'],
      ['STATUS QC, TEMUAN, KETERANGAN', 'Quality Control → Antrian QC → Mulai QC (satu per satu) ', 'Hasil checklist, ringkasan defect, catatan. Template checklist dibuat di tab Template QC']]],
    ['Pengiriman & garansi', [
      ['STATUS PENGIRIMAN', 'Delivery → Pengiriman baru → detail pengiriman', 'Status (Persiapan, Siap, Dikirim, Diterima)'], ['EKSPEDISI, NO. RESI', 'Delivery', 'Kurir / ekspedisi, No. resi'],
      ['PIC PENGIRIM', 'Delivery → Pengiriman baru', 'PIC pengirim'], ['TANGGAL KIRIM, ESTIMASI TIBA', 'Delivery', 'Tanggal kirim aktual, Estimasi tiba'],
      ['TANGGAL DITERIMA, PIC PENERIMA', 'Delivery → detail → Konfirmasi diterima', 'Tanggal diterima, Nama penerima, No. BAST'], ['QTY DIKIRIM / DITERIMA', 'Delivery', 'Dihitung dari unit yang dipilih dan dikonfirmasi'],
      ['GARANSI', 'Garansi', 'Dibuat per unit setelah unit diterima'], ['LAST UPDATE', 'Otomatis', 'Waktu perubahan terakhir tercatat sistem']]]
  ];
  H.pages.guide = function (el) {
    el.innerHTML = '<div class="page-head"><h1>Panduan Pengisian</h1><p class="muted">Kolom di spreadsheet PO &amp; QC lama dan menu tempat mengisinya di HDe Central. Hasil gabungannya tampil di menu Tracking PO.</p></div>' +
      GUIDE.map(function (g) {
        return '<div class="card"><h2>' + E(g[0]) + '</h2>' + H.table([{ key: 'a', label: 'Kolom spreadsheet' }, { key: 'b', label: 'Menu / langkah' }, { key: 'c', label: 'Isian' }], g[1].map(function (r) { return { a: r[0], b: r[1], c: r[2] }; })) + '</div>';
      }).join('') +
      '<div class="card"><h2>Urutan kerja</h2><ol><li>Master Data: tambah Customer, Produk, Vendor, dan PIC (sekali di awal).</li><li>Order baru: isi PO, project, dan item (vendor dan deadline bisa menyusul).</li><li>Validasi lalu Konfirmasi order. Unit dibuat otomatis sebanyak Qty.</li><li>Order → tab Item: Isi SN massal, lalu Siap QC.</li><li>Quality Control: QC lulus terpilih, atau Mulai QC bila ada temuan.</li><li>Delivery: buat pengiriman, kirim, konfirmasi diterima. Garansi menyusul.</li></ol></div>';
  };
})(window.HDE);
