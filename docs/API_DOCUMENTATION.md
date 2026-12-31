# API

Satu pintu: `apiDispatch(json)` (GAS `google.script.run`) atau `POST /exec` dengan body `text/plain` berisi JSON (PWA).

Request: `{ "action": "modul.aksi", "payload": {}, "token": "<token sesi>" }`
Response sukses: `{ "success": true, "data": {}, "message": "Operation successful" }`
Response gagal: `{ "success": false, "error": { "code": "...", "message": "..." } }`

Kode error: `VALIDATION_ERROR`, `DUPLICATE`, `NOT_FOUND`, `INVALID_STATE`, `UNAUTHENTICATED`, `FORBIDDEN`, `INVALID_CREDENTIALS`, `LOCKED`, `BUSY`, `NOT_INITIALIZED`, `INTERNAL_ERROR`.

## Aksi tersedia

| Aksi | Hak akses | Keterangan |
|------|-----------|------------|
| `auth.login` | terbuka | `{email, password}` -> `{token, user}` |
| `auth.logout`, `auth.changePassword` | login | |
| `system.getCurrentUser`, `system.getStatus` | semua role | |
| `system.initialize`, `system.getConfiguration` | SUPER_ADMIN | |
| `master.list/get` | semua role | `{entity: category|product|customer|vendor|pic, q, page, pageSize, activeOnly}` |
| `master.create/update` | ADMIN_HDE, SUPER_ADMIN | `{entity, id, data}` |
| `order.list`, `order.getDetail` | semua role | filter: `q, status, customer_id, priority, from, to, sort, dir, page` |
| `order.create/update/addItem/updateItem/updateStatus` | ADMIN_HDE, SUPER_ADMIN | pembatalan memakai `updateStatus` dengan `status: CANCELLED` dan `reason` |
| `unit.list`, `unit.getHistory` | semua role | |
| `unit.generate`, `unit.updateSerial` | ADMIN_HDE, SUPER_ADMIN | |

Nilai default yang belum ditetapkan bisnis (daftar prioritas, batas 1000 unit per item, format SN 3-64 karakter) ada di `src/Rules.js`.

## Phase 3

| Aksi | Hak akses | Keterangan |
|------|-----------|------------|
| `assembly.list`, `assembly.getHistory` | semua role | filter `q, status, assembly_type, vendor_id, order_id, overdue` |
| `assembly.assign/updateProgress/complete/cancel` | ADMIN_HDE, SUPER_ADMIN | `assign` memakai `{unit_ids, pic_id, vendor_id?, target_date, start_date?}` |
| `qc.listTemplates/getTemplate/getQueue/list/getDetail/getHistory` | semua role | |
| `qc.createTemplate/setTemplateActive/createInspection/submitResult` | ADMIN_HDE, SUPER_ADMIN | `submitResult` menerima `result: "CONDITIONAL"` bersama `approved_by` dan `approval_note` |
| `delivery.list/getDetail/getEligibleUnits` | semua role | |
| `delivery.create/addUnits/removeUnits/updateStatus/confirmReceived` | ADMIN_HDE, SUPER_ADMIN | DELIVERED dan PARTIAL_DELIVERED hanya lewat `confirmReceived` |
| `user.list/create/setActive/changeRole/resetPassword` | SUPER_ADMIN | `create` dan `resetPassword` mengembalikan `temporaryPassword` satu kali |

Kode error tambahan: `PASSWORD_CHANGE_REQUIRED`, `QC_TEMPLATE_MISSING`.

## Phase 4
- `unit.getDetail {unit_id}`: unit, item, order, customer, assembly, qc, deliveries, cases, warranties, activity.
- `case.create|update|updateStatus|addLog|linkReplacement|list|getDetail`. `case.create` menolak WARRANTY_CLAIM.
- `warranty.create|update|void|verify|claim|list|getHistory`. `update` dan `void` wajib `reason`.
- `document.upload|list|getFile`: tipe file dicek dari signature, batas ukuran dari konfigurasi, file privat, unduhan diaudit.

## Phase 5
- `dashboard.summary`: `{as_of, kpi, alerts[], orders_by_status, units_by_assembly, units_by_qc, units_by_delivery, cases_by_status}`. Dapat dibaca ADMIN_HDE dan LEAD_PBS.
- Laporan memakai endpoint `*.list` yang ada (hak akses sama). Ekspor dilakukan di klien.

