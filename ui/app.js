const { invoke } = window.__TAURI__.core;

let editingSalesId = null;
let salesPage = 1;
const salesPageSize = 20;
let salesTotal = 0;
const expandedSales = new Set();
let salesCache = [];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addSalesRow(item = {}) {
  const tbody = document.getElementById('sales-items-body');
  const tr = document.createElement('tr');
  tr.dataset.manual = item.manual ? '1' : '0';
  tr.innerHTML = `
    <td><input class="cell-input" data-field="name" value="${esc(item.name || '')}" /></td>
    <td><input class="cell-input" data-field="spec" value="${esc(item.spec || '')}" /></td>
    <td><input class="cell-input" data-field="unit" value="${esc(item.unit || '')}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="qty" value="${item.qty ?? 0}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="price" value="${item.price ?? 0}" /></td>
    <td><input class="cell-input num-input" type="number" step="0.01" data-field="amount" value="${item.amount ?? 0}" /></td>
    <td><input class="cell-input" data-field="remark" value="${esc(item.remark || '')}" /></td>
    <td><button class="btn btn-danger btn-sm" data-del-row>删</button></td>
  `;
  const qtyEl = tr.querySelector('[data-field="qty"]');
  const priceEl = tr.querySelector('[data-field="price"]');
  const amountEl = tr.querySelector('[data-field="amount"]');

  const recalcRow = () => {
    const amt = round2((Number(qtyEl.value) || 0) * (Number(priceEl.value) || 0));
    amountEl.value = amt;
    tr.dataset.manual = '0';
    recalcSalesTotals();
  };
  qtyEl.addEventListener('input', recalcRow);
  priceEl.addEventListener('input', recalcRow);
  amountEl.addEventListener('input', () => {
    tr.dataset.manual = '1';
    recalcSalesTotals();
  });
  tr.querySelector('[data-del-row]').addEventListener('click', () => {
    tr.remove();
    recalcSalesTotals();
  });

  tbody.appendChild(tr);
  recalcSalesTotals();
}

function recalcSalesTotals() {
  let total = 0;
  document.querySelectorAll('#sales-items-body tr').forEach((tr) => {
    total += Number(tr.querySelector('[data-field="amount"]').value) || 0;
  });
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
    const name = get('name').trim();
    const spec = get('spec').trim();
    const unit = get('unit').trim();
    const qty = round2(get('qty'));
    const price = round2(get('price'));
    const amount = round2(get('amount'));
    const remark = get('remark').trim();
    if (!name && !spec && !unit && !qty && !price && !amount && !remark) return;
    items.push({ name, spec, unit, qty, price, amount, remark });
  });
  return items;
}

async function saveSales() {
  const customer = document.getElementById('sales-customer').value.trim();
  if (!customer) {
    alert('客户代号必填');
    return;
  }
  const items = collectSalesItems();
  if (!items.length) {
    alert('请至少填写一条明细');
    return;
  }
  const payload = {
    id: editingSalesId,
    doc_date: document.getElementById('sales-date').value || todayStr(),
    customer_code: customer,
    ship_note: document.getElementById('sales-ship-note').value.trim(),
    remark: document.getElementById('sales-remark').value.trim(),
    items,
    discount: round2(document.getElementById('sales-discount').value),
  };
  try {
    await invoke('save_sales', { input: payload });
    alert('保存成功');
    resetSalesForm();
    await loadSalesList();
  } catch (e) {
    alert('保存失败：' + e);
  }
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
    // 切到开单页
    document.querySelector('.sub-tab-btn[data-subtab="entry"]')?.click();
  } catch (e) {
    alert('加载单据失败：' + e);
  }
}

async function deleteSales(id) {
  if (!confirm('确认删除这张销售单据？')) return;
  try {
    await invoke('delete_sales', { id });
    expandedSales.delete(id);
    await loadSalesList();
  } catch (e) {
    alert('删除失败：' + e);
  }
}

function renderSalesExpandCard(doc) {
  const rows = (doc.items || []).map((it) => `
    <tr>
      <td>${esc(it.name)}</td>
      <td>${esc(it.spec)}</td>
      <td>${esc(it.unit)}</td>
      <td class="num-col">${Number(it.qty || 0)}</td>
      <td class="num-col">${Number(it.price || 0).toFixed(2)}</td>
      <td class="num-col">${Number(it.amount || 0).toFixed(2)}</td>
      <td>${esc(it.remark)}</td>
    </tr>
  `).join('');
  const showDiscount = Number(doc.discount || 0) !== 0;
  return `
    <tr class="expand-row" data-expand-for="${doc.id}">
      <td colspan="8">
        <div class="doc-card">
          <div class="doc-card-head">
            <strong>销售清单</strong>
            <span>日期：${esc(doc.doc_date)}</span>
            <span>客户代号：${esc(doc.customer_code)}</span>
            <span>发货备注：${esc(doc.ship_note)}</span>
          </div>
          <table class="grid-table inner-table">
            <thead>
              <tr>
                <th>名称</th><th>规格</th><th>单位</th>
                <th class="num-col">数量</th><th class="num-col">单价</th>
                <th class="num-col">金额</th><th>备注</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="doc-card-foot">
            <span>明细合计：<strong>${Number(doc.items_total || 0).toFixed(2)}</strong></span>
            ${showDiscount ? `<span>整单抹零：<strong>${Number(doc.discount).toFixed(2)}</strong></span>
              <span>应收金额：<strong>${Number(doc.receivable || 0).toFixed(2)}</strong></span>` : ''}
          </div>
          <div class="toolbar">
            <button class="btn btn-primary btn-sm" data-edit="${doc.id}">编辑此单</button>
            <button class="btn btn-secondary btn-sm" data-collapse="${doc.id}">收起</button>
          </div>
        </div>
      </td>
    </tr>
  `;
}

