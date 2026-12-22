# Relasi Database

Relasi (foreign key) divalidasi oleh `validateDatabaseStructure` dan saat tulis di backend. Format: tabel.kolom → tabel acuan.

- M_Product.category_id → M_Product_Category
- M_Product.qc_template_id → M_QC_TEMPLATE
- M_QC_TEMPLATE.category_id → M_Product_Category
- M_QC_TEMPLATE_ITEM.qc_template_id → M_QC_TEMPLATE
- M_User.role_id → M_Role
- T_Order.customer_id → M_Customer
- T_Order_Item.order_id → T_Order
- T_Order_Item.product_id → M_Product
- T_Order_Item.category_id → M_Product_Category
- T_Unit.item_id → T_Order_Item
- T_Unit.order_id → T_Order
- T_Unit.product_id → M_Product
- T_Assembly.unit_id → T_Unit
- T_Assembly.vendor_id → M_Vendor
- T_Assembly.pic_id → M_PIC
- T_Assembly_Log.assembly_id → T_Assembly
- T_Assembly_Log.pic_id → M_PIC
- T_Assembly_Log.document_id → T_Document
- T_QC.unit_id → T_Unit
- T_QC.qc_template_id → M_QC_TEMPLATE
- T_QC.inspector_pic_id → M_PIC
- T_QC.reinspection_of → T_QC
- T_QC_Detail.qc_id → T_QC
- T_QC_Detail.template_item_id → M_QC_TEMPLATE_ITEM
- T_Delivery.order_id → T_Order
- T_Delivery_Item.delivery_id → T_Delivery
- T_Delivery_Item.unit_id → T_Unit
- T_AfterSales.unit_id → T_Unit
- T_AfterSales.assigned_pic_id → M_PIC
- T_AfterSales.vendor_id → M_Vendor
- T_AfterSales.replacement_unit_id → T_Unit
- T_AfterSales_Log.case_id → T_AfterSales
- T_AfterSales_Log.pic_id → M_PIC
- T_AfterSales_Log.document_id → T_Document
- T_Warranty.unit_id → T_Unit
- T_Warranty.source_document_id → T_Document