## Phase 7
- `unit.assignSerials {item_id, serials[]}`: mengisi SN ke unit item yang belum ber-SN, urut `unit_sequence`. Semua-atau-tidak-sama-sekali; SN ganda (dalam daftar atau sudah dipakai) ditolak `DUPLICATE`.
- `assembly.readyForQc {item_id, pic_id, date?}`: menugaskan dan menyelesaikan assembly semua unit item, lalu `vendor_stage = READY_FOR_QC`.
- `qc.bulkPass {unit_ids[<=25], inspector_pic_id, inspection_date?, qc_method?}`: membuat inspeksi dan menandai semua item checklist PASS. Hasil `{passed[], failed[{unit_id,message}]}`; satu unit gagal tidak menghentikan yang lain. Butuh template QC aktif.
- `order.listTracking {q, segment, vendor_stage, vendor_payment_status, order_status, siap_kirim, terlambat, page, pageSize}`: satu baris per item order dengan vendor, QC, SN, pengiriman, garansi, dan penanda `late_ready_qc`, `late_ship`, `can_ship`.
- Field baru: order `project_name, segment (B2B|B2G), contract_date`; item `vendor_id, vendor_pic, vendor_payment_status (UNPAID|DP_PAID|SETTLING|PAID), vendor_stage (WAITING_CONFIRMATION|ON_GOING|READY_FOR_QC|COMPLETED)`; QC `qc_method (ONSITE|ONLINE)`; delivery `estimated_arrival, sender_name`.

## Stok (0.8.0)
- `stock.receive {product_id, pool (SALE|REPLACEMENT), serials[<=300], date?, note?}`: unit masuk. Semua-atau-tidak-sama-sekali. SN yang sudah ada di stok ditolak `DUPLICATE`; SN yang pernah keluar dan dimasukkan lagi memakai baris lamanya.
- `stock.issue {stock_ids[<=100], out_reason (SOLD|REPLACEMENT|ADJUSTMENT|OTHER), note?, date?, order_id?, case_id?}`: unit keluar. Unit yang tidak lagi `IN_STOCK` ditolak `INVALID_STATE` dan tidak ada yang berubah.
- `stock.transfer {stock_ids[<=100], to_pool, date?, note?}`: pindah kelompok, total tidak berubah.
- `stock.setMin {product_id, min_stock_sale, min_stock_replacement}`: stok minimum per kelompok (bilangan bulat >= 0).
- `stock.listSummary {q, low, page, pageSize}`: per produk `sale, replacement, total, out, min_*, low_sale, low_replacement` plus `totals`.
- `stock.listUnits {q, product_id, pool, stock_status, page, pageSize}` dan `stock.listMoves {q, product_id, stock_id, move_type, page, pageSize}`.

## PO (0.9.0)
- `po.create {customer_id, po_number, order_date?, segment?, pi_number?, pi_date?, project_name?, target_delivery?, sales_name?, notes?, items[{product_id, quantity (order ke vendor), qty_customer (<= quantity, default = quantity), vendor_id?, vendor_po_number?, specification?}]}`: menyimpan, memvalidasi, dan mengonfirmasi PO dalam satu transaksi, lalu membuat unit sebanyak `quantity`. Baris yang punya vendor mulai di tahap `WAITING_CONFIRMATION`. Hasil `{order_id}`.
- `po.addItem {order_id, ...item}`: menambah barang pada PO yang sudah berjalan; unitnya dibuat langsung.
- `po.list {q, segment, status, open, page, pageSize}`: satu baris per PO dengan hitungan unit (`units_total, qc_pass, in_delivery, delivered, at_mabel, stocked`) dan `late_ship`.
- `po.get {order_id}`: PO, pemesan, barang dengan hitungan (`sn_filled, assembled, qc_pass, ready_to_ship, in_delivery, delivered, at_mabel, stocked, surplus`), pengiriman (dengan `route`, `serials`), dan riwayat.
- `po.listAtMabel {order_id?, q, page, pageSize}`: unit yang menunggu di Mabel. `po.toStock {unit_ids[<=100], pool, date?, note?}`: unit di Mabel yang sudah lolos QC masuk Stok.
- Kunci optimistis: kirim `expected_updated_at` (nilai `updated_at` yang sedang ditampilkan) pada `order.update`, `order.updateItem`, `order.updateStatus`. Tidak cocok: `CONFLICT`. Batas: `updated_at` beresolusi 1 detik.
