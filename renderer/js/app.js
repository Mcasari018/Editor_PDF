/* ════════════════════════════════════════════════════════════════════════
   app.js — Punto de entrada principal del renderer
   ════════════════════════════════════════════════════════════════════════ */

// ─── Estado de la aplicación ──────────────────────────────────────────────────
const AppState = {
  currentFilePath: null,
  isModified: false,
  pdfLoaded: false,
};

const _container = () => document.getElementById('pdf-container');

// ─── Exponer globalmente para llamadas cross-módulo ───────────────────────────
window.App = {
  markModified,
  rerender,
};

// ─── Inicialización ───────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);

function init() {
  UI.loadTheme();
  UI.initMenus();
  UI.initModals();
  UI.initWindowControls();
  UI.initSidebarResizer();
  UI.setPdfLoaded(false);

  // Drag & drop — usa FileReader para leer el fichero directamente
  UI.initDragDrop(_openPdfFromDroppedPath);

  document.getElementById('btn-close-sidebar')
    ?.addEventListener('click', () => UI.toggleSidebar());

  _bindAllActions();
  _bindKeyboardShortcuts();
  _bindSliders();
}

// ─── Abrir PDF con diálogo ────────────────────────────────────────────────────
async function openPdf() {
  const result = await window.electronAPI.openPdf();
  if (!result) return;
  await _loadPdfData(result.data, result.filePath);
}

// Drag-and-drop: el evento drop nos da el File object con su path
async function _openPdfFromDroppedPath(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const arrayBuffer = e.target.result;
      const bytes = new Uint8Array(arrayBuffer);
      // Convertir a base64
      let binary = '';
      bytes.forEach(b => binary += String.fromCharCode(b));
      const base64 = btoa(binary);
      await _loadPdfData(base64, file.path || file.name);
      resolve();
    };
    reader.readAsArrayBuffer(file);
  });
}

// ─── Cargar datos de PDF (base64) ─────────────────────────────────────────────
async function _loadPdfData(base64Data, filePath) {
  const container = _container();
  try {
    UI.toast('Cargando PDF…', 1500);

    const totalPages = await PdfRenderer.loadPdf(base64Data);
    const bytes = _base64ToBytes(base64Data);
    PdfExporter.setPdfBytes(bytes);

    AppState.currentFilePath = filePath;
    AppState.isModified = false;
    AppState.pdfLoaded = true;
    AnnotationLayer.reset();
    History.reset();

    UI.setPdfLoaded(true);
    const filename = _basename(filePath);
    UI.setTitlebarText(`${filename} — PDF Editor`);
    UI.setStatusFilename(filename);
    UI.setStatusModified(false);
    UI.setPageNavValues(1, totalPages);
    UI.setZoomInputValue(PdfRenderer.getScale());
    UI.setStatusZoom(PdfRenderer.getScale());
    UI.setStatusPage(1, totalPages);

    await PdfRenderer.renderAllPages(container);
    _attachToolsToAllPages(totalPages);

    await PageManager.buildThumbnails(totalPages, 1, (page) => {
      PdfRenderer.goToPage(page);
    });

    PdfRenderer.setOnPageChange((page, total) => {
      UI.setPageNavValues(page, total);
      UI.setStatusPage(page, total);
      PageManager.setActiveThumbnail(page);
    });

    UI.toast(`✓ PDF cargado · ${totalPages} página${totalPages !== 1 ? 's' : ''}`, 2200);
  } catch (err) {
    console.error('Error al cargar PDF:', err);
    UI.toast('❌ Error al cargar el PDF: ' + (err.message || err), 4000);
  }
}

function _attachToolsToAllPages(total) {
  for (let i = 1; i <= total; i++) {
    const canvas = document.getElementById(`annot-canvas-${i}`);
    if (canvas) Tools.attachToPage(i, canvas);
  }
}

