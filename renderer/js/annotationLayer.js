/* ════════════════════════════════════════════════════════════════════════
   annotationLayer.js — Gestión de anotaciones por página
   Cada anotación es un objeto JSON que se renderiza sobre el canvas overlay
   ════════════════════════════════════════════════════════════════════════ */
window.AnnotationLayer = (() => {

  // Estructura: { [pageNum]: [ ...annotation objects ] }
  let _annotations = {};
  let _selectedId = null;
  let _clipboardAnnot = null;
  let _idCounter = 0;

  function genId() { return ++_idCounter; }

  // ── API de anotaciones ───────────────────────────────────────────────

  function getAnnotations(pageNum) {
    return _annotations[pageNum] || [];
  }

  function addAnnotation(pageNum, annot) {
    if (!_annotations[pageNum]) _annotations[pageNum] = [];
    annot.id = genId();
    annot.page = pageNum;
    _annotations[pageNum].push(annot);
    redrawPage(pageNum, window.PdfRenderer.getScale());
    // Guardar snapshot para undo
    _saveSnapshot();
    return annot.id;
  }

  function updateAnnotation(pageNum, id, changes, saveSnapshot = true) {
    const list = _annotations[pageNum] || [];
    const idx = list.findIndex(a => a.id === id);
    if (idx >= 0) {
      Object.assign(list[idx], changes);
      redrawPage(pageNum, window.PdfRenderer.getScale());
      if (saveSnapshot) _saveSnapshot();
    }
  }

  function deleteAnnotation(pageNum, id) {
    if (!_annotations[pageNum]) return;
    _annotations[pageNum] = _annotations[pageNum].filter(a => a.id !== id);
    if (_selectedId === id) _selectedId = null;
    redrawPage(pageNum, window.PdfRenderer.getScale());
    _saveSnapshot();
  }

  function deleteSelected(pageNum) {
    if (_selectedId !== null) {
      deleteAnnotation(pageNum, _selectedId);
      _selectedId = null;
    }
  }

  function setSelected(id) { _selectedId = id; }
  function getSelected()   { return _selectedId; }

  function copySelected(pageNum) {
    if (_selectedId !== null) {
      const annot = (_annotations[pageNum] || []).find(a => a.id === _selectedId);
      if (annot) {
        _clipboardAnnot = JSON.parse(JSON.stringify(annot)); // Deep copy
      }
    }
  }

  function pasteCopied(pageNum) {
    if (_clipboardAnnot) {
      const newAnnot = JSON.parse(JSON.stringify(_clipboardAnnot));
      newAnnot.id = genId();
      newAnnot.page = pageNum;
      
      // Offset position slightly
      const offset = 10;
      if (newAnnot.x !== undefined) newAnnot.x += offset;
      if (newAnnot.y !== undefined) newAnnot.y += offset;
      if (newAnnot.x1 !== undefined) newAnnot.x1 += offset;
      if (newAnnot.y1 !== undefined) newAnnot.y1 += offset;
      if (newAnnot.x2 !== undefined) newAnnot.x2 += offset;
      if (newAnnot.y2 !== undefined) newAnnot.y2 += offset;
      if (newAnnot.points) {
         newAnnot.points = newAnnot.points.map(p => ({ x: p.x + offset, y: p.y + offset }));
      }

      if (!_annotations[pageNum]) _annotations[pageNum] = [];
      _annotations[pageNum].push(newAnnot);
      _selectedId = newAnnot.id;
      
      redrawPage(pageNum, window.PdfRenderer.getScale());
      _saveSnapshot();
      
      // Update clipboard offset for subsequent pastes
      if (_clipboardAnnot.x !== undefined) _clipboardAnnot.x += offset;
      if (_clipboardAnnot.y !== undefined) _clipboardAnnot.y += offset;
      if (_clipboardAnnot.x1 !== undefined) _clipboardAnnot.x1 += offset;
      if (_clipboardAnnot.y1 !== undefined) _clipboardAnnot.y1 += offset;
      if (_clipboardAnnot.x2 !== undefined) _clipboardAnnot.x2 += offset;
      if (_clipboardAnnot.y2 !== undefined) _clipboardAnnot.y2 += offset;
      if (_clipboardAnnot.points) {
         _clipboardAnnot.points = _clipboardAnnot.points.map(p => ({ x: p.x + offset, y: p.y + offset }));
      }
    }
  }

  function clearPage(pageNum) {
    _annotations[pageNum] = [];
    redrawPage(pageNum, window.PdfRenderer.getScale());
  }

  function clearAll() {
    _annotations = {};
    redrawAll(window.PdfRenderer.getScale());
  }

  function getAllAnnotations() { return JSON.parse(JSON.stringify(_annotations)); }

  function loadAnnotations(data) {
    _annotations = data || {};
    redrawAll(window.PdfRenderer.getScale());
  }

  // ── Redibujar ────────────────────────────────────────────────────────

  function redrawAll(scale) {
    const total = window.PdfRenderer.getPageCount();
    for (let i = 1; i <= total; i++) {
      redrawPage(i, scale);
    }
  }

  function redrawPage(pageNum, scale) {
    const canvas = document.getElementById(`annot-canvas-${pageNum}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const list = _annotations[pageNum] || [];
    list.forEach(annot => {
      _drawAnnotation(ctx, annot, scale, annot.id === _selectedId);
    });
  }

  function _drawAnnotation(ctx, annot, scale, isSelected) {
    if (annot._editing) return;
    ctx.save();
    const s = scale; // Factor de reescalado directo

    switch (annot.type) {

      case 'pen': {
        if (!annot.points || annot.points.length < 2) break;
        ctx.beginPath();
        ctx.strokeStyle = annot.color || '#e06c75';
        ctx.lineWidth = (annot.size || 3) * s;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.moveTo(annot.points[0].x * s, annot.points[0].y * s);
        for (let i = 1; i < annot.points.length; i++) {
          ctx.lineTo(annot.points[i].x * s, annot.points[i].y * s);
        }
        ctx.stroke();
        break;
      }

      case 'rect': {
        const x = annot.x * s, y = annot.y * s;
        const w = annot.w * s, h = annot.h * s;
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.strokeStyle = annot.color || '#89b4fa';
        ctx.lineWidth = (annot.size || 2) * s;
        if (annot.fill) {
          ctx.fillStyle = annot.fill;
          ctx.fillRect(x, y, w, h);
        }
        ctx.strokeRect(x, y, w, h);
        break;
      }

      case 'circle': {
        const cx = (annot.x + annot.w / 2) * s;
        const cy = (annot.y + annot.h / 2) * s;
        const rx = Math.abs(annot.w / 2) * s;
        const ry = Math.abs(annot.h / 2) * s;
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.strokeStyle = annot.color || '#89b4fa';
        ctx.lineWidth = (annot.size || 2) * s;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
        if (annot.fill) {
          ctx.fillStyle = annot.fill;
          ctx.fill();
        }
        ctx.stroke();
        break;
      }

      case 'arrow': {
        const x1 = annot.x1 * s, y1 = annot.y1 * s;
        const x2 = annot.x2 * s, y2 = annot.y2 * s;
        const headLen = 14 * s;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.strokeStyle = annot.color || '#89b4fa';
        ctx.fillStyle   = annot.color || '#89b4fa';
        ctx.lineWidth = (annot.size || 2) * s;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI/7),
                   y2 - headLen * Math.sin(angle - Math.PI/7));
        ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI/7),
                   y2 - headLen * Math.sin(angle + Math.PI/7));
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'line': {
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.strokeStyle = annot.color || '#89b4fa';
        ctx.lineWidth = (annot.size || 2) * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(annot.x1 * s, annot.y1 * s);
        ctx.lineTo(annot.x2 * s, annot.y2 * s);
        ctx.stroke();
        break;
      }

      case 'highlight': {
        const x = annot.x * s, y = annot.y * s;
        const w = annot.w * s, h = annot.h * s;
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = annot.color || '#f5c518';
        ctx.fillRect(x, y, w, h);
        break;
      }

      case 'redact': {
        const x = annot.x * s, y = annot.y * s;
        const w = annot.w * s, h = annot.h * s;
        ctx.globalAlpha = 1;
        ctx.fillStyle = annot.color || '#ffffff';
        ctx.fillRect(x, y, w, h);
        break;
      }

      case 'text': {
        const x = annot.x * s, y = annot.y * s;
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.fillStyle = annot.color || '#000000';
        const fontSize = (annot.fontSize || 16) * s;
        const fontFam = annot.fontFamily === 'Times' ? '"Times New Roman", Times, serif' : 
                        annot.fontFamily === 'Courier' ? '"Courier New", Courier, monospace' : 
                        'Helvetica, Arial, sans-serif';
        ctx.font = `${annot.bold ? 'bold ' : ''}${annot.italic ? 'italic ' : ''}${fontSize}px ${fontFam}`;
        ctx.textBaseline = 'top';
        // Multilínea
        const lines = (annot.text || '').split('\n');
        lines.forEach((line, i) => {
          ctx.fillText(line, x, y + i * fontSize * 1.3);
        });
        break;
      }

      case 'image': {
        if (!annot._img) {
          const img = new Image();
          img.onload = () => {
            annot._img = img;
            redrawPage(annot.page, window.PdfRenderer.getScale());
          };
          img.src = annot.src;
          break;
        }
        ctx.globalAlpha = annot.opacity ?? 1;
        ctx.drawImage(annot._img, annot.x * s, annot.y * s, annot.w * s, annot.h * s);
        break;
      }
    }

    // Borde de selección
    if (isSelected) {
      _drawSelectionBox(ctx, annot, s);
    }

    ctx.restore();
  }

  function _drawSelectionBox(ctx, annot, s) {
    let x, y, w, h;
    if (annot.type === 'pen') {
      if (!annot.points?.length) return;
      const xs = annot.points.map(p => p.x * s);
      const ys = annot.points.map(p => p.y * s);
      x = Math.min(...xs) - 4;
      y = Math.min(...ys) - 4;
      w = Math.max(...xs) - x + 8;
      h = Math.max(...ys) - y + 8;
    } else if (annot.type === 'arrow' || annot.type === 'line') {
      x = Math.min(annot.x1, annot.x2) * s - 4;
      y = Math.min(annot.y1, annot.y2) * s - 4;
      w = Math.abs(annot.x2 - annot.x1) * s + 8;
      h = Math.abs(annot.y2 - annot.y1) * s + 8;
    } else {
      x = annot.x * s - 4;
      y = annot.y * s - 4;
      w = annot.w * s + 8;
      h = annot.h * s + 8;
    }
    ctx.save();
    ctx.strokeStyle = '#89b4fa';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x, y, w, h);
    // Esquinas
    [[x,y],[x+w,y],[x,y+h],[x+w,y+h]].forEach(([cx,cy]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, 2*Math.PI);
      ctx.fillStyle = '#89b4fa';
      ctx.fill();
    });
    ctx.restore();
  }

  // ── Hit-testing para selección ────────────────────────────────────────
  function hitTest(pageNum, canvasX, canvasY, scale) {
    const list = [...(getAnnotations(pageNum))].reverse(); // de arriba a abajo
    for (const annot of list) {
      const s = scale;
      if (_isHit(annot, canvasX, canvasY, s)) return annot;
    }
    return null;
  }

  function _isHit(annot, cx, cy, s) {
    const pad = 6;
    switch (annot.type) {
      case 'pen': {
        if (!annot.points) return false;
        return annot.points.some(p =>
          Math.hypot(p.x * s - cx, p.y * s - cy) < (annot.size || 3) + pad
        );
      }
      case 'arrow':
      case 'line': {
        // Distancia punto-segmento
        const x1=annot.x1*s, y1=annot.y1*s, x2=annot.x2*s, y2=annot.y2*s;
        const len2 = (x2-x1)**2 + (y2-y1)**2;
        if (len2 === 0) return Math.hypot(cx-x1,cy-y1) < pad+annot.size;
        let t = ((cx-x1)*(x2-x1)+(cy-y1)*(y2-y1)) / len2;
        t = Math.max(0, Math.min(1, t));
        const dx = cx - (x1 + t*(x2-x1));
        const dy = cy - (y1 + t*(y2-y1));
        return Math.hypot(dx, dy) < (annot.size || 2) + pad;
      }
      default: {
        let ax, ay, aw, ah;
        if (annot.type === 'text') {
          // Para texto sin w/h, estimar un bounding box generoso
          const fs = (annot.fontSize || 16) * s;
          const lines = (annot.text || '').split('\n');
          const maxLen = Math.max(...lines.map(l => l.length), 4);
          ax = annot.x * s - pad;
          ay = annot.y * s - pad;
          aw = maxLen * fs * 0.6 + pad * 2;
          ah = lines.length * fs * 1.4 + pad * 2;
        } else {
          ax = annot.x * s - pad;
          ay = annot.y * s - pad;
          aw = (annot.w || 40) * s + pad * 2;
          ah = (annot.h || 20) * s + pad * 2;
        }
        return cx >= ax && cx <= ax + aw && cy >= ay && cy <= ay + ah;
      }
    }
  }

  // ── Snapshot para undo ────────────────────────────────────────────────
  function _saveSnapshot() {
    const snapshot = JSON.stringify(_annotations);
    window.History.push({ type: 'annotations', data: snapshot });
  }

  function restoreSnapshot(snapshot) {
    if (snapshot?.type === 'annotations') {
      _annotations = JSON.parse(snapshot.data);
      redrawAll(window.PdfRenderer.getScale());
    }
  }

  // ── Reordenar / eliminar página ───────────────────────────────────────
  function deletePage(pageNum) {
    const newAnnot = {};
    Object.keys(_annotations).forEach(k => {
      const n = parseInt(k);
      if (n < pageNum) newAnnot[n] = _annotations[k];
      else if (n > pageNum) newAnnot[n - 1] = _annotations[k].map(a => ({ ...a, page: n-1 }));
    });
    _annotations = newAnnot;
  }

  function movePage(fromPage, toPage) {
    const moved = _annotations[fromPage] || [];
    const newAnnot = {};
    const total = window.PdfRenderer.getPageCount();
    for (let i = 1; i <= total; i++) {
      let src = i;
      if (i === toPage) src = fromPage;
      else if (fromPage < toPage && i > fromPage && i <= toPage) src = i - 1;
      else if (fromPage > toPage && i >= toPage && i < fromPage) src = i + 1;
      newAnnot[i] = (_annotations[src] || []).map(a => ({ ...a, page: i }));
    }
    _annotations = newAnnot;
  }

  function insertBlankPage(afterPage) {
    const newAnnot = {};
    const total = window.PdfRenderer.getPageCount();
    for (let i = 1; i <= total; i++) {
      if (i <= afterPage) {
        newAnnot[i] = _annotations[i] || [];
      } else {
        newAnnot[i + 1] = (_annotations[i] || []).map(a => ({ ...a, page: i+1 }));
      }
    }
    newAnnot[afterPage + 1] = newAnnot[afterPage + 1] || [];
    _annotations = newAnnot;
  }

  function reset() {
    _annotations = {};
    _selectedId = null;
    _idCounter = 0;
  }

  return {
    getAnnotations, addAnnotation, updateAnnotation,
    deleteAnnotation, deleteSelected,
    copySelected, pasteCopied,
    setSelected, getSelected,
    clearPage, clearAll,
    getAllAnnotations, loadAnnotations,
    redrawAll, redrawPage,
    hitTest,
    restoreSnapshot, saveSnapshot: _saveSnapshot,
    deletePage, movePage, insertBlankPage,
    reset,
  };
})();
