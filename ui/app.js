const { invoke } = window.__TAURI__.core;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }
function todayStr() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function switchSubTab(panelId, subtab) {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  panel.querySelectorAll('.sub-tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.subtab === subtab));
  panel.querySelectorAll('.sub-panel').forEach((p) => p.classList.remove('active'));
  document.getElementById(`${panelId.replace('panel-', '')}-${subtab}`)?.classList.add('active');
}

/* ========== 销售 ========== */
let editingSalesId = null, salesPage = 1, salesTotal = 0;
const salesPageSize = 20, expandedSales = new Set();
let salesCache = [];

function addSalesRow(item = {}) {
  const tbody = document.getElementById('sales-items-body');
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><input class="cell-input" data-field="name" value="${esc(item.name || '')}" /></td>
    <td><input class="cell-input" data-field="spec" value="${esc(item.spec || '')}" /></td>
    <td><input class="cell-input" data-field="unit" value="${esc(item.unit || '')}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="qty" value="${item.qty ?? 0}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="price" value="${item.price ?? 0}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="amount" value="${item.amount ?? 0}" /></td>
    <td><input class="cell-input" data-field="remark" value="${esc(item.remark || '')}" /></td>
    <td><button class="btn btn-danger btn-sm" data-del-row>删</button></td>`;
  const qtyEl = tr.querySelector('[data-field="qty"]');
  const priceEl = tr.querySelector('[data-field="price"]');
  const amountEl = tr.querySelector('[data-field="amount"]');
  const recalc = () => { amountEl.value = round2((Number(qtyEl.value) || 0) * (Number(priceEl.value) || 0)); recalcSalesTotals(); };
  qtyEl.addEventListener('input', recalc);
  priceEl.addEventListener('input', recalc);
  amountEl.addEventListener('input', recalcSalesTotals);
  tr.querySelector('[data-del-row]').addEventListener('click', () => { tr.remove(); recalcSalesTotals(); });
  tbody.appendChild(tr); recalcSalesTotals();
}
function recalcSalesTotals() {
  let total = 0;
  document.querySelectorAll('#sales-items-body tr').forEach((tr) => { total += Number(tr.querySelector('[data-field="amount"]').value) || 0; });
  total = round2(total);
  const discount = round2(document.getElementById('sales-discount').value);
  document.getElementById('sales-items-total').textContent = total.toFixed(2);
  document.getElementById('sales-receivable').textContent = round2(total - discount).toFixed(2);
}
function resetSalesForm() {
  editingSalesId = null;
  document.getElementById('sales-date').value = todayStr();
  document.getElementById('sales-customer').value = '';
  document.getElementById('sales-ship-note').value = '';
  document.getElementById('sales-remark').value = '';
  document.getElementById('sales-discount').value = '0';
  document.getElementById('sales-items-body').innerHTML = '';
  addSalesRow();
  document.getElementById('sales-cancel-edit').style.display = 'none';
  recalcSalesTotals();
}
function collectSalesItems() {
  const items = [];
  document.querySelectorAll('#sales-items-body tr').forEach((tr) => {
    const get = (f) => tr.querySelector(`[data-field="${f}"]`).value;
    const name = get('name').trim(), spec = get('spec').trim(), unit = get('unit').trim();
    const qty = round2(get('qty')), price = round2(get('price')), amount = round2(get('amount')), remark = get('remark').trim();
    if (!name && !spec && !unit && !qty && !price && !amount && !remark) return;
    items.push({ name, spec, unit, qty, price, amount, remark });
  });
  return items;
}
async function saveSales() {
  const customer = document.getElementById('sales-customer').value.trim();
  if (!customer) { alert('客户代号必填'); return; }
  const items = collectSalesItems();
  if (!items.length) { alert('请至少填写一条明细'); return; }
  const payload = {
    id: editingSalesId, doc_date: document.getElementById('sales-date').value || todayStr(),
    customer_code: customer, ship_note: document.getElementById('sales-ship-note').value.trim(),
    remark: document.getElementById('sales-remark').value.trim(), items,
    discount: round2(document.getElementById('sales-discount').value),
  };
  try { await invoke('save_sales', { input: payload }); alert('保存成功'); resetSalesForm(); await loadSalesList(); }
  catch (e) { alert('保存失败：' + e); }
}
async function editSales(id) {
  try {
    const doc = await invoke('get_sales', { id });
    editingSalesId = doc.id;
    document.getElementById('sales-date').value = doc.doc_date;
    document.getElementById('sales-customer').value = doc.customer_code;
    document.getElementById('sales-ship-note').value = doc.ship_note;
    document.getElementById('sales-remark').value = doc.remark;
    document.getElementById('sales-discount').value = doc.discount;
    document.getElementById('sales-items-body').innerHTML = '';
    (doc.items || []).forEach((it) => addSalesRow(it));
    if (!doc.items || !doc.items.length) addSalesRow();
    document.getElementById('sales-cancel-edit').style.display = '';
    recalcSalesTotals();
    switchSubTab('panel-sales', 'entry');
  } catch (e) { alert('加载单据失败：' + e); }
}
async function deleteSales(id) {
  if (!confirm('确认删除这张销售单据？')) return;
  try { await invoke('delete_sales', { id }); expandedSales.delete(id); await loadSalesList(); }
  catch (e) { alert('删除失败：' + e); }
}
function renderSalesExpandCard(doc) {
  const rows = (doc.items || []).map((it) => `<tr>
    <td>${esc(it.name)}</td><td>${esc(it.spec)}</td><td>${esc(it.unit)}</td>
    <td class="num-col">${Number(it.qty || 0)}</td><td class="num-col">${Number(it.price || 0).toFixed(2)}</td>
    <td class="num-col">${Number(it.amount || 0).toFixed(2)}</td><td>${esc(it.remark)}</td></tr>`).join('');
  const showDiscount = Number(doc.discount || 0) !== 0;
  return `<tr class="expand-row"><td colspan="8"><div class="doc-card">
    <div class="doc-card-head"><strong>销售清单</strong>
      <span>日期：${esc(doc.doc_date)}</span><span>客户代号：${esc(doc.customer_code)}</span>
      <span>发货备注：${esc(doc.ship_note)}</span></div>
    <table class="grid-table inner-table"><thead><tr><th>名称</th><th>规格</th><th>单位</th>
      <th class="num-col">数量</th><th class="num-col">单价</th><th class="num-col">金额</th><th>备注</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="doc-card-foot"><span>明细合计：<strong>${Number(doc.items_total || 0).toFixed(2)}</strong></span>
      ${showDiscount ? `<span>整单抹零：<strong>${Number(doc.discount).toFixed(2)}</strong></span>
      <span>应收金额：<strong>${Number(doc.receivable || 0).toFixed(2)}</strong></span>` : ''}</div>
    <div class="toolbar"><button class="btn btn-primary btn-sm" data-edit="${doc.id}">编辑此单</button>
      <button class="btn btn-secondary btn-sm" data-collapse="${doc.id}">收起</button></div>
  </div></td></tr>`;
}
function renderSalesList() {
  const tbody = document.getElementById('sales-list-body');
  if (!salesCache.length) tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">暂无单据</td></tr>';
  else {
    let html = '';
    salesCache.forEach((doc) => {
      const isExpanded = expandedSales.has(doc.id);
      html += `<tr>
        <td>${esc(doc.doc_date)}</td><td>${esc(doc.customer_code)}</td><td>${esc(doc.ship_note)}</td>
        <td class="num-col">${Number(doc.items_total || 0).toFixed(2)}</td>
        <td class="num-col">${Number(doc.discount || 0).toFixed(2)}</td>
        <td class="num-col">${Number(doc.receivable || 0).toFixed(2)}</td>
        <td class="num-col">${(doc.items || []).length}</td>
        <td><button class="btn btn-secondary btn-sm" data-toggle="${doc.id}">${isExpanded ? '收起' : '展开'}</button>
          <button class="btn btn-primary btn-sm" data-edit="${doc.id}">编辑</button>
          <button class="btn btn-danger btn-sm" data-delete="${doc.id}">删除</button></td></tr>`;
      if (isExpanded) html += renderSalesExpandCard(doc);
    });
    tbody.innerHTML = html;
  }
  const totalPages = Math.max(1, Math.ceil(salesTotal / salesPageSize));
  document.getElementById('sales-page-info').textContent = `第 ${salesPage} / ${totalPages} 页，共 ${salesTotal} 条`;
  document.getElementById('sales-prev').disabled = salesPage <= 1;
  document.getElementById('sales-next').disabled = salesPage >= totalPages;
  tbody.querySelectorAll('[data-toggle]').forEach((btn) => btn.addEventListener('click', () => {
    const id = Number(btn.dataset.toggle);
    expandedSales.has(id) ? expandedSales.delete(id) : expandedSales.add(id);
    renderSalesList();
  }));
  tbody.querySelectorAll('[data-collapse]').forEach((btn) => btn.addEventListener('click', () => {
    expandedSales.delete(Number(btn.dataset.collapse)); renderSalesList();
  }));
  tbody.querySelectorAll('[data-edit]').forEach((btn) => btn.addEventListener('click', () => editSales(Number(btn.dataset.edit))));
  tbody.querySelectorAll('[data-delete]').forEach((btn) => btn.addEventListener('click', () => deleteSales(Number(btn.dataset.delete))));
}
async function loadSalesList() {
  const keyword = document.getElementById('sales-search').value.trim();
  try {
    const res = await invoke('list_sales', { filter: { keyword, page: salesPage, page_size: salesPageSize } });
    salesCache = res.items || []; salesTotal = res.total || 0; renderSalesList();
  } catch (e) { alert('加载销售列表失败：' + e); }
}
function initSalesEvents() {
  document.getElementById('sales-add-row').addEventListener('click', () => addSalesRow());
  document.getElementById('sales-discount').addEventListener('input', recalcSalesTotals);
  document.getElementById('sales-save').addEventListener('click', saveSales);
  document.getElementById('sales-cancel-edit').addEventListener('click', resetSalesForm);
  document.getElementById('sales-search-btn').addEventListener('click', () => { salesPage = 1; loadSalesList(); });
  document.getElementById('sales-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { salesPage = 1; loadSalesList(); } });
  document.getElementById('sales-expand-all').addEventListener('click', () => { salesCache.forEach((d) => expandedSales.add(d.id)); renderSalesList(); });
  document.getElementById('sales-collapse-all').addEventListener('click', () => { expandedSales.clear(); renderSalesList(); });
  document.getElementById('sales-prev').addEventListener('click', () => { if (salesPage > 1) { salesPage--; loadSalesList(); } });
  document.getElementById('sales-next').addEventListener('click', () => { if (salesPage < Math.max(1, Math.ceil(salesTotal / salesPageSize))) { salesPage++; loadSalesList(); } });
}

/* ========== 发票 ========== */
let editingInvoiceId = null, invoicePage = 1, invoiceTotal = 0;
const invoicePageSize = 20, selectedInvoiceIds = new Set();
let invoiceCache = [];

function resetInvoiceForm() {
  editingInvoiceId = null;
  document.getElementById('invoice-date').value = todayStr();
  document.getElementById('invoice-no').value = '';
  document.getElementById('invoice-direction').value = '销项';
  document.getElementById('invoice-customer').value = '';
  document.getElementById('invoice-amount').value = '0';
  document.getElementById('invoice-input-issued').value = '不适用';
  document.getElementById('invoice-banked').value = '未汇入';
  document.getElementById('invoice-remark').value = '';
  document.getElementById('invoice-cancel-edit').style.display = 'none';
}
async function saveInvoice() {
  const payload = {
    id: editingInvoiceId,
    rec_date: document.getElementById('invoice-date').value || todayStr(),
    invoice_no: document.getElementById('invoice-no').value.trim(),
    direction: document.getElementById('invoice-direction').value,
    customer_code: document.getElementById('invoice-customer').value.trim(),
    amount: round2(document.getElementById('invoice-amount').value),
    input_issued: document.getElementById('invoice-input-issued').value,
    banked: document.getElementById('invoice-banked').value,
    remark: document.getElementById('invoice-remark').value.trim(),
  };
  try { await invoke('save_invoice', { input: payload }); alert('保存成功'); resetInvoiceForm(); await loadInvoices(); }
  catch (e) { alert('保存失败：' + e); }
}
async function editInvoice(id) {
  try {
    const rec = await invoke('get_invoice', { id });
    editingInvoiceId = rec.id;
    document.getElementById('invoice-date').value = rec.rec_date;
    document.getElementById('invoice-no').value = rec.invoice_no;
    document.getElementById('invoice-direction').value = rec.direction || '销项';
    document.getElementById('invoice-customer').value = rec.customer_code;
    document.getElementById('invoice-amount').value = rec.amount;
    document.getElementById('invoice-input-issued').value = rec.input_issued || '不适用';
    document.getElementById('invoice-banked').value = rec.banked || '未汇入';
    document.getElementById('invoice-remark').value = rec.remark;
    document.getElementById('invoice-cancel-edit').style.display = '';
    switchSubTab('panel-invoice', 'entry');
  } catch (e) { alert('加载失败：' + e); }
}
async function deleteInvoice(id) {
  if (!confirm('确认删除这条发票记录？')) return;
  try { await invoke('delete_invoice', { id }); selectedInvoiceIds.delete(id); await loadInvoices(); }
  catch (e) { alert('删除失败：' + e); }
}
function updateInvoiceCheckAll() {
  const all = document.getElementById('invoice-check-all');
  const currentIds = invoiceCache.map((r) => r.id);
  all.checked = currentIds.length > 0 && currentIds.every((id) => selectedInvoiceIds.has(id));
}
function renderInvoices() {
  const tbody = document.getElementById('invoice-list-body');
  if (!invoiceCache.length) tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">暂无记录</td></tr>';
  else {
    let html = '';
    invoiceCache.forEach((rec) => {
      const checked = selectedInvoiceIds.has(rec.id) ? 'checked' : '';
      html += `<tr>
        <td><input type="checkbox" data-inv-check="${rec.id}" ${checked}></td>
        <td>${esc(rec.rec_date)}</td><td>${esc(rec.invoice_no)}</td><td>${esc(rec.direction)}</td>
        <td>${esc(rec.customer_code)}</td><td class="num-col">${Number(rec.amount || 0).toFixed(2)}</td>
        <td>${esc(rec.input_issued)}</td><td>${esc(rec.banked)}</td><td>${esc(rec.remark)}</td>
        <td><button class="btn btn-primary btn-sm" data-inv-edit="${rec.id}">编辑</button>
          <button class="btn btn-danger btn-sm" data-inv-del="${rec.id}">删除</button></td></tr>`;
    });
    tbody.innerHTML = html;
  }
  const totalPages = Math.max(1, Math.ceil(invoiceTotal / invoicePageSize));
  document.getElementById('invoice-page-info').textContent = `第 ${invoicePage} / ${totalPages} 页，共 ${invoiceTotal} 条`;
  document.getElementById('invoice-prev').disabled = invoicePage <= 1;
  document.getElementById('invoice-next').disabled = invoicePage >= totalPages;
  tbody.querySelectorAll('[data-inv-check]').forEach((cb) => cb.addEventListener('change', () => {
    const id = Number(cb.dataset.invCheck);
    cb.checked ? selectedInvoiceIds.add(id) : selectedInvoiceIds.delete(id);
    updateInvoiceCheckAll();
  }));
  tbody.querySelectorAll('[data-inv-edit]').forEach((btn) => btn.addEventListener('click', () => editInvoice(Number(btn.dataset.invEdit))));
  tbody.querySelectorAll('[data-inv-del]').forEach((btn) => btn.addEventListener('click', () => deleteInvoice(Number(btn.dataset.invDel))));
  updateInvoiceCheckAll();
}
async function loadInvoices() {
  selectedInvoiceIds.clear();
  const keyword = document.getElementById('invoice-search').value.trim();
  try {
    const res = await invoke('list_invoices', { filter: { keyword, page: invoicePage, page_size: invoicePageSize } });
    invoiceCache = res.items || []; invoiceTotal = res.total || 0; renderInvoices();
  } catch (e) { alert('加载发票列表失败：' + e); }
}
async function batchUpdateInvoices(type) {
  if (!selectedInvoiceIds.size) { alert('请先勾选记录'); return; }
  const input = type === 'input'
    ? { ids: [...selectedInvoiceIds], input_issued: '是' }
    : { ids: [...selectedInvoiceIds], banked: '已汇入' };
  try { await invoke('batch_update_invoices', { input }); await loadInvoices(); }
  catch (e) { alert('批量更新失败：' + e); }
}
function initInvoiceEvents() {
  document.getElementById('invoice-save').addEventListener('click', saveInvoice);
  document.getElementById('invoice-cancel-edit').addEventListener('click', resetInvoiceForm);
  document.getElementById('invoice-search-btn').addEventListener('click', () => { invoicePage = 1; loadInvoices(); });
  document.getElementById('invoice-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { invoicePage = 1; loadInvoices(); } });
  document.getElementById('invoice-batch-input').addEventListener('click', () => batchUpdateInvoices('input'));
  document.getElementById('invoice-batch-banked').addEventListener('click', () => batchUpdateInvoices('banked'));
  document.getElementById('invoice-check-all').addEventListener('change', (e) => {
    invoiceCache.forEach((r) => e.target.checked ? selectedInvoiceIds.add(r.id) : selectedInvoiceIds.delete(r.id));
    renderInvoices();
  });
  document.getElementById('invoice-prev').addEventListener('click', () => { if (invoicePage > 1) { invoicePage--; loadInvoices(); } });
  document.getElementById('invoice-next').addEventListener('click', () => { if (invoicePage < Math.max(1, Math.ceil(invoiceTotal / invoicePageSize))) { invoicePage++; loadInvoices(); } });
}

/* ========== 进货 ========== */
let editingPurchaseId = null, purchasePage = 1, purchaseTotal = 0;
const purchasePageSize = 20, expandedPurchases = new Set(), selectedPurchaseIds = new Set();
let purchaseCache = [];

function addPurchaseRow(item = {}) {
  const tbody = document.getElementById('purchase-items-body');
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><input class="cell-input" data-field="name" value="${esc(item.name || '')}" /></td>
    <td><input class="cell-input" data-field="spec" value="${esc(item.spec || '')}" /></td>
    <td><input class="cell-input" data-field="unit" value="${esc(item.unit || '')}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="qty" value="${item.qty ?? 0}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="price" value="${item.price ?? 0}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="amount" value="${item.amount ?? 0}" /></td>
    <td><input class="cell-input" data-field="remark" value="${esc(item.remark || '')}" /></td>
    <td><button class="btn btn-danger btn-sm" data-del-row>删</button></td>`;
  const qtyEl = tr.querySelector('[data-field="qty"]');
  const priceEl = tr.querySelector('[data-field="price"]');
  const amountEl = tr.querySelector('[data-field="amount"]');
  const recalc = () => { amountEl.value = round2((Number(qtyEl.value) || 0) * (Number(priceEl.value) || 0)); recalcPurchaseTotals(); };
  qtyEl.addEventListener('input', recalc);
  priceEl.addEventListener('input', recalc);
  amountEl.addEventListener('input', recalcPurchaseTotals);
  tr.querySelector('[data-del-row]').addEventListener('click', () => { tr.remove(); recalcPurchaseTotals(); });
  tbody.appendChild(tr); recalcPurchaseTotals();
}
function recalcPurchaseTotals() {
  let total = 0;
  document.querySelectorAll('#purchase-items-body tr').forEach((tr) => { total += Number(tr.querySelector('[data-field="amount"]').value) || 0; });
  total = round2(total);
  const discount = round2(document.getElementById('purchase-discount').value);
  document.getElementById('purchase-items-total').textContent = total.toFixed(2);
  document.getElementById('purchase-payable').textContent = round2(total - discount).toFixed(2);
}
function resetPurchaseForm() {
  editingPurchaseId = null;
  document.getElementById('purchase-date').value = todayStr();
  document.getElementById('purchase-supplier').value = '';
  document.getElementById('purchase-no').value = '';
  document.getElementById('purchase-note').value = '';
  document.getElementById('purchase-paid').value = '否';
  document.getElementById('purchase-discount').value = '0';
  document.getElementById('purchase-items-body').innerHTML = '';
  addPurchaseRow();
  document.getElementById('purchase-cancel-edit').style.display = 'none';
  recalcPurchaseTotals();
}
function collectPurchaseItems() {
  const items = [];
  document.querySelectorAll('#purchase-items-body tr').forEach((tr) => {
    const get = (f) => tr.querySelector(`[data-field="${f}"]`).value;
    const name = get('name').trim(), spec = get('spec').trim(), unit = get('unit').trim();
    const qty = round2(get('qty')), price = round2(get('price')), amount = round2(get('amount')), remark = get('remark').trim();
    if (!name && !spec && !unit && !qty && !price && !amount && !remark) return;
    items.push({ name, spec, unit, qty, price, amount, remark });
  });
  return items;
}
async function savePurchase() {
  const supplier = document.getElementById('purchase-supplier').value.trim();
  if (!supplier) { alert('供应商代号必填'); return; }
  const items = collectPurchaseItems();
  if (!items.length) { alert('请至少填写一条明细'); return; }
  const payload = {
    id: editingPurchaseId, doc_date: document.getElementById('purchase-date').value || todayStr(),
    supplier_code: supplier, purchase_no: document.getElementById('purchase-no').value.trim(),
    purchase_note: document.getElementById('purchase-note').value.trim(), items,
    discount: round2(document.getElementById('purchase-discount').value),
    paid: document.getElementById('purchase-paid').value,
  };
  try { await invoke('save_purchase', { input: payload }); alert('保存成功'); resetPurchaseForm(); await loadPurchases(); }
  catch (e) { alert('保存失败：' + e); }
}
async function editPurchase(id) {
  try {
    const doc = await invoke('get_purchase', { id });
    editingPurchaseId = doc.id;
    document.getElementById('purchase-date').value = doc.doc_date;
    document.getElementById('purchase-supplier').value = doc.supplier_code;
    document.getElementById('purchase-no').value = doc.purchase_no;
    document.getElementById('purchase-note').value = doc.purchase_note;
    document.getElementById('purchase-paid').value = doc.paid || '否';
    document.getElementById('purchase-discount').value = doc.discount;
    document.getElementById('purchase-items-body').innerHTML = '';
    (doc.items || []).forEach((it) => addPurchaseRow(it));
    if (!doc.items || !doc.items.length) addPurchaseRow();
    document.getElementById('purchase-cancel-edit').style.display = '';
    recalcPurchaseTotals();
    switchSubTab('panel-purchase', 'entry');
  } catch (e) { alert('加载失败：' + e); }
}
async function deletePurchase(id) {
  if (!confirm('确认删除这张进货单？')) return;
  try { await invoke('delete_purchase', { id }); expandedPurchases.delete(id); selectedPurchaseIds.delete(id); await loadPurchases(); }
  catch (e) { alert('删除失败：' + e); }
}
function renderPurchaseExpandCard(doc) {
  const rows = (doc.items || []).map((it) => `<tr>
    <td>${esc(it.name)}</td><td>${esc(it.spec)}</td><td>${esc(it.unit)}</td>
    <td class="num-col">${Number(it.qty || 0)}</td><td class="num-col">${Number(it.price || 0).toFixed(2)}</td>
    <td class="num-col">${Number(it.amount || 0).toFixed(2)}</td><td>${esc(it.remark)}</td></tr>`).join('');
  const showDiscount = Number(doc.discount || 0) !== 0;
  return `<tr class="expand-row"><td colspan="10"><div class="doc-card">
    <div class="doc-card-head"><strong>进货清单</strong>
      <span>日期：${esc(doc.doc_date)}</span><span>供应商代号：${esc(doc.supplier_code)}</span>
      <span>进货单号：${esc(doc.purchase_no)}</span><span>已付款：${esc(doc.paid)}</span></div>
    <table class="grid-table inner-table"><thead><tr><th>名称</th><th>规格</th><th>单位</th>
      <th class="num-col">数量</th><th class="num-col">单价</th><th class="num-col">金额</th><th>备注</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="doc-card-foot"><span>明细合计：<strong>${Number(doc.items_total || 0).toFixed(2)}</strong></span>
      ${showDiscount ? `<span>整单抹零/调整：<strong>${Number(doc.discount).toFixed(2)}</strong></span>
      <span>应付金额：<strong>${Number(doc.payable || 0).toFixed(2)}</strong></span>` : ''}</div>
    <div class="toolbar"><button class="btn btn-primary btn-sm" data-edit="${doc.id}">编辑此单</button>
      <button class="btn btn-secondary btn-sm" data-collapse="${doc.id}">收起</button></div>
  </div></td></tr>`;
}
function updatePurchaseCheckAll() {
  const all = document.getElementById('purchase-check-all');
  const currentIds = purchaseCache.map((r) => r.id);
  all.checked = currentIds.length > 0 && currentIds.every((id) => selectedPurchaseIds.has(id));
}
function renderPurchases() {
  const tbody = document.getElementById('purchase-list-body');
  if (!purchaseCache.length) tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">暂无进货单</td></tr>';
  else {
    let html = '';
    purchaseCache.forEach((doc) => {
      const isExpanded = expandedPurchases.has(doc.id);
      const checked = selectedPurchaseIds.has(doc.id) ? 'checked' : '';
      html += `<tr>
        <td><input type="checkbox" data-pur-check="${doc.id}" ${checked}></td>
        <td>${esc(doc.doc_date)}</td><td>${esc(doc.supplier_code)}</td><td>${esc(doc.purchase_no)}</td>
        <td class="num-col">${Number(doc.items_total || 0).toFixed(2)}</td>
        <td class="num-col">${Number(doc.discount || 0).toFixed(2)}</td>
        <td class="num-col">${Number(doc.payable || 0).toFixed(2)}</td><td>${esc(doc.paid)}</td>
        <td class="num-col">${(doc.items || []).length}</td>
        <td><button class="btn btn-secondary btn-sm" data-toggle="${doc.id}">${isExpanded ? '收起' : '展开'}</button>
          <button class="btn btn-primary btn-sm" data-edit="${doc.id}">编辑</button>
          <button class="btn btn-danger btn-sm" data-delete="${doc.id}">删除</button></td></tr>`;
      if (isExpanded) html += renderPurchaseExpandCard(doc);
    });
    tbody.innerHTML = html;
  }
  const totalPages = Math.max(1, Math.ceil(purchaseTotal / purchasePageSize));
  document.getElementById('purchase-page-info').textContent = `第 ${purchasePage} / ${totalPages} 页，共 ${purchaseTotal} 条`;
  document.getElementById('purchase-prev').disabled = purchasePage <= 1;
  document.getElementById('purchase-next').disabled = purchasePage >= totalPages;
  tbody.querySelectorAll('[data-pur-check]').forEach((cb) => cb.addEventListener('change', () => {
    const id = Number(cb.dataset.purCheck);
    cb.checked ? selectedPurchaseIds.add(id) : selectedPurchaseIds.delete(id);
    updatePurchaseCheckAll();
  }));
  tbody.querySelectorAll('[data-toggle]').forEach((btn) => btn.addEventListener('click', () => {
    const id = Number(btn.dataset.toggle);
    expandedPurchases.has(id) ? expandedPurchases.delete(id) : expandedPurchases.add(id);
    renderPurchases();
  }));
  tbody.querySelectorAll('[data-collapse]').forEach((btn) => btn.addEventListener('click', () => {
    expandedPurchases.delete(Number(btn.dataset.collapse)); renderPurchases();
  }));
  tbody.querySelectorAll('[data-edit]').forEach((btn) => btn.addEventListener('click', () => editPurchase(Number(btn.dataset.edit))));
  tbody.querySelectorAll('[data-delete]').forEach((btn) => btn.addEventListener('click', () => deletePurchase(Number(btn.dataset.delete))));
  updatePurchaseCheckAll();
}
async function loadPurchases() {
  selectedPurchaseIds.clear();
  const keyword = document.getElementById('purchase-search').value.trim();
  try {
    const res = await invoke('list_purchases', { filter: { keyword, page: purchasePage, page_size: purchasePageSize } });
    purchaseCache = res.items || []; purchaseTotal = res.total || 0; renderPurchases();
  } catch (e) { alert('加载进货列表失败：' + e); }
}
async function batchUpdatePurchases() {
  if (!selectedPurchaseIds.size) { alert('请先勾选记录'); return; }
  try { await invoke('batch_update_purchases', { input: { ids: [...selectedPurchaseIds], paid: '是' } }); await loadPurchases(); }
  catch (e) { alert('批量更新失败：' + e); }
}
function initPurchaseEvents() {
  document.getElementById('purchase-add-row').addEventListener('click', () => addPurchaseRow());
  document.getElementById('purchase-discount').addEventListener('input', recalcPurchaseTotals);
  document.getElementById('purchase-save').addEventListener('click', savePurchase);
  document.getElementById('purchase-cancel-edit').addEventListener('click', resetPurchaseForm);
  document.getElementById('purchase-search-btn').addEventListener('click', () => { purchasePage = 1; loadPurchases(); });
  document.getElementById('purchase-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { purchasePage = 1; loadPurchases(); } });
  document.getElementById('purchase-expand-all').addEventListener('click', () => { purchaseCache.forEach((d) => expandedPurchases.add(d.id)); renderPurchases(); });
  document.getElementById('purchase-collapse-all').addEventListener('click', () => { expandedPurchases.clear(); renderPurchases(); });
  document.getElementById('purchase-batch-paid').addEventListener('click', batchUpdatePurchases);
  document.getElementById('purchase-check-all').addEventListener('change', (e) => {
    purchaseCache.forEach((r) => e.target.checked ? selectedPurchaseIds.add(r.id) : selectedPurchaseIds.delete(r.id));
    renderPurchases();
  });
  document.getElementById('purchase-prev').addEventListener('click', () => { if (purchasePage > 1) { purchasePage--; loadPurchases(); } });
  document.getElementById('purchase-next').addEventListener('click', () => { if (purchasePage < Math.max(1, Math.ceil(purchaseTotal / purchasePageSize))) { purchasePage++; loadPurchases(); } });
}

/* ========== 费用 ========== */
let editingExpenseId = null, expensePage = 1, expenseTotal = 0;
const expensePageSize = 20;
let expenseCache = [];
const DEFAULT_EXPENSE_TYPES = ['运费', '打包带', '辅料', '杂费'];

async function loadExpenseTypes() {
  let types = [];
  try { types = await invoke('list_expense_types'); } catch (e) { console.error(e); }
  const all = [...new Set([...DEFAULT_EXPENSE_TYPES, ...(types || [])])];
  document.getElementById('expense-type-list').innerHTML = all.map((t) => `<option value="${esc(t)}"></option>`).join('');
}
function resetExpenseForm() {
  editingExpenseId = null;
  document.getElementById('expense-date').value = todayStr();
  document.getElementById('expense-type').value = '';
  document.getElementById('expense-customer').value = '';
  document.getElementById('expense-amount').value = '0';
  document.getElementById('expense-remark').value = '';
  document.getElementById('expense-cancel-edit').style.display = 'none';
}
async function saveExpense() {
  const type = document.getElementById('expense-type').value.trim();
  if (!type) { alert('费用类型必填'); return; }
  const payload = {
    id: editingExpenseId,
    rec_date: document.getElementById('expense-date').value || todayStr(),
    expense_type: type,
    customer_code: document.getElementById('expense-customer').value.trim(),
    amount: round2(document.getElementById('expense-amount').value),
    remark: document.getElementById('expense-remark').value.trim(),
  };
  try { await invoke('save_expense', { input: payload }); alert('保存成功'); resetExpenseForm(); await loadExpenses(); await loadExpenseTypes(); }
  catch (e) { alert('保存失败：' + e); }
}
async function editExpense(id) {
  const rec = expenseCache.find((r) => r.id === id);
  if (!rec) return;
  editingExpenseId = rec.id;
  document.getElementById('expense-date').value = rec.rec_date;
  document.getElementById('expense-type').value = rec.expense_type;
  document.getElementById('expense-customer').value = rec.customer_code;
  document.getElementById('expense-amount').value = rec.amount;
  document.getElementById('expense-remark').value = rec.remark;
  document.getElementById('expense-cancel-edit').style.display = '';
  switchSubTab('panel-expense', 'entry');
}
async function deleteExpense(id) {
  if (!confirm('确认删除这条费用记录？')) return;
  try { await invoke('delete_expense', { id }); await loadExpenses(); }
  catch (e) { alert('删除失败：' + e); }
}
function renderExpenses() {
  const tbody = document.getElementById('expense-list-body');
  if (!expenseCache.length) tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">暂无费用记录</td></tr>';
  else {
    let html = '';
    expenseCache.forEach((rec) => {
      html += `<tr>
        <td>${esc(rec.rec_date)}</td><td>${esc(rec.expense_type)}</td><td>${esc(rec.customer_code)}</td>
        <td class="num-col">${Number(rec.amount || 0).toFixed(2)}</td><td>${esc(rec.remark)}</td>
        <td><button class="btn btn-primary btn-sm" data-exp-edit="${rec.id}">编辑</button>
          <button class="btn btn-danger btn-sm" data-exp-del="${rec.id}">删除</button></td></tr>`;
    });
    tbody.innerHTML = html;
  }
  const totalPages = Math.max(1, Math.ceil(expenseTotal / expensePageSize));
  document.getElementById('expense-page-info').textContent = `第 ${expensePage} / ${totalPages} 页，共 ${expenseTotal} 条`;
  document.getElementById('expense-prev').disabled = expensePage <= 1;
  document.getElementById('expense-next').disabled = expensePage >= totalPages;
  tbody.querySelectorAll('[data-exp-edit]').forEach((btn) => btn.addEventListener('click', () => editExpense(Number(btn.dataset.expEdit))));
  tbody.querySelectorAll('[data-exp-del]').forEach((btn) => btn.addEventListener('click', () => deleteExpense(Number(btn.dataset.expDel))));
}
async function loadExpenses() {
  const keyword = document.getElementById('expense-search').value.trim();
  try {
    const res = await invoke('list_expenses', { filter: { keyword, page: expensePage, page_size: expensePageSize } });
    expenseCache = res.items || []; expenseTotal = res.total || 0; renderExpenses();
  } catch (e) { alert('加载费用列表失败：' + e); }
}
function initExpenseEvents() {
  document.getElementById('expense-save').addEventListener('click', saveExpense);
  document.getElementById('expense-cancel-edit').addEventListener('click', resetExpenseForm);
  document.getElementById('expense-search-btn').addEventListener('click', () => { expensePage = 1; loadExpenses(); });
  document.getElementById('expense-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { expensePage = 1; loadExpenses(); } });
  document.getElementById('expense-prev').addEventListener('click', () => { if (expensePage > 1) { expensePage--; loadExpenses(); } });
  document.getElementById('expense-next').addEventListener('click', () => { if (expensePage < Math.max(1, Math.ceil(expenseTotal / expensePageSize))) { expensePage++; loadExpenses(); } });
}

/* ========== 启动 ========== */
async function init() {
  try {
    const info = await invoke('get_app_info');
    document.getElementById('data-dir-info').textContent = `数据目录：${info.data_dir}`;
  } catch (e) {
    document.getElementById('data-dir-info').textContent = `加载失败：${e}`;
  }
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`panel-${btn.dataset.tab}`)?.classList.add('active');
    });
  });
  document.querySelectorAll('.sub-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const parent = btn.closest('.tab-panel');
      if (!parent) return;
      switchSubTab(parent.id, btn.dataset.subtab);
    });
  });

  initSalesEvents(); resetSalesForm(); await loadSalesList();
  initInvoiceEvents(); resetInvoiceForm(); await loadInvoices();
  initPurchaseEvents(); resetPurchaseForm(); await loadPurchases();
  initExpenseEvents(); resetExpenseForm(); await loadExpenseTypes(); await loadExpenses();
}
window.addEventListener('DOMContentLoaded', init);