// ─── Guardar ──────────────────────────────────────────────────────────────────
async function savePdf() {
  if (!AppState.pdfLoaded) return;
  try {
    UI.toast('Guardando…', 1000);
    const bytes  = await PdfExporter.buildPdfWithAnnotations();
    const base64 = PdfExporter.bytesToBase64(bytes);

    if (AppState.currentFilePath) {
      const result = await window.electronAPI.savePdf(AppState.currentFilePath, base64);
      if (result.success) {
        PdfExporter.setPdfBytes(bytes);
        AppState.isModified = false;
        AnnotationLayer.reset();
        History.reset();
        UI.setStatusModified(false);
        await _reloadFromBytes(bytes);
        UI.toast('✓ Guardado correctamente', 2200);
      } else {
        UI.toast('❌ Error al guardar: ' + (result.error || ''), 3500);
      }
    } else {
      await saveAsPdf();
    }
  } catch (err) {
    console.error('Error al guardar:', err);
    UI.toast('❌ ' + err.message, 3500);
  }
}

async function saveAsPdf() {
  if (!AppState.pdfLoaded) return;
  try {
    const bytes   = await PdfExporter.buildPdfWithAnnotations();
    const base64  = PdfExporter.bytesToBase64(bytes);
    const defName = _basename(AppState.currentFilePath) || 'documento.pdf';
    const result  = await window.electronAPI.saveAsPdf(base64, defName);
    if (result.success) {
      AppState.currentFilePath = result.filePath;
      AppState.isModified = false;
      PdfExporter.setPdfBytes(bytes);
      AnnotationLayer.reset();
      History.reset();
      const filename = _basename(result.filePath);
      UI.setTitlebarText(`${filename} — PDF Editor`);
      UI.setStatusFilename(filename);
      UI.setStatusModified(false);
      await _reloadFromBytes(bytes);
      UI.toast('✓ Guardado como: ' + filename, 2500);
    }
  } catch (err) {
    UI.toast('❌ ' + err.message, 3500);
  }
}

async function _reloadFromBytes(bytes) {
  const container = _container();
  const b64 = PdfExporter.bytesToBase64(bytes);
  const total = await PdfRenderer.loadPdf(b64);
  PdfExporter.setPdfBytes(bytes);
  await PdfRenderer.renderAllPages(container);
  _attachToolsToAllPages(total);
  await PageManager.buildThumbnails(total, PdfRenderer.getCurrentPage(), (page) => {
    PdfRenderer.goToPage(page);
  });
  UI.setPageNavValues(PdfRenderer.getCurrentPage(), total);
  UI.setStatusPage(PdfRenderer.getCurrentPage(), total);
}

// ─── Rerender global ──────────────────────────────────────────────────────────
async function rerender() {
  if (!AppState.pdfLoaded) return;
  const bytes = PdfExporter.getPdfBytes();
  if (!bytes) return;
  await _reloadFromBytes(bytes);
  markModified();
}

function markModified() {
  if (!AppState.isModified) {
    AppState.isModified = true;
    UI.setStatusModified(true);
  }
}

// ─── Zoom ─────────────────────────────────────────────────────────────────────
async function _doZoom(action) {
  const container = _container();
  let s;
  switch (action) {
    case 'in':       s = await PdfRenderer.zoomIn(container); break;
    case 'out':      s = await PdfRenderer.zoomOut(container); break;
    case 'width':    s = await PdfRenderer.zoomFitWidth(container); break;
    case 'page':     s = await PdfRenderer.zoomFitPage(container); break;
    case '100':      s = await PdfRenderer.setZoom(1.0, container); break;
    default:         s = PdfRenderer.getScale();
  }
  _attachToolsToAllPages(PdfRenderer.getPageCount());
  UI.setZoomInputValue(s);
  UI.setStatusZoom(s);
}

// ─── Undo / Redo ──────────────────────────────────────────────────────────────
function doUndo() {
  const snap = History.undo();
  if (snap) { AnnotationLayer.restoreSnapshot(snap); markModified(); }
}
function doRedo() {
  const snap = History.redo();
  if (snap) { AnnotationLayer.restoreSnapshot(snap); markModified(); }
}

