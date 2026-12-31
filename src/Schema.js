/**
 * Single source of truth for the Google Sheets "database".
 * Pure data: no Apps Script globals, so Node tests can load it.
 * Columns are only ever appended by the initializer, never reordered or removed.
 */
var SCHEMA = (function () {
  function t(name, pk, cols, fks) {
    return { name: name, pk: pk, columns: cols.split(/\s+/), fks: fks || [] };
  }
  return [
    // ---- master ----
    t('M_Product_Category', 'category_id', 'category_id category_code category_name description is_active'),
    t('M_Product', 'product_id',
      'product_id category_id product_code product_name brand model requires_assembly assembly_type_default warranty_months qc_template_id default_specification_json is_active created_at updated_at min_stock_sale min_stock_replacement',
      [['category_id', 'M_Product_Category'], ['qc_template_id', 'M_QC_TEMPLATE']]),
    t('M_Customer', 'customer_id', 'customer_id customer_name customer_type address city contact_person phone email is_active'),
    t('M_Vendor', 'vendor_id', 'vendor_id vendor_name vendor_type contact_person phone email address is_active'),
    t('M_PIC', 'pic_id', 'pic_id pic_name department position phone email is_active'),
    t('M_QC_TEMPLATE', 'qc_template_id', 'qc_template_id category_id template_name version effective_date is_active',
      [['category_id', 'M_Product_Category']]),
    t('M_QC_TEMPLATE_ITEM', 'template_item_id', 'template_item_id qc_template_id item_code item_name inspection_method is_mandatory sort_order is_active',
      [['qc_template_id', 'M_QC_TEMPLATE']]),
    t('M_Role', 'role_id', 'role_id role_name description is_active'),
    // password_hash/password_salt/must_change_password/last_login_at added to the spec: required by app-level auth.
    t('M_User', 'user_id', 'user_id full_name email role_id is_active password_hash password_salt must_change_password last_login_at created_at updated_at',
      [['role_id', 'M_Role']]),
    t('M_Configuration', 'config_key', 'config_key config_value config_group description updated_at'),
    // Columns appended after the original spec (project_name..., vendor_*, qc_method, estimated_arrival, sender_name) mirror the team's PO tracking spreadsheet.
    // ---- transaction ----
    t('T_Order', 'order_id',
      'order_id order_date customer_id sales_name admin_sales_name po_number sph_number order_source target_delivery order_status priority notes created_by created_at updated_at project_name segment contract_date pi_number pi_date',
      [['customer_id', 'M_Customer']]),
    t('T_Order_Item', 'item_id',
      'item_id order_id product_id category_id product_name_snapshot model quantity specification_json assembly_type target_assembly item_status notes created_at updated_at vendor_id vendor_pic vendor_payment_status vendor_stage vendor_po_number qty_customer',
      [['order_id', 'T_Order'], ['product_id', 'M_Product'], ['category_id', 'M_Product_Category'], ['vendor_id', 'M_Vendor']]),
    t('T_Unit', 'unit_id',
      'unit_id item_id order_id serial_number product_id unit_sequence unit_status assembly_status qc_status delivery_status warranty_start warranty_end created_at updated_at location',
      [['item_id', 'T_Order_Item'], ['order_id', 'T_Order'], ['product_id', 'M_Product']]),
    // Office stock, one row per physical unit (serial number). Counts are derived from rows; T_Stock_Move is the append-only history.
    t('T_Stock_Unit', 'stock_id',
      'stock_id product_id serial_number pool stock_status received_date received_note out_date out_reason out_note out_order_id out_case_id created_at updated_at',
      [['product_id', 'M_Product'], ['out_order_id', 'T_Order'], ['out_case_id', 'T_AfterSales']]),
    t('T_Stock_Move', 'move_id', 'move_id stock_id product_id serial_number move_type from_pool to_pool move_date reason order_id case_id actor created_at',
      [['stock_id', 'T_Stock_Unit'], ['product_id', 'M_Product']]),
    // ---- operational ----
    t('T_Assembly', 'assembly_id',
      'assembly_id unit_id assembly_type vendor_id pic_id start_date target_date completion_date status progress_percent blocker notes created_at updated_at',
      [['unit_id', 'T_Unit'], ['vendor_id', 'M_Vendor'], ['pic_id', 'M_PIC']]),
    t('T_Assembly_Log', 'log_id',
      'log_id assembly_id activity_date activity_type previous_progress current_progress status description blocker pic_id document_id',
      [['assembly_id', 'T_Assembly'], ['pic_id', 'M_PIC'], ['document_id', 'T_Document']]),
    // conditional_approved_by/conditional_approval_note added: CONDITIONAL result needs documented technical approval.
    t('T_QC', 'qc_id',
      'qc_id unit_id qc_template_id template_version inspection_date inspector_pic_id qc_result defect_summary rework_required reinspection_of notes conditional_approved_by conditional_approval_note created_at qc_method',
      [['unit_id', 'T_Unit'], ['qc_template_id', 'M_QC_TEMPLATE'], ['inspector_pic_id', 'M_PIC'], ['reinspection_of', 'T_QC']]),
    t('T_QC_Detail', 'qc_detail_id', 'qc_detail_id qc_id template_item_id item_name_snapshot result measurement_value notes evidence_file_id',
      [['qc_id', 'T_QC'], ['template_item_id', 'M_QC_TEMPLATE_ITEM']]),
    t('T_Delivery', 'delivery_id',
      'delivery_id order_id delivery_number scheduled_date actual_ship_date courier tracking_number delivery_address delivery_status received_date receiver_name bast_number notes created_at updated_at estimated_arrival sender_name route',
      [['order_id', 'T_Order']]),
    t('T_Delivery_Item', 'delivery_item_id', 'delivery_item_id delivery_id unit_id quantity received_status notes',
      [['delivery_id', 'T_Delivery'], ['unit_id', 'T_Unit']]),
    // replacement_unit_id added: links old unit (unit_id) to its replacement.
    t('T_AfterSales', 'case_id',
      'case_id unit_id case_number case_type reported_date customer_complaint diagnosis assigned_pic_id handling_party vendor_id priority sla_due_date resolution case_status closed_date replacement_unit_id created_at updated_at',
      [['unit_id', 'T_Unit'], ['assigned_pic_id', 'M_PIC'], ['vendor_id', 'M_Vendor'], ['replacement_unit_id', 'T_Unit']]),
    t('T_AfterSales_Log', 'log_id', 'log_id case_id activity_date activity_type description pic_id status_before status_after document_id',
      [['case_id', 'T_AfterSales'], ['pic_id', 'M_PIC'], ['document_id', 'T_Document']]),
    t('T_Warranty', 'warranty_id',
      'warranty_id unit_id warranty_start warranty_end warranty_duration warranty_type warranty_status warranty_terms source_document_id created_at updated_at',
      [['unit_id', 'T_Unit'], ['source_document_id', 'T_Document']]),
    t('T_Document', 'document_id', 'document_id reference_type reference_id document_type file_name drive_file_id mime_type uploaded_at uploaded_by'),
    t('T_Activity_Log', 'activity_id', 'activity_id reference_type reference_id activity_action field_name old_value new_value activity_description actor timestamp'),
    // sequential counters (unit numbers, delivery numbers); updated under script lock.
    t('S_Counter', 'counter_key', 'counter_key counter_value updated_at')
  ];
})();

