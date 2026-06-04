/* ════════════════════════════════════════════════════════════════════════
   pdfRenderer.js — Renderizado de páginas con PDF.js
   ════════════════════════════════════════════════════════════════════════ */
window.PdfRenderer = (() => {
  let _pdfDoc = null;
  let _currentPage = 1;
  let _scale = 1.0;
  let _pageCount = 0;
  let _pageRotations = {}; // { pageIndex: degrees }
  let _renderedPages = new Set();
  let _renderTasks = {};
  let _onPageChange = null;

  const ZOOM_STEP = 0.15;
  const ZOOM_MIN  = 0.25;
  const ZOOM_MAX  = 4.0;

  // ── Inicializar PDF.js worker ────────────────────────────────────────
  function initWorker() {
    if (typeof pdfjsLib !== 'undefined') {
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        '../node_modules/pdfjs-dist/build/pdf.worker.mjs';
    }
  }

  // ── Cargar PDF desde ArrayBuffer / Uint8Array ────────────────────────
  async function loadPdf(data) {
    initWorker();
    // data puede ser ArrayBuffer o base64 string
    let src = data;
    if (typeof data === 'string') {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      src = { data: bytes };
    } else {
      src = { data: new Uint8Array(data) };
    }

    _pdfDoc = await pdfjsLib.getDocument(src).promise;
    _pageCount = _pdfDoc.numPages;
    _currentPage = 1;
    _renderedPages.clear();
    _renderTasks = {};
    _pageRotations = {};
    return _pageCount;
  }

  // ── Renderizar todas las páginas en el DOM ────────────────────────────
  async function renderAllPages(container) {
    if (!_pdfDoc) return;
    container.innerHTML = '';
    _renderedPages.clear();

    for (let i = 1; i <= _pageCount; i++) {
      await _renderPage(container, i);
    }

    // Scroll a la página actual
    scrollToPage(_currentPage);
  }

  async function _renderPage(container, pageNum) {
    const page = await _pdfDoc.getPage(pageNum);
    const rotation = (_pageRotations[pageNum] || 0);
    const viewport = page.getViewport({ scale: _scale, rotation });

    // Wrapper de la página
    const wrapper = document.createElement('div');
    wrapper.className = 'pdf-page-wrapper';
    wrapper.id = `page-wrapper-${pageNum}`;
    wrapper.dataset.page = pageNum;
    wrapper.style.width  = viewport.width + 'px';
    wrapper.style.height = viewport.height + 'px';

    // Canvas principal (PDF.js renderiza aquí)
    const canvas = document.createElement('canvas');
    canvas.className = 'pdf-canvas';
    canvas.width  = viewport.width;
    canvas.height = viewport.height;

    // Canvas de anotaciones (overlay)
    const annotCanvas = document.createElement('canvas');
    annotCanvas.className = 'annotation-canvas';
    annotCanvas.id = `annot-canvas-${pageNum}`;
    annotCanvas.width  = viewport.width;
    annotCanvas.height = viewport.height;

    wrapper.appendChild(canvas);
    wrapper.appendChild(annotCanvas);
    container.appendChild(wrapper);

    // Renderizar la página en el canvas
    const ctx = canvas.getContext('2d');
    const renderContext = { canvasContext: ctx, viewport };

    if (_renderTasks[pageNum]) {
      try { _renderTasks[pageNum].cancel(); } catch {}
    }
    const task = page.render(renderContext);
    _renderTasks[pageNum] = task;
    try {
      await task.promise;
      _renderedPages.add(pageNum);
    } catch (e) {
      if (e.name !== 'RenderingCancelledException') console.warn('Render error p' + pageNum, e);
    }

    // Observar visibilidad para resaltar página activa
    _observePage(wrapper, pageNum);

    return { wrapper, annotCanvas, viewport };
  }

  // ── IntersectionObserver para saber qué página está visible ──────────
  let _io = null;
  function _observePage(wrapper, pageNum) {
    if (!_io) {
      _io = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && entry.intersectionRatio > 0.3) {
            const pg = parseInt(entry.target.dataset.page);
            if (pg && pg !== _currentPage) {
              _currentPage = pg;
              _highlightActivePage();
              if (_onPageChange) _onPageChange(pg, _pageCount);
            }
          }
        });
      }, { root: document.getElementById('viewer-area'), threshold: 0.3 });
    }
    _io.observe(wrapper);
  }

  function _highlightActivePage() {
    document.querySelectorAll('.pdf-page-wrapper').forEach(w => {
      w.classList.toggle('page-active', parseInt(w.dataset.page) === _currentPage);
    });
  }

  // ── Navegar a una página ─────────────────────────────────────────────
  function scrollToPage(pageNum) {
    const el = document.getElementById(`page-wrapper-${pageNum}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      _currentPage = pageNum;
      _highlightActivePage();
    }
  }

  function goToPage(num) {
    const n = Math.max(1, Math.min(num, _pageCount));
    _currentPage = n;
    scrollToPage(n);
    return n;
  }

  function nextPage() { if (_currentPage < _pageCount) goToPage(_currentPage + 1); }
  function prevPage() { if (_currentPage > 1) goToPage(_currentPage - 1); }

  // ── Zoom ─────────────────────────────────────────────────────────────
  async function setZoom(scale, container) {
    _scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale));
    await renderAllPages(container);
    // Restaurar anotaciones
    if (window.AnnotationLayer) {
      window.AnnotationLayer.redrawAll(_scale);
    }
    return _scale;
  }

  async function zoomIn(container)  { return setZoom(_scale + ZOOM_STEP, container); }
  async function zoomOut(container) { return setZoom(_scale - ZOOM_STEP, container); }

  async function zoomFitWidth(container) {
    if (!_pdfDoc) return _scale;
    const page = await _pdfDoc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const area = document.getElementById('viewer-area');
    const availW = area.clientWidth - 48; // padding
    const newScale = availW / viewport.width;
    return setZoom(newScale, container);
  }

  async function zoomFitPage(container) {
    if (!_pdfDoc) return _scale;
    const page = await _pdfDoc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const area = document.getElementById('viewer-area');
    const scaleW = (area.clientWidth  - 48) / viewport.width;
    const scaleH = (area.clientHeight - 48) / viewport.height;
    return setZoom(Math.min(scaleW, scaleH), container);
  }

  // ── Rotación ─────────────────────────────────────────────────────────
  function rotateCurrentPage(delta, container) {
    const pg = _currentPage;
    _pageRotations[pg] = ((_pageRotations[pg] || 0) + delta + 360) % 360;
    _rerenderPage(container, pg);
  }

  async function _rerenderPage(container, pageNum) {
    const old = document.getElementById(`page-wrapper-${pageNum}`);
    if (!old) return;

    const page = await _pdfDoc.getPage(pageNum);
    const rotation = _pageRotations[pageNum] || 0;
    const viewport = page.getViewport({ scale: _scale, rotation });

    old.style.width  = viewport.width + 'px';
    old.style.height = viewport.height + 'px';

    const canvas = old.querySelector('.pdf-canvas');
    canvas.width  = viewport.width;
    canvas.height = viewport.height;

    const annotCanvas = old.querySelector('.annotation-canvas');
    annotCanvas.width  = viewport.width;
    annotCanvas.height = viewport.height;

    const ctx = canvas.getContext('2d');
    if (_renderTasks[pageNum]) {
      try { _renderTasks[pageNum].cancel(); } catch {}
    }
    const task = page.render({ canvasContext: ctx, viewport });
    _renderTasks[pageNum] = task;
    try { await task.promise; } catch {}

    if (window.AnnotationLayer) {
      window.AnnotationLayer.redrawPage(pageNum, _scale);
    }
  }

  // ── Generar thumbnails ───────────────────────────────────────────────
  async function renderThumbnail(pageNum, canvas, thumbScale = 0.15) {
    if (!_pdfDoc) return;
    const page = await _pdfDoc.getPage(pageNum);
    const rotation = _pageRotations[pageNum] || 0;
    const viewport = page.getViewport({ scale: thumbScale, rotation });
    canvas.width  = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    try { await page.render({ canvasContext: ctx, viewport }).promise; } catch {}
  }

  // ── Exportar página como imagen (PNG base64) ─────────────────────────
  function exportPageAsImage(pageNum) {
    const wrapper = document.getElementById(`page-wrapper-${pageNum}`);
    if (!wrapper) return null;
    // Combinar canvas PDF + anotaciones en un canvas temporal
    const pdfCanvas   = wrapper.querySelector('.pdf-canvas');
    const annotCanvas = wrapper.querySelector('.annotation-canvas');
    const tmp = document.createElement('canvas');
    tmp.width  = pdfCanvas.width;
    tmp.height = pdfCanvas.height;
    const ctx = tmp.getContext('2d');
    ctx.drawImage(pdfCanvas, 0, 0);
    if (annotCanvas) ctx.drawImage(annotCanvas, 0, 0);
    return tmp.toDataURL('image/png');
  }

  // ── Getters ──────────────────────────────────────────────────────────
  function getPageCount()   { return _pageCount; }
  function getCurrentPage() { return _currentPage; }
  function getScale()       { return _scale; }
  function getPdfDoc()      { return _pdfDoc; }
  function getRotations()   { return { ..._pageRotations }; }
  function setOnPageChange(cb) { _onPageChange = cb; }

  function reset() {
    _pdfDoc = null;
    _currentPage = 1;
    _scale = 1.0;
    _pageCount = 0;
    _pageRotations = {};
    _renderedPages.clear();
    _renderTasks = {};
    if (_io) { _io.disconnect(); _io = null; }
  }

  return {
    loadPdf, renderAllPages,
    goToPage, nextPage, prevPage, scrollToPage,
    setZoom, zoomIn, zoomOut, zoomFitWidth, zoomFitPage,
    rotateCurrentPage,
    renderThumbnail,
    exportPageAsImage,
    getPageCount, getCurrentPage, getScale, getPdfDoc, getRotations,
    setOnPageChange, reset,
    ZOOM_MIN, ZOOM_MAX,
  };
})();