// ─── Operaciones de página ────────────────────────────────────────────────────
async function doDeletePage() {
  if (!AppState.pdfLoaded) return;
  const page  = PdfRenderer.getCurrentPage();
  const total = PdfRenderer.getPageCount();
  if (total <= 1) { UI.toast('No se puede eliminar la única página', 2500); return; }
  if (!confirm(`¿Eliminar la página ${page}? Esta acción no se puede deshacer.`)) return;
  await PdfExporter.deletePage(page);
  await rerender();
  UI.toast(`Página ${page} eliminada`);
}

async function doInsertBlankPage() {
  if (!AppState.pdfLoaded) return;
  const page = PdfRenderer.getCurrentPage();
  await PdfExporter.insertBlankPage(page);
  await rerender();
  UI.toast(`Página en blanco insertada tras la página ${page}`);
}

async function doRotateCW()  { if (AppState.pdfLoaded) { PdfRenderer.rotateCurrentPage(90,  _container()); markModified(); } }
async function doRotateCCW() { if (AppState.pdfLoaded) { PdfRenderer.rotateCurrentPage(-90, _container()); markModified(); } }

async function doMergePdf() {
  if (!AppState.pdfLoaded) return;
  const result = await window.electronAPI.openPdfMerge();
  if (!result) return;
  UI.toast('Fusionando…', 1500);
  await PdfExporter.mergePdf(result.data);
  await rerender();
  UI.toast('✓ PDFs fusionados', 2500);
}

async function doExtractPage() {
  if (!AppState.pdfLoaded) return;
  const page = PdfRenderer.getCurrentPage();
  const b64  = await PdfExporter.extractPage(page);
  if (!b64) return;
  const result = await window.electronAPI.saveAsPdf(b64, `pagina-${page}.pdf`);
  if (result.success) UI.toast(`✓ Página ${page} exportada`, 2500);
}

async function doExportImage() {
  if (!AppState.pdfLoaded) return;
  const page   = PdfRenderer.getCurrentPage();
  const dataUrl = PdfRenderer.exportPageAsImage(page);
  if (!dataUrl) return;
  const result = await window.electronAPI.exportImage(dataUrl, `pagina-${page}.png`);
  if (result.success) UI.toast(`✓ Imagen exportada`, 2500);
}

function doClosePdf() {
  if (AppState.isModified && !confirm('Hay cambios sin guardar. ¿Cerrar igualmente?')) return;
  PdfRenderer.reset();
  AnnotationLayer.reset();
  History.reset();
  PdfExporter.setPdfBytes(null);
  AppState.currentFilePath = null;
  AppState.isModified = false;
  AppState.pdfLoaded  = false;
  UI.setPdfLoaded(false);
  UI.setTitlebarText('PDF Editor');
  UI.setStatusFilename('');
  UI.setStatusModified(false);
  UI.setStatusPage(0, 0);
  UI.setPageNavValues(1, 1);
  _container().innerHTML = '';
  document.getElementById('thumbnails-container').innerHTML =
    '<div class="no-pdf-msg">Abre un PDF para ver las páginas aquí</div>';
}

