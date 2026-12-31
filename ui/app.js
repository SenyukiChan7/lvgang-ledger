const { invoke } = window.__TAURI__.core;

async function init() {
  try {
    const info = await invoke('get_app_info');
    document.getElementById('data-dir-info').textContent = `数据目录：${info.data_dir}`;
  } catch (e) {
    console.error('get_app_info failed:', e);
    document.getElementById('data-dir-info').textContent = `加载失败：${e}`;
  }

  // 主标签切换
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const panel = document.getElementById(`panel-${btn.dataset.tab}`);
      if (panel) panel.classList.add('active');
    });
  });

  // 子标签切换
  document.querySelectorAll('.sub-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const parent = btn.closest('.tab-panel');
      if (!parent) return;
      parent.querySelectorAll('.sub-tab-btn').forEach((b) => b.classList.remove('active'));
      parent.querySelectorAll('.sub-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const moduleKey = parent.id.replace('panel-', '');
      const panel = document.getElementById(`${moduleKey}-${btn.dataset.subtab}`);
      if (panel) panel.classList.add('active');
    });
  });
}

window.addEventListener('DOMContentLoaded', init);