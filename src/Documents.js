/**
 * Files live in private Drive folders (never shared); T_Document stores the Drive file id.
 * Content is checked for size, allowed type and real file signature before it is stored.
 */
var Documents = (function () {
  var REF_TABLE = { ORDER: 'T_Order', UNIT: 'T_Unit', ASSEMBLY: 'T_Assembly', QC: 'T_QC', DELIVERY: 'T_Delivery', CASE: 'T_AfterSales', WARRANTY: 'T_Warranty' };
  var ROOT = 'drive.folder.HDE_CENTRAL/';
  var DOC_TYPES = {
    ORDER: { PO: '01_ORDERS/PO', SPH: '01_ORDERS/SPH', PI: '01_ORDERS/ORDER_DOCUMENTS', VENDOR_PO: '01_ORDERS/PO', OTHER: '01_ORDERS/ORDER_DOCUMENTS' },
    UNIT: { PHOTO: '02_UNITS/PRODUCT_PHOTOS', SERIAL: '02_UNITS/SERIAL_NUMBER', OTHER: '02_UNITS/TECHNICAL_DOCUMENTS' },
    ASSEMBLY: { EVIDENCE: '03_ASSEMBLY/PROGRESS_EVIDENCE', OTHER: '03_ASSEMBLY/PROGRESS_EVIDENCE' },
    QC: { REPORT: '04_QUALITY_CONTROL/QC_REPORT', EVIDENCE: '04_QUALITY_CONTROL/QC_EVIDENCE', OTHER: '04_QUALITY_CONTROL/QC_EVIDENCE' },
    DELIVERY: { DELIVERY_ORDER: '05_DELIVERY/DELIVERY_ORDER', SURAT_JALAN: '05_DELIVERY/SURAT_JALAN', BAST: '05_DELIVERY/BAST', EVIDENCE: '05_DELIVERY/DELIVERY_EVIDENCE', OTHER: '05_DELIVERY/DELIVERY_EVIDENCE' },
    WARRANTY: { CONTRACT: '07_WARRANTY/WARRANTY_DOCUMENTS', CARD: '07_WARRANTY/WARRANTY_DOCUMENTS', OTHER: '07_WARRANTY/WARRANTY_DOCUMENTS' }
  };
  var CASE_FOLDER = { COMPLAINT: '06_AFTER_SALES/COMPLAINT', SERVICE: '06_AFTER_SALES/SERVICE', RETURN: '06_AFTER_SALES/RETURN', REPLACEMENT: '06_AFTER_SALES/REPLACEMENT', WARRANTY_CLAIM: '07_WARRANTY/WARRANTY_CLAIM' };

  function cfg(tx, key, dflt) { var c = tx.find('M_Configuration', key); return c && c.config_value !== '' ? c.config_value : dflt; }

  function folderPath(tx, refType, refId, docType) {
    if (refType === 'CASE') return CASE_FOLDER[tx.find('T_AfterSales', refId).case_type];
    var m = DOC_TYPES[refType];
    return m[docType] || m.OTHER;
  }

  function upload(ctx, p) {
    requireFields(p, ['reference_type', 'reference_id', 'file_name', 'data_base64']);
    oneOf(p.reference_type, Object.keys(REF_TABLE), 'Tipe referensi');
    var docType = clip(p.document_type || 'OTHER', 40).toUpperCase();
    return Db.tx(function (tx) {
      if (!tx.find(REF_TABLE[p.reference_type], p.reference_id)) throw new AppError('VALIDATION_ERROR', 'Data referensi tidak ditemukan.');
      var maxBytes = Number(cfg(tx, 'file.max_size_mb', 10)) * 1024 * 1024;
      var allowed = String(cfg(tx, 'file.allowed_mime', 'application/pdf,image/jpeg,image/png,image/webp')).split(',').map(function (x) { return x.trim(); });
      var raw;
      try { raw = Utilities.base64Decode(String(p.data_base64)); } catch (e) { throw new AppError('VALIDATION_ERROR', 'Data file tidak valid.'); }
      if (!raw.length) throw new AppError('VALIDATION_ERROR', 'File kosong.');
      if (raw.length > maxBytes) throw new AppError('VALIDATION_ERROR', 'Ukuran file melebihi batas ' + (maxBytes / 1048576) + ' MB.');
      var real = sniffMime(raw.map(function (b) { return b & 0xff; }));
      if (!real || allowed.indexOf(real) < 0) throw new AppError('VALIDATION_ERROR', 'Tipe file tidak diizinkan. Gunakan PDF, JPG, PNG, atau WEBP.');
      var path = folderPath(tx, p.reference_type, p.reference_id, docType);
      var folderId = cfg(tx, ROOT + path, '');
      if (!folderId) throw new AppError('NOT_INITIALIZED', 'Folder Drive belum diinisialisasi.', 500);
      var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
      var name = p.reference_id + '_' + docType + '_' + stamp + '_' + sanitizeFileName(p.file_name);
      var file = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(raw, real, name));
      var doc = tx.insert('T_Document', { document_id: newId('DOC'), reference_type: p.reference_type, reference_id: p.reference_id, document_type: docType, file_name: name, drive_file_id: file.getId(), mime_type: real, uploaded_at: nowIso(), uploaded_by: ctx.email });
      tx.insert('T_Activity_Log', auditEntry(REF_TABLE[p.reference_type], p.reference_id, 'DOCUMENT_UPLOADED', 'document_id', '', doc.document_id, name, ctx.email));
      return doc;
    });
  }

  function list(ctx, p) {
    requireFields(p, ['reference_type', 'reference_id']);
    return Db.list('T_Document').filter(function (d) { return d.reference_type === p.reference_type && d.reference_id === p.reference_id; })
      .map(function (d) { return { document_id: d.document_id, document_type: d.document_type, file_name: d.file_name, mime_type: d.mime_type, uploaded_at: d.uploaded_at, uploaded_by: d.uploaded_by }; }).reverse();
  }

  /** Returns the file content only after the route permission check; the Drive file itself stays private. */
  function getFile(ctx, p) {
    requireFields(p, ['document_id']);
    var d = Db.find('T_Document', p.document_id);
    if (!d) throw new AppError('NOT_FOUND', 'Dokumen tidak ditemukan.', 404);
    var blob;
    try { blob = DriveApp.getFileById(d.drive_file_id).getBlob(); } catch (e) { throw new AppError('NOT_FOUND', 'File tidak tersedia di Drive.', 404); }
    auditLog('T_Document', d.document_id, 'DOWNLOAD', '', '', '', d.file_name, ctx.email);
    return { file_name: d.file_name, mime_type: d.mime_type, data_base64: Utilities.base64Encode(blob.getBytes()) };
  }

  return { upload: upload, list: list, getFile: getFile };
})();