// ─── Dispatcher central ───────────────────────────────────────────────────────
async function dispatch(action) {
  switch (action) {
    case 'open':               return openPdf();
    case 'save':               return savePdf();
    case 'saveas':             return saveAsPdf();
    case 'export-image':       return doExportImage();
    case 'close-pdf':          return doClosePdf();
    case 'undo':               return doUndo();
    case 'redo':               return doRedo();
    case 'delete-selection':   {
      AnnotationLayer.deleteSelected(PdfRenderer.getCurrentPage());
      markModified(); return;
    }
    case 'copy-selection':     return AnnotationLayer.copySelected(PdfRenderer.getCurrentPage());
    case 'paste-selection':    { 
      AnnotationLayer.pasteCopied(PdfRenderer.getCurrentPage()); 
      markModified(); return; 
    }
    case 'tool-select':        return Tools.setActiveTool('select');
    case 'tool-text':          return Tools.setActiveTool('text');
    case 'tool-highlight':     return Tools.setActiveTool('highlight');
    case 'tool-pen':           return Tools.setActiveTool('pen');
    case 'tool-shapes':        return Tools.setActiveTool('shapes');
    case 'tool-redact':        return Tools.setActiveTool('redact');
    case 'tool-image':         return Tools.setActiveTool('image');
    case 'zoom-in':            return _doZoom('in');
    case 'zoom-out':           return _doZoom('out');
    case 'zoom-fit-width':     return _doZoom('width');
    case 'zoom-fit-page':      return _doZoom('page');
    case 'zoom-100':           return _doZoom('100');
    case 'prev-page':          return PdfRenderer.prevPage();
    case 'next-page':          return PdfRenderer.nextPage();
    case 'rotate-cw':          return doRotateCW();
    case 'rotate-ccw':         return doRotateCCW();
    case 'delete-page':        return doDeletePage();
    case 'insert-blank-page':  return doInsertBlankPage();
    case 'extract-page':       return doExtractPage();
    case 'merge-pdf':          return doMergePdf();
    case 'toggle-thumbnails':  return UI.toggleSidebar();
    case 'toggle-theme':       return UI.toggleTheme();
    case 'shortcuts':          return UI.openModal('modal-shortcuts');
    case 'about':              return UI.openModal('modal-about');
  }
}

// ─── Bindings ─────────────────────────────────────────────────────────────────
function _bindAllActions() {
  // Botones con data-action
  document.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      UI.closeAllMenus();
      dispatch(el.dataset.action);
    });
  });

  // Selector de forma
  document.querySelectorAll('[data-shape]').forEach(btn => {
    btn.addEventListener('click', () => Tools.setActiveShape(btn.dataset.shape));
  });

  // Toggle color de relleno
  const fillEnable = document.getElementById('shape-fill-enable');
  const fillColor  = document.getElementById('shape-fill-color');
  if (fillEnable && fillColor) {
    fillEnable.addEventListener('change', () => {
      fillColor.disabled = !fillEnable.checked;
      fillColor.style.opacity = fillEnable.checked ? '1' : '0.5';
      if (fillEnable.checked) {
        // Al activarlo, coger automáticamente el color actual del borde/lápiz
        const borderCol = document.getElementById('draw-color');
        if (borderCol) fillColor.value = borderCol.value;
      }
    });
  }

  // Eyedropper (Pipeta)
  const btnEyedropper = document.getElementById('btn-eyedropper');
  if (btnEyedropper) {
    btnEyedropper.addEventListener('click', async () => {
      if (!window.EyeDropper) {
        UI.toast('❌ La herramienta pipeta no está soportada en esta versión.', 3000);
        return;
      }
      try {
        const eyeDropper = new EyeDropper();
        const result = await eyeDropper.open();
        // Aplicar el color recogido
        document.getElementById('draw-color').value = result.sRGBHex;
        const textCol = document.getElementById('text-color');
        if (textCol) {
          textCol.value = result.sRGBHex;
          // Disparar evento input para actualizar el icono
          textCol.dispatchEvent(new Event('input', { bubbles: true }));
        }
        // Activar lápiz para poder empezar a cubrir ("borrar")
        Tools.setActiveTool('pen');
        UI.toast('✓ Color copiado. Usa el lápiz para tapar el fondo.', 2500);
      } catch (e) {
        // Usuario canceló la selección de color
      }
    });
  }

  // Zoom input (Enter o blur)
  const zoomInput = document.getElementById('zoom-input');
  if (zoomInput) {
    const applyZoom = async () => {
      const val = parseFloat(zoomInput.value.replace('%', ''));
      if (!isNaN(val) && val > 0) {
        const s = await PdfRenderer.setZoom(val / 100, _container());
        _attachToolsToAllPages(PdfRenderer.getPageCount());
        UI.setZoomInputValue(s);
        UI.setStatusZoom(s);
      }
    };
    zoomInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { applyZoom(); zoomInput.blur(); } });
    zoomInput.addEventListener('focus', () => zoomInput.select());
  }

  // Página input
  const pageInput = document.getElementById('page-input');
  if (pageInput) {
    pageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = parseInt(pageInput.value);
        if (!isNaN(val)) {
          const pg = PdfRenderer.goToPage(val);
          UI.setPageNavValues(pg, PdfRenderer.getPageCount());
        }
        pageInput.blur();
      }
    });
    pageInput.addEventListener('focus', () => pageInput.select());
  }
}