var SEED_ROLES = [
  { role_id: 'SUPER_ADMIN', role_name: 'Super Admin', description: 'Pengaturan akun, role, konfigurasi, master data, dan audit log', is_active: true },
  { role_id: 'ADMIN_HDE', role_name: 'Admin HDe', description: 'Pengguna operasional utama', is_active: true },
  { role_id: 'LEAD_PBS', role_name: 'Lead PBS', description: 'Supervisor: dashboard, laporan, audit trail', is_active: true }
];

var SEED_CATEGORIES = [
  { category_id: 'CAT-IFP', category_code: 'IFP', category_name: 'Interactive Flat Panel', description: '', is_active: true },
  { category_id: 'CAT-VIDEOTRON', category_code: 'VIDEOTRON', category_name: 'Videotron', description: '', is_active: true },
  { category_id: 'CAT-MRS', category_code: 'MRS', category_name: 'Meeting Recording System', description: '', is_active: true },
  { category_id: 'CAT-SMARTCLASS', category_code: 'SMART_CLASSROOM', category_name: 'Smart Classroom', description: '', is_active: true },
  { category_id: 'CAT-GENSET', category_code: 'GENSET', category_name: 'Genset / Mabo Power', description: '', is_active: true }
];

var SEED_CONFIG = [
  { config_key: 'app.name', config_value: 'HDe Central', config_group: 'app', description: 'Nama aplikasi' },
  { config_key: 'app.company', config_value: 'CV Mabel Solusi Mandiri', config_group: 'app', description: 'Nama perusahaan' },
  { config_key: 'app.timezone', config_value: 'Asia/Jakarta', config_group: 'app', description: 'Timezone' },
  { config_key: 'app.currency', config_value: 'IDR', config_group: 'app', description: 'Mata uang' },
  { config_key: 'auth.session_ttl_seconds', config_value: '7200', config_group: 'auth', description: 'Masa berlaku sesi login (maks 21600)' },
  { config_key: 'auth.max_failed_logins', config_value: '5', config_group: 'auth', description: 'Percobaan login gagal sebelum dikunci sementara' },
  { config_key: 'auth.lockout_seconds', config_value: '900', config_group: 'auth', description: 'Lama penguncian login' },
  { config_key: 'warranty.expiring_soon_days', config_value: '30', config_group: 'warranty', description: 'Default sementara: garansi dianggap mendekati berakhir jika sisa hari <= nilai ini. Ubah sesuai kebijakan.' },
  { config_key: 'file.max_size_mb', config_value: '10', config_group: 'file', description: 'Ukuran maksimum unggahan (MB)' },
  { config_key: 'file.allowed_mime', config_value: 'application/pdf,image/jpeg,image/png,image/webp', config_group: 'file', description: 'Tipe file yang diizinkan' }
  // Business values still undecided (warranty rules, SLA, expiring-soon window) are deliberately absent: set them in master data later.
];

var DRIVE_TREE = {
  '00_SYSTEM': ['CONFIG', 'BACKUP', 'EXPORT'],
  '01_ORDERS': ['PO', 'SPH', 'ORDER_DOCUMENTS'],
  '02_UNITS': ['PRODUCT_PHOTOS', 'SERIAL_NUMBER', 'TECHNICAL_DOCUMENTS'],
  '03_ASSEMBLY': ['INTERNAL', 'VENDOR', 'PROGRESS_EVIDENCE'],
  '04_QUALITY_CONTROL': ['QC_REPORT', 'QC_EVIDENCE', 'QC_TEMPLATES'],
  '05_DELIVERY': ['DELIVERY_ORDER', 'SURAT_JALAN', 'BAST', 'DELIVERY_EVIDENCE'],
  '06_AFTER_SALES': ['COMPLAINT', 'SERVICE', 'RETURN', 'REPLACEMENT'],
  '07_WARRANTY': ['WARRANTY_CLAIM', 'WARRANTY_DOCUMENTS'],
  '08_REPORTS': ['DAILY', 'MONTHLY', 'EXPORT']
};
var DRIVE_ROOT_NAME = 'HDE_CENTRAL';