function renderSalesList() {
  const tbody = document.getElementById('sales-list-body');
  if (!salesCache.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">暂无单据</td></tr>';
  } else {
    let html = '';
    salesCache.forEach((doc) => {
      const isExpanded = expandedSales.has(doc.id);
      html += `
        <tr data-doc-row="${doc.id}">
          <td>${esc(doc.doc_date)}</td>
          <td>${esc(doc.customer_code)}</td>
          <td>${esc(doc.ship_note)}</td>
          <td class="num-col">${Number(doc.items_total || 0).toFixed(2)}</td>
          <td class="num-col">${Number(doc.discount || 0).toFixed(2)}</td>
          <td class="num-col">${Number(doc.receivable || 0).toFixed(2)}</td>
          <td class="num-col">${(doc.items || []).length}</td>
          <td>
            <button class="btn btn-secondary btn-sm" data-toggle="${doc.id}">${isExpanded ? '收起' : '展开'}</button>
            <button class="btn btn-primary btn-sm" data-edit="${doc.id}">编辑</button>
            <button class="btn btn-danger btn-sm" data-delete="${doc.id}">删除</button>
          </td>
        </tr>
      `;
      if (isExpanded) html += renderSalesExpandCard(doc);
    });
    tbody.innerHTML = html;
  }

  const totalPages = Math.max(1, Math.ceil(salesTotal / salesPageSize));
  document.getElementById('sales-page-info').textContent = `第 ${salesPage} / ${totalPages} 页，共 ${salesTotal} 条`;
  document.getElementById('sales-prev').disabled = salesPage <= 1;
  document.getElementById('sales-next').disabled = salesPage >= totalPages;

  tbody.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.toggle);
      if (expandedSales.has(id)) expandedSales.delete(id);
      else expandedSales.add(id);
      renderSalesList();
    });
  });
  tbody.querySelectorAll('[data-collapse]').forEach((btn) => {
    btn.addEventListener('click', () => {
      expandedSales.delete(Number(btn.dataset.collapse));
      renderSalesList();
    });
  });
  tbody.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => editSales(Number(btn.dataset.edit)));
  });
  tbody.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => deleteSales(Number(btn.dataset.delete)));
  });
}

async function loadSalesList() {
  const keyword = document.getElementById('sales-search').value.trim();
  try {
    const res = await invoke('list_sales', {
      filter: { keyword, page: salesPage, page_size: salesPageSize },
    });
    salesCache = res.items || [];
    salesTotal = res.total || 0;
    renderSalesList();
  } catch (e) {
    console.error(e);
    alert('加载销售列表失败：' + e);
  }
}

function initSalesEvents() {
  document.getElementById('sales-add-row').addEventListener('click', () => addSalesRow());
  document.getElementById('sales-discount').addEventListener('input', recalcSalesTotals);
  document.getElementById('sales-save').addEventListener('click', saveSales);
  document.getElementById('sales-cancel-edit').addEventListener('click', resetSalesForm);

  document.getElementById('sales-search-btn').addEventListener('click', () => {
    salesPage = 1;
    loadSalesList();
  });
  document.getElementById('sales-search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      salesPage = 1;
      loadSalesList();
    }
  });
  document.getElementById('sales-expand-all').addEventListener('click', () => {
    salesCache.forEach((d) => expandedSales.add(d.id));
    renderSalesList();
  });
  document.getElementById('sales-collapse-all').addEventListener('click', () => {
    expandedSales.clear();
    renderSalesList();
  });
  document.getElementById('sales-prev').addEventListener('click', () => {
    if (salesPage > 1) {
      salesPage--;
      loadSalesList();
    }
  });
  document.getElementById('sales-next').addEventListener('click', () => {
    const totalPages = Math.max(1, Math.ceil(salesTotal / salesPageSize));
    if (salesPage < totalPages) {
      salesPage++;
      loadSalesList();
    }
  });
}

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
      parent.querySelectorAll('.sub-tab-btn').forEach((b) => b.classList.remove('active'));
      parent.querySelectorAll('.sub-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const moduleKey = parent.id.replace('panel-', '');
      document.getElementById(`${moduleKey}-${btn.dataset.subtab}`)?.classList.add('active');
    });
  });

  initSalesEvents();
  resetSalesForm();
  await loadSalesList();
}

window.addEventListener('DOMContentLoaded', init);
