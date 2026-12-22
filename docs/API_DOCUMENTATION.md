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
