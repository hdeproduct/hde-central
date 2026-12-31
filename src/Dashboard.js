// Read-only aggregates for the dashboard. Alerts use only dates already stored on records (no invented thresholds).
var Dashboard = (function () {
  function countBy(rows, key) { var o = {}; rows.forEach(function (r) { o[r[key]] = (o[r[key]] || 0) + 1; }); return o; }

  function summary(ctx, p) {
    var today = todayIso(), soon = (function () { var c = Db.find('M_Configuration', 'warranty.expiring_soon_days'), n = c ? Number(c.config_value) : NaN; return isFinite(n) && n >= 0 ? n : 30; })();
    var orders = Db.list('T_Order'), units = Db.list('T_Unit').filter(function (u) { return u.unit_status !== 'CANCELLED' && u.unit_status !== 'STOCKED'; });
    var asm = Db.list('T_Assembly'), qcs = Db.list('T_QC'), dlv = Db.list('T_Delivery'), cases = Db.list('T_AfterSales'), war = Db.list('T_Warranty');
    var asmOpen = ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD'];

    var openOrders = orders.filter(function (o) { return ['COMPLETED', 'CANCELLED'].indexOf(o.order_status) < 0; });
    var lateOrders = openOrders.filter(function (o) { return o.target_delivery && o.target_delivery < today; });
    var lateAsm = asm.filter(function (a) { return asmOpen.indexOf(a.status) >= 0 && a.target_date && a.target_date < today; });
    var openCases = cases.filter(function (c) { return caseIsOpen(c.case_status); });
    var lateCases = openCases.filter(function (c) { return c.sla_due_date && c.sla_due_date < today; });
    var failedQc = units.filter(function (u) { return u.qc_status === 'FAIL'; });
    var noSn = units.filter(function (u) { return !u.serial_number; });
    var expiring = war.filter(function (w) { var s = warrantyStatus(w, today, soon); return s === 'EXPIRING_SOON'; });
    var openDlv = dlv.filter(function (d) { return ['PREPARATION', 'READY', 'SHIPPED', 'IN_TRANSIT'].indexOf(d.delivery_status) >= 0; });

    return {
      as_of: today, expiring_soon_days: soon,
      kpi: {
        open_orders: openOrders.length, total_orders: orders.length, units: units.length,
        assembly_in_progress: asm.filter(function (a) { return a.status === 'IN_PROGRESS'; }).length,
        qc_pending_units: units.filter(function (u) { return u.assembly_status === 'COMPLETED' && (u.qc_status === 'PENDING' || u.qc_status === 'FAIL'); }).length,
        deliveries_active: openDlv.length, delivered_units: units.filter(function (u) { return u.delivery_status === 'DELIVERED'; }).length,
        open_cases: openCases.length, active_warranties: war.filter(function (w) { var s = warrantyStatus(w, today, soon); return s === 'ACTIVE' || s === 'EXPIRING_SOON'; }).length
      },
      alerts: [
        { key: 'late_orders', label: 'Order melewati target kirim', count: lateOrders.length, route: 'orders' },
        { key: 'late_assembly', label: 'Assembly melewati target', count: lateAsm.length, route: 'assembly' },
        { key: 'failed_qc', label: 'Unit QC FAIL menunggu reinspeksi', count: failedQc.length, route: 'qc' },
        { key: 'late_cases', label: 'Case after-sales melewati SLA', count: lateCases.length, route: 'aftersales' },
        { key: 'expiring_warranty', label: 'Garansi segera berakhir (≤ ' + soon + ' hari)', count: expiring.length, route: 'warranty' },
        { key: 'no_sn', label: 'Unit belum punya Serial Number', count: noSn.length, route: 'units' }
      ],
      orders_by_status: countBy(orders, 'order_status'), units_by_assembly: countBy(units, 'assembly_status'),
      units_by_qc: countBy(units, 'qc_status'), units_by_delivery: countBy(units, 'delivery_status'), cases_by_status: countBy(cases, 'case_status')
    };
  }
  return { summary: summary };
})();