function _bindKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA';

    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); dispatch('open'); return; }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's')  { e.preventDefault(); dispatch('saveas'); return; }
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); dispatch('save'); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch('undo'); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); dispatch('redo'); return; }
    if (e.ctrlKey && (e.key === '+' || e.key === '=')) { e.preventDefault(); dispatch('zoom-in'); return; }
    if (e.ctrlKey && e.key === '-') { e.preventDefault(); dispatch('zoom-out'); return; }
    if (e.ctrlKey && e.key === '0') { e.preventDefault(); dispatch('zoom-100'); return; }

    if (isInput) return;

    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); dispatch('copy-selection'); return; }
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'v') { e.preventDefault(); dispatch('paste-selection'); return; }

    if (e.key === 'F1')  { e.preventDefault(); dispatch('shortcuts'); return; }
    if (e.key === 'F9')  { e.preventDefault(); dispatch('toggle-thumbnails'); return; }
    if (e.key === 'Escape') { Tools.setActiveTool('select'); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { dispatch('delete-selection'); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { PdfRenderer.nextPage(); return; }
    if (e.key === 'ArrowLeft'  || e.key === 'PageUp')   { PdfRenderer.prevPage(); return; }

    if (!e.ctrlKey && !e.altKey && !e.shiftKey) {
      switch (e.key.toLowerCase()) {
        case 's': Tools.setActiveTool('select');    return;
        case 't': Tools.setActiveTool('text');      return;
        case 'h': Tools.setActiveTool('highlight'); return;
        case 'p': Tools.setActiveTool('pen');       return;
        case 'f': Tools.setActiveTool('shapes');    return;
        case 'r': Tools.setActiveTool('redact');    return;
        case 'i': Tools.setActiveTool('image');     return;
      }
    }
  });

  // Ctrl+Rueda = zoom
  document.getElementById('viewer-area')?.addEventListener('wheel', async (e) => {
    if (!e.ctrlKey || !AppState.pdfLoaded) return;
    e.preventDefault();
    await _doZoom(e.deltaY < 0 ? 'in' : 'out');
  }, { passive: false });
}

function _bindSliders() {
  const size    = document.getElementById('draw-size');
  const sizeVal = document.getElementById('draw-size-val');
  if (size && sizeVal) size.addEventListener('input', () => { sizeVal.textContent = size.value; });

  const opa    = document.getElementById('draw-opacity');
  const opaVal = document.getElementById('draw-opacity-val');
  if (opa && opaVal) opa.addEventListener('input', () => { opaVal.textContent = opa.value + '%'; });
}

// ─── Drag-drop override (recibe File object del browser) ──────────────────────
// Sobreescribir el initDragDrop para usar FileReader
(function patchDragDrop() {
  const body = document.body;
  let dragCount = 0;
  body.addEventListener('dragenter', (e) => {
    e.preventDefault();
    if (++dragCount > 0) body.classList.add('drag-over');
  });
  body.addEventListener('dragleave', () => {
    if (--dragCount <= 0) { dragCount = 0; body.classList.remove('drag-over'); }
  });
  body.addEventListener('dragover', (e) => e.preventDefault());
  body.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCount = 0;
    body.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file && file.name.toLowerCase().endsWith('.pdf')) {
      _openPdfFromDroppedPath(file);
    }
  });
})();

// ─── Utilidades ───────────────────────────────────────────────────────────────
function _base64ToBytes(b64) {
  const bin   = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function _basename(filePath) {
  if (!filePath) return '';
  return filePath.split(/[\\/]/).pop();
}
