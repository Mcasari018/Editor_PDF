/* ════════════════════════════════════════════════════════════════════════
   ui.js — Lógica de interfaz: menús, tema, toast, modales, zoom, sidebar
   ════════════════════════════════════════════════════════════════════════ */
window.UI = (() => {

  // ── Toast ────────────────────────────────────────────────────────────
  let _toastTimer = null;
  function toast(msg, duration = 2500) {
    const el = document.getElementById('toast');
    const msgEl = document.getElementById('toast-message');
    if (!el || !msgEl) return;
    clearTimeout(_toastTimer);
    msgEl.textContent = msg;
    el.style.display = 'block';
    _toastTimer = setTimeout(() => { el.style.display = 'none'; }, duration);
  }

  // ── Tema ─────────────────────────────────────────────────────────────
  let _isDark = true;
  function setTheme(dark) {
    _isDark = dark;
    const body = document.getElementById('app-body');
    body.classList.toggle('theme-dark', dark);
    body.classList.toggle('theme-light', !dark);
    document.getElementById('theme-icon-dark').style.display = dark ? 'block' : 'none';
    document.getElementById('theme-icon-light').style.display = dark ? 'none' : 'block';
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }
  function toggleTheme() { setTheme(!_isDark); }
  function loadTheme() {
    const saved = localStorage.getItem('theme');
    setTheme(saved !== 'light');
  }

  // ── Barra de título ──────────────────────────────────────────────────
  function setTitlebarText(txt) {
    const el = document.getElementById('titlebar-title');
    if (el) el.textContent = txt;
    if (window.electronAPI) window.electronAPI.setTitle(txt);
  }

  // ── Menús dropdown ───────────────────────────────────────────────────
  function initMenus() {
    const items = document.querySelectorAll('.menu-item');
    items.forEach(item => {
      const trigger = item.querySelector('span');
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = item.classList.contains('open');
        closeAllMenus();
        if (!isOpen) item.classList.add('open');
      });
    });
    document.addEventListener('click', closeAllMenus);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllMenus();
    });
  }
  function closeAllMenus() {
    document.querySelectorAll('.menu-item.open').forEach(m => m.classList.remove('open'));
  }

  // ── Sidebar ──────────────────────────────────────────────────────────
  let _sidebarVisible = true;
  function toggleSidebar() {
    _sidebarVisible = !_sidebarVisible;
    const sidebar = document.getElementById('sidebar');
    const resizer = document.getElementById('sidebar-resizer');
    sidebar.classList.toggle('collapsed', !_sidebarVisible);
    if (resizer) resizer.style.display = _sidebarVisible ? '' : 'none';
  }
  function isSidebarVisible() { return _sidebarVisible; }

  function initSidebarResizer() {
    const resizer = document.getElementById('sidebar-resizer');
    const sidebar = document.getElementById('sidebar');
    if (!resizer || !sidebar) return;
    let startX, startW;
    resizer.addEventListener('mousedown', (e) => {
      startX = e.clientX;
      startW = sidebar.offsetWidth;
      resizer.classList.add('resizing');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      const onMove = (ev) => {
        const newW = Math.min(
          Math.max(startW + ev.clientX - startX, 120),
          340
        );
        sidebar.style.width = newW + 'px';
        sidebar.style.minWidth = newW + 'px';
      };
      const onUp = () => {
        resizer.classList.remove('resizing');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  // ── Modales ──────────────────────────────────────────────────────────
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) { el.style.display = 'flex'; }
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) { el.style.display = 'none'; }
  }
  function initModals() {
    // Cerrar al clicar fuera
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.style.display = 'none';
      });
    });
    document.getElementById('close-shortcuts-modal')?.addEventListener('click', () => closeModal('modal-shortcuts'));
    document.getElementById('close-about-modal')?.addEventListener('click', () => closeModal('modal-about'));
  }

  // ── Status bar ───────────────────────────────────────────────────────
  function setStatusPage(current, total) {
    const el = document.getElementById('status-page');
    if (el) el.textContent = total > 0 ? `Página ${current} de ${total}` : 'Sin documento';
  }
  function setStatusTool(name) {
    const el = document.getElementById('status-tool');
    if (el) el.textContent = `Herramienta: ${name}`;
  }
  function setStatusFilename(name) {
    const el = document.getElementById('status-filename');
    if (el) el.textContent = name || '';
  }
  function setStatusModified(modified) {
    const el = document.getElementById('status-modified');
    if (el) el.textContent = modified ? '● Modificado' : '';
  }
  function setStatusZoom(pct) {
    const el = document.getElementById('status-zoom');
    if (el) el.textContent = Math.round(pct * 100) + '%';
  }

  // ── Zoom input sync ──────────────────────────────────────────────────
  function setZoomInputValue(pct) {
    const el = document.getElementById('zoom-input');
    if (el) el.value = Math.round(pct * 100) + '%';
  }

  // ── Page nav sync ────────────────────────────────────────────────────
  function setPageNavValues(current, total) {
    const inp = document.getElementById('page-input');
    const tot = document.getElementById('page-total');
    if (inp) inp.value = current;
    if (inp) inp.max = total;
    if (tot) tot.textContent = '/ ' + total;
    const prev = document.getElementById('tb-prev-page');
    const next = document.getElementById('tb-next-page');
    if (prev) prev.disabled = current <= 1;
    if (next) next.disabled = current >= total;
  }

  // ── PDF loaded / closed state ────────────────────────────────────────
  function setPdfLoaded(loaded) {
    const ids = ['tb-save','tb-zoom-in','tb-zoom-out','tb-zoom-fit',
                 'tb-prev-page','tb-next-page','tb-undo','tb-redo'];
    // Se controlan individualmente, pero habilitamos el save
    document.getElementById('tb-save').disabled = !loaded;

    document.getElementById('welcome-screen').style.display = loaded ? 'none' : 'flex';
    document.getElementById('pdf-container').style.display  = loaded ? 'flex' : 'none';
  }

  // ── Drag & drop ──────────────────────────────────────────────────────
  function initDragDrop(onDrop) {
    const body = document.body;
    let dragCount = 0;
    body.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCount++;
      body.classList.add('drag-over');
    });
    body.addEventListener('dragleave', () => {
      dragCount--;
      if (dragCount <= 0) { dragCount = 0; body.classList.remove('drag-over'); }
    });
    body.addEventListener('dragover', (e) => e.preventDefault());
    body.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCount = 0;
      body.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file && file.name.toLowerCase().endsWith('.pdf')) {
        onDrop(file.path);
      }
    });
  }

  // ── Window controls ──────────────────────────────────────────────────
  function initWindowControls() {
    document.getElementById('btn-minimize')?.addEventListener('click', () => window.electronAPI?.minimizeWindow());
    document.getElementById('btn-maximize')?.addEventListener('click', () => window.electronAPI?.maximizeWindow());
    document.getElementById('btn-close')?.addEventListener('click', () => window.electronAPI?.closeWindow());
    window.electronAPI?.onWindowStateChanged?.((state) => {
      const btn = document.getElementById('btn-maximize');
      if (!btn) return;
      btn.title = state === 'maximized' ? 'Restaurar' : 'Maximizar';
    });
  }

  return {
    toast,
    setTheme, toggleTheme, loadTheme,
    setTitlebarText,
    initMenus, closeAllMenus,
    toggleSidebar, isSidebarVisible, initSidebarResizer,
    openModal, closeModal, initModals,
    setStatusPage, setStatusTool, setStatusFilename, setStatusModified, setStatusZoom,
    setZoomInputValue, setPageNavValues,
    setPdfLoaded,
    initDragDrop,
    initWindowControls,
  };
})();
