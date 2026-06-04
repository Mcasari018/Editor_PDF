/* ════════════════════════════════════════════════════════════════════════
   pageManager.js — Gestión de páginas: miniaturas, rotar, eliminar,
                    reordenar (drag), insertar en blanco, fusionar PDFs
   ════════════════════════════════════════════════════════════════════════ */
window.PageManager = (() => {

  let _dragSrcIndex = null;

  // ── Construir panel de miniaturas ────────────────────────────────────
  async function buildThumbnails(totalPages, currentPage, onSelect) {
    const container = document.getElementById('thumbnails-container');
    if (!container) return;
    container.innerHTML = '';

    const THUMB_SCALE = 0.14;

    for (let i = 1; i <= totalPages; i++) {
      const item = document.createElement('div');
      item.className = 'thumbnail-item' + (i === currentPage ? ' active' : '');
      item.id = `thumb-${i}`;
      item.dataset.page = i;
      item.draggable = true;

      const canvas = document.createElement('canvas');
      canvas.className = 'thumbnail-canvas';

      const label = document.createElement('div');
      label.className = 'thumbnail-label';
      label.textContent = i;

      item.appendChild(canvas);
      item.appendChild(label);
      container.appendChild(item);

      // Renderizar miniatura asíncrono
      window.PdfRenderer.renderThumbnail(i, canvas, THUMB_SCALE);

      // Click → ir a página
      item.addEventListener('click', () => {
        setActiveThumbnail(i);
        if (onSelect) onSelect(i);
      });

      // Drag-and-drop para reordenar
      _attachDragHandlers(item, i, onSelect);
    }
  }

  function _attachDragHandlers(item, pageNum, onSelect) {
    item.addEventListener('dragstart', (e) => {
      _dragSrcIndex = pageNum;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      document.querySelectorAll('.thumbnail-item').forEach(t => {
        t.classList.remove('drag-over');
      });
    });
    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      document.querySelectorAll('.thumbnail-item').forEach(t => t.classList.remove('drag-over'));
      item.classList.add('drag-over');
    });
    item.addEventListener('dragleave', () => {
      item.classList.remove('drag-over');
    });
    item.addEventListener('drop', async (e) => {
      e.preventDefault();
      item.classList.remove('drag-over');
      const targetPage = pageNum;
      if (_dragSrcIndex === null || _dragSrcIndex === targetPage) return;
      await _movePage(_dragSrcIndex, targetPage, onSelect);
      _dragSrcIndex = null;
    });
  }

  async function _movePage(fromPage, toPage, onSelect) {
    // Usar pdf-lib para reordenar físicamente las páginas
    // (a través del pdfExporter que tiene acceso a los bytes del PDF actual)
    if (window.PdfExporter) {
      await window.PdfExporter.movePage(fromPage, toPage);
      window.AnnotationLayer.movePage(fromPage, toPage);
      if (window.App) {
        await window.App.rerender();
        window.App.markModified();
      }
    }
  }

  function setActiveThumbnail(pageNum) {
    document.querySelectorAll('.thumbnail-item').forEach(item => {
      item.classList.toggle('active', parseInt(item.dataset.page) === pageNum);
    });
    // Hacer scroll del thumbnail hacia la vista
    const thumb = document.getElementById(`thumb-${pageNum}`);
    if (thumb) thumb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ── Actualizar una miniatura específica ───────────────────────────────
  async function updateThumbnail(pageNum) {
    const item = document.getElementById(`thumb-${pageNum}`);
    if (!item) return;
    const canvas = item.querySelector('canvas');
    if (canvas) await window.PdfRenderer.renderThumbnail(pageNum, canvas, 0.14);
  }

  return {
    buildThumbnails,
    setActiveThumbnail,
    updateThumbnail,
  };
})();
