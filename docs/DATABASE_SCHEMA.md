# Skema Database

Dihasilkan dari `src/Schema.js` (sumber kebenaran). Semua kolom bertipe teks; PK = kolom pertama bila tidak disebut lain.

## M_Product_Category
PK: `category_id`

`category_id`, `category_code`, `category_name`, `description`, `is_active`

## M_Product
PK: `product_id`

`product_id`, `category_id`, `product_code`, `product_name`, `brand`, `model`, `requires_assembly`, `assembly_type_default`, `warranty_months`, `qc_template_id`, `default_specification_json`, `is_active`, `created_at`, `updated_at`

## M_Customer
PK: `customer_id`

`customer_id`, `customer_name`, `customer_type`, `address`, `city`, `contact_person`, `phone`, `email`, `is_active`

## M_Vendor
PK: `vendor_id`

`vendor_id`, `vendor_name`, `vendor_type`, `contact_person`, `phone`, `email`, `address`, `is_active`

## M_PIC
PK: `pic_id`

`pic_id`, `pic_name`, `department`, `position`, `phone`, `email`, `is_active`

## M_QC_TEMPLATE
PK: `qc_template_id`

`qc_template_id`, `category_id`, `template_name`, `version`, `effective_date`, `is_active`

## M_QC_TEMPLATE_ITEM
PK: `template_item_id`

`template_item_id`, `qc_template_id`, `item_code`, `item_name`, `inspection_method`, `is_mandatory`, `sort_order`, `is_active`

## M_Role
PK: `role_id`

`role_id`, `role_name`, `description`, `is_active`

## M_User
PK: `user_id`

`user_id`, `full_name`, `email`, `role_id`, `is_active`, `password_hash`, `password_salt`, `must_change_password`, `last_login_at`, `created_at`, `updated_at`

## M_Configuration
PK: `config_key`

`config_key`, `config_value`, `config_group`, `description`, `updated_at`

## T_Order
PK: `order_id`

`order_id`, `order_date`, `customer_id`, `sales_name`, `admin_sales_name`, `po_number`, `sph_number`, `order_source`, `target_delivery`, `order_status`, `priority`, `notes`, `created_by`, `created_at`, `updated_at`

## T_Order_Item
PK: `item_id`

`item_id`, `order_id`, `product_id`, `category_id`, `product_name_snapshot`, `model`, `quantity`, `specification_json`, `assembly_type`, `target_assembly`, `item_status`, `notes`, `created_at`, `updated_at`

## T_Unit
PK: `unit_id`

`unit_id`, `item_id`, `order_id`, `serial_number`, `product_id`, `unit_sequence`, `unit_status`, `assembly_status`, `qc_status`, `delivery_status`, `warranty_start`, `warranty_end`, `created_at`, `updated_at`

## T_Assembly
PK: `assembly_id`

`assembly_id`, `unit_id`, `assembly_type`, `vendor_id`, `pic_id`, `start_date`, `target_date`, `completion_date`, `status`, `progress_percent`, `blocker`, `notes`, `created_at`, `updated_at`

## T_Assembly_Log
PK: `log_id`

`log_id`, `assembly_id`, `activity_date`, `activity_type`, `previous_progress`, `current_progress`, `status`, `description`, `blocker`, `pic_id`, `document_id`

## T_QC
PK: `qc_id`

`qc_id`, `unit_id`, `qc_template_id`, `template_version`, `inspection_date`, `inspector_pic_id`, `qc_result`, `defect_summary`, `rework_required`, `reinspection_of`, `notes`, `conditional_approved_by`, `conditional_approval_note`, `created_at`

## T_QC_Detail
PK: `qc_detail_id`

`qc_detail_id`, `qc_id`, `template_item_id`, `item_name_snapshot`, `result`, `measurement_value`, `notes`, `evidence_file_id`

## T_Delivery
PK: `delivery_id`

`delivery_id`, `order_id`, `delivery_number`, `scheduled_date`, `actual_ship_date`, `courier`, `tracking_number`, `delivery_address`, `delivery_status`, `received_date`, `receiver_name`, `bast_number`, `notes`, `created_at`, `updated_at`

## T_Delivery_Item
PK: `delivery_item_id`

`delivery_item_id`, `delivery_id`, `unit_id`, `quantity`, `received_status`, `notes`

## T_AfterSales
PK: `case_id`

`case_id`, `unit_id`, `case_number`, `case_type`, `reported_date`, `customer_complaint`, `diagnosis`, `assigned_pic_id`, `handling_party`, `vendor_id`, `priority`, `sla_due_date`, `resolution`, `case_status`, `closed_date`, `replacement_unit_id`, `created_at`, `updated_at`

## T_AfterSales_Log
PK: `log_id`

`log_id`, `case_id`, `activity_date`, `activity_type`, `description`, `pic_id`, `status_before`, `status_after`, `document_id`

## T_Warranty
PK: `warranty_id`

`warranty_id`, `unit_id`, `warranty_start`, `warranty_end`, `warranty_duration`, `warranty_type`, `warranty_status`, `warranty_terms`, `source_document_id`, `created_at`, `updated_at`

## T_Document
PK: `document_id`

`document_id`, `reference_type`, `reference_id`, `document_type`, `file_name`, `drive_file_id`, `mime_type`, `uploaded_at`, `uploaded_by`

## T_Activity_Log
PK: `activity_id`

`activity_id`, `reference_type`, `reference_id`, `activity_action`, `field_name`, `old_value`, `new_value`, `activity_description`, `actor`, `timestamp`

## S_Counter
PK: `counter_key`

`counter_key`, `counter_value`, `updated_at`


## T_Stock_Unit
`stock_id, product_id, serial_number, pool (SALE|REPLACEMENT), stock_status (IN_STOCK|OUT), received_date, received_note, out_date, out_reason, out_note, out_order_id, out_case_id, created_at, updated_at`. FK: product_id, out_order_id, out_case_id.

## T_Stock_Move
`move_id, stock_id, product_id, serial_number, move_type (IN|OUT|TRANSFER), from_pool, to_pool, move_date, reason, order_id, case_id, actor, created_at`. Hanya bertambah; tidak pernah diubah atau dihapus.

`M_Product` mendapat kolom `min_stock_sale` dan `min_stock_replacement`.

## Tambahan 0.9.0
`T_Order`: `pi_number, pi_date`. `T_Order_Item`: `vendor_po_number, qty_customer`. `T_Delivery`: `route (DIRECT|TO_MABEL|FROM_MABEL; kosong = DIRECT)`. `T_Unit`: `location (kosong | MABEL)`; `unit_status` dapat bernilai `STOCKED` (unit sudah masuk Stok dan tidak lagi bagian PO).
