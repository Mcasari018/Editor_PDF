/* ════════════════════════════════════════════════════════════════════════
   tools.js — Lógica de cada herramienta de edición
   ════════════════════════════════════════════════════════════════════════ */
window.Tools = (() => {

  let _activeTool = 'select';
  let _activeShape = 'rect';
  let _drawing = false;
  let _startX = 0, _startY = 0;
  let _currentPoints = [];
  let _currentAnnotId = null;
  let _textEditor = null;
  let _dragAnnotId = null;
  let _dragOffX = 0, _dragOffY = 0;
  let _dragAnnot = null;

  const TOOLS = {
    select:    'Selección',
    text:      'Texto',
    highlight: 'Resaltado',
    pen:       'Lápiz',
    shapes:    'Formas',
    redact:    'Tachar',
    image:     'Imagen',
  };

  function getToolName(tool) { return TOOLS[tool] || tool; }

  // ── Activar herramienta ───────────────────────────────────────────────
  function setActiveTool(tool) {
    _activeTool = tool;
    _commitTextEditor();
    _cancelDrawing();

    // Actualizar botones
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.action === `tool-${tool}`);
    });

    // Mostrar/ocultar opciones de forma
    const shapeOpts = document.getElementById('shape-options');
    const drawOpts  = document.getElementById('draw-options');
    const textOpts  = document.getElementById('text-options');
    if (shapeOpts) shapeOpts.style.display = (tool === 'shapes') ? 'flex' : 'none';
    if (drawOpts)  drawOpts.style.display  = (tool === 'pen' || tool === 'shapes' || tool === 'redact' || tool === 'highlight') ? 'flex' : 'none';
    if (textOpts)  textOpts.style.display  = (tool === 'text') ? 'flex' : 'none';

    // Cursor en los canvas de anotación
    _updateCursors(tool);

    // Actualizar statusbar
    window.UI.setStatusTool(getToolName(tool));
    return tool;
  }

  function getActiveTool() { return _activeTool; }

  function setActiveShape(shape) {
    _activeShape = shape;
    document.querySelectorAll('.shape-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.shape === shape);
    });
  }

  function _updateCursors(tool) {
    document.querySelectorAll('.annotation-canvas').forEach(c => {
      c.classList.remove('interactive', 'select-mode');
      if (tool === 'select') {
        c.classList.add('select-mode');
      } else {
        c.classList.add('interactive');
      }
    });
  }

  // ── Configuración de color, grosor, opacidad ─────────────────────────
  function getColor()        { return document.getElementById('draw-color')?.value   || '#e06c75'; }
  function getSize()         { return parseInt(document.getElementById('draw-size')?.value || 3); }
  function getOpacity()      { return (parseInt(document.getElementById('draw-opacity')?.value || 100)) / 100; }
  function getHighlightColor() { return document.getElementById('draw-color')?.value || '#f5c518'; }
  function getFillColor() {
    const enabled = document.getElementById('shape-fill-enable')?.checked;
    return enabled ? document.getElementById('shape-fill-color')?.value : null;
  }

  // ── Configuración específica de texto ────────────────────────────────
  function getTextColor()    { return document.getElementById('text-color')?.value  || '#000000'; }
  function getTextSize()     { return parseInt(document.getElementById('text-size')?.value || 16); }
  function getTextFont()     { return document.getElementById('text-font')?.value || 'Helvetica'; }
  function isTextBold()      { return document.getElementById('text-bold')?.classList.contains('active') || false; }
  function isTextItalic()    { return document.getElementById('text-italic')?.classList.contains('active') || false; }

  // Inicializar los botones de negrita/cursiva (se llama al cargar)
  function _initTextFormatButtons() {
    document.querySelectorAll('.text-format-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        btn.classList.toggle('active');
        // Actualizar el editor activo si está abierto
        if (_textEditor) {
          const ta = _textEditor.textarea;
          ta.style.fontWeight  = isTextBold()   ? 'bold'   : 'normal';
          ta.style.fontStyle   = isTextItalic() ? 'italic' : 'normal';
        }
      });
    });

    // Color en tiempo real: actualiza el textarea abierto al instante
    document.getElementById('text-color')?.addEventListener('input', (e) => {
      // Actualizar la barra indicadora de color en el icono
      document.getElementById('text-color-bar')?.setAttribute('fill', e.target.value);
      if (_textEditor) _textEditor.textarea.style.color = e.target.value;
    });

    // Tamaño en tiempo real
    document.getElementById('text-size')?.addEventListener('input', (e) => {
      if (_textEditor) {
        const scale = _textEditor.scale;
        _textEditor.textarea.style.fontSize = (parseInt(e.target.value) * scale) + 'px';
      }
    });

    // Fuente en tiempo real
    document.getElementById('text-font')?.addEventListener('change', (e) => {
      if (_textEditor) {
        const tf = e.target.value;
        let cssFont = 'Helvetica, Arial, sans-serif';
        if (tf === 'Times') cssFont = '"Times New Roman", Times, serif';
        else if (tf === 'Courier') cssFont = '"Courier New", Courier, monospace';
        _textEditor.textarea.style.fontFamily = cssFont;
      }
    });
  }
  // Inicializar los botones al cargar el script
  document.addEventListener('DOMContentLoaded', _initTextFormatButtons);

  // ── Adjuntar listeners a un canvas de anotación ───────────────────────
  function attachToPage(pageNum, annotCanvas) {
    annotCanvas.addEventListener('mousedown', (e) => _onMouseDown(e, pageNum, annotCanvas));
    annotCanvas.addEventListener('mousemove', (e) => _onMouseMove(e, pageNum, annotCanvas));
    annotCanvas.addEventListener('mouseup',   (e) => _onMouseUp(e, pageNum, annotCanvas));
    annotCanvas.addEventListener('mouseleave',(e) => _onMouseLeave(e, pageNum, annotCanvas));
    annotCanvas.addEventListener('dblclick',  (e) => _onDblClick(e, pageNum, annotCanvas));
    // Aplicar el cursor correcto desde el primer momento
    _updateCursors(_activeTool);
  }

  function _getCanvasPos(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top)  * (canvas.height / rect.height),
    };
  }

  // ── Mouse Down ────────────────────────────────────────────────────────
  function _onMouseDown(e, pageNum, canvas) {
    if (e.button !== 0) return;
    const pos = _getCanvasPos(e, canvas);
    const scale = window.PdfRenderer.getScale();

    if (_activeTool === 'select') {
      _handleSelectDown(e, pageNum, canvas, pos, scale);
      return;
    }

    if (_activeTool === 'text') {
      _handleTextDown(e, pageNum, canvas, pos, scale);
      return;
    }

    if (_activeTool === 'eraser') {
      _eraseAt(pageNum, pos, scale);
      _drawing = true;
      return;
    }

    if (_activeTool === 'image') {
      _handleImageDown(pageNum, pos, scale);
      return;
    }

    // Herramientas de dibujo
    _drawing = true;
    _startX = pos.x;
    _startY = pos.y;
    _currentPoints = [{ x: pos.x / scale, y: pos.y / scale }];

    if (_activeTool === 'pen') {
      // Preview inmediato: crear anotación temporal
      _currentAnnotId = window.AnnotationLayer.addAnnotation(pageNum, {
        type: 'pen',
        points: [..._currentPoints],
        color: getColor(),
        size: getSize(),
        opacity: getOpacity(),
        scale,
      });
    }
  }

  // ── Mouse Move ────────────────────────────────────────────────────────
  function _onMouseMove(e, pageNum, canvas) {
    if (!_drawing && _activeTool !== 'select') return;
    const pos = _getCanvasPos(e, canvas);
    const scale = window.PdfRenderer.getScale();

    if (_activeTool === 'select' && _dragAnnotId !== null) {
      _handleSelectDrag(pageNum, pos, scale);
      return;
    }

    if (!_drawing) return;

    if (_activeTool === 'pen') {
      _currentPoints.push({ x: pos.x / scale, y: pos.y / scale });
      window.AnnotationLayer.updateAnnotation(pageNum, _currentAnnotId, {
        points: [..._currentPoints],
      }, false);
    } else {
      // Preview de forma / rect / highlight / redact en canvas
      _previewShape(pageNum, canvas, pos, scale);
    }
  }

  // ── Mouse Up ──────────────────────────────────────────────────────────
  function _onMouseUp(e, pageNum, canvas) {
    if (_activeTool === 'select' && _dragAnnotId !== null) {
      // Guardar snapshot al terminar el arrastre
      window.AnnotationLayer.saveSnapshot();
      _dragAnnotId = null;
      _dragAnnot = null;
      return;
    }

    if (!_drawing) return;
    _drawing = false;

    const pos = _getCanvasPos(e, canvas);
    const scale = window.PdfRenderer.getScale();

    if (_activeTool === 'pen') {
      // Guardar snapshot ahora que el trazo está terminado
      window.AnnotationLayer.saveSnapshot();
      _currentAnnotId = null;
      _currentPoints = [];
      return;
    }

    // Formas, highlight, redact → crear anotación definitiva
    const dx = pos.x - _startX;
    const dy = pos.y - _startY;

    if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return; // click sin movimiento

    switch (_activeTool) {
      case 'highlight':
        window.AnnotationLayer.addAnnotation(pageNum, {
          type: 'highlight',
          x: Math.min(_startX, pos.x) / scale,
          y: Math.min(_startY, pos.y) / scale,
          w: Math.abs(dx) / scale,
          h: Math.abs(dy) / scale,
          color: getHighlightColor(),
          scale,
        });
        break;

      case 'redact':
        window.AnnotationLayer.addAnnotation(pageNum, {
          type: 'redact',
          x: Math.min(_startX, pos.x) / scale,
          y: Math.min(_startY, pos.y) / scale,
          w: Math.abs(dx) / scale,
          h: Math.abs(dy) / scale,
          color: '#ffffff',
          scale,
        });
        break;

      case 'shapes':
        _addShape(pageNum, pos, scale);
        break;
    }
  }

  function _onMouseLeave(e, pageNum, canvas) {
    if (_drawing && _activeTool === 'pen') {
      _drawing = false;
      _currentAnnotId = null;
      _currentPoints = [];
    }
  }

  // ── Doble click en herramienta select → editar texto ─────────────────
  function _onDblClick(e, pageNum, canvas) {
    if (_activeTool !== 'select') return;
    const pos = _getCanvasPos(e, canvas);
    const scale = window.PdfRenderer.getScale();
    const annot = window.AnnotationLayer.hitTest(pageNum, pos.x, pos.y, scale);
    if (annot?.type === 'text') {
      _openInlineTextEditor(pageNum, canvas, annot, scale);
    }
  }

  // ── Selección ────────────────────────────────────────────────────────
  function _handleSelectDown(e, pageNum, canvas, pos, scale) {
    _commitTextEditor();
    const annot = window.AnnotationLayer.hitTest(pageNum, pos.x, pos.y, scale);
    if (annot) {
      window.AnnotationLayer.setSelected(annot.id);
      window.AnnotationLayer.redrawPage(pageNum, scale);
      // Preparar drag
      _dragAnnotId  = annot.id;
      _dragAnnot    = annot;
      _dragOffX     = pos.x / scale - (annot.x || annot.x1 || 0);
      _dragOffY     = pos.y / scale - (annot.y || annot.y1 || 0);
    } else {
      window.AnnotationLayer.setSelected(null);
      window.AnnotationLayer.redrawPage(pageNum, scale);
      _dragAnnotId = null;
    }
  }

  function _handleSelectDrag(pageNum, pos, scale) {
    if (!_dragAnnot) return;
    const nx = pos.x / scale - _dragOffX;
    const ny = pos.y / scale - _dragOffY;

    if (_dragAnnot.type === 'arrow' || _dragAnnot.type === 'line') {
      const dx = nx - (_dragAnnot.x1 || 0);
      const dy = ny - (_dragAnnot.y1 || 0);
      const newX1 = _dragAnnot.x1 + dx;
      const newY1 = _dragAnnot.y1 + dy;
      const newX2 = _dragAnnot.x2 + dx;
      const newY2 = _dragAnnot.y2 + dy;
      window.AnnotationLayer.updateAnnotation(pageNum, _dragAnnotId, {
        x1: newX1, y1: newY1,
        x2: newX2, y2: newY2,
      }, false);
      _dragAnnot.x1 = newX1; _dragAnnot.y1 = newY1;
      _dragAnnot.x2 = newX2; _dragAnnot.y2 = newY2;
    } else if (_dragAnnot.type === 'pen') {
      const offX = nx - (_dragAnnot.points[0]?.x || 0);
      const offY = ny - (_dragAnnot.points[0]?.y || 0);
      const newPts = _dragAnnot.points.map(p => ({ x: p.x + offX, y: p.y + offY }));
      window.AnnotationLayer.updateAnnotation(pageNum, _dragAnnotId, { points: newPts }, false);
      _dragAnnot.points = newPts;
    } else {
      window.AnnotationLayer.updateAnnotation(pageNum, _dragAnnotId, { x: nx, y: ny }, false);
      _dragAnnot.x = nx;
      _dragAnnot.y = ny;
    }
  }

  // ── Herramienta Texto ─────────────────────────────────────────────────
  function _handleTextDown(e, pageNum, canvas, pos, scale) {
    _commitTextEditor();
    _openInlineTextEditor(pageNum, canvas, null, scale, pos);
  }

  function _openInlineTextEditor(pageNum, canvas, existingAnnot, scale, pos) {
    _commitTextEditor();
    const wrapper = canvas.parentElement;
    const rect = wrapper.getBoundingClientRect();

    let startX, startY, initText = '';
    if (existingAnnot) {
      startX = existingAnnot.x * scale;
      startY = existingAnnot.y * scale;
      initText = existingAnnot.text || '';
    } else {
      startX = pos.x;
      startY = pos.y;
    }

    const div = document.createElement('div');
    div.className = 'text-editor-overlay';
    div.style.left   = startX + 'px';
    div.style.top    = startY + 'px';
    div.style.width  = '200px';
    div.style.height = 'auto';

    const textarea = document.createElement('textarea');
    textarea.className = 'text-editor-input';
    textarea.value = initText;
    // Usar color y tamaño de la herramienta de texto
    const tColor = existingAnnot?.color || getTextColor();
    const tSize  = existingAnnot?.fontSize || getTextSize();
    const tFont  = existingAnnot?.fontFamily || getTextFont();
    const tBold  = existingAnnot?.bold   || isTextBold();
    const tItal  = existingAnnot?.italic || isTextItalic();
    
    let cssFont = 'Helvetica, Arial, sans-serif';
    if (tFont === 'Times') cssFont = '"Times New Roman", Times, serif';
    else if (tFont === 'Courier') cssFont = '"Courier New", Courier, monospace';

    textarea.style.fontFamily = cssFont;
    textarea.style.fontSize   = (tSize * scale) + 'px';
    textarea.style.color      = tColor;
    textarea.style.fontWeight = tBold   ? 'bold'   : 'normal';
    textarea.style.fontStyle  = tItal   ? 'italic' : 'normal';

    // Sincronizar controles de toolbar con el texto que se está editando
    if (existingAnnot) {
      const tcEl = document.getElementById('text-color');
      const tsEl = document.getElementById('text-size');
      const tfEl = document.getElementById('text-font');
      if (tcEl) tcEl.value = tColor;
      if (tsEl) tsEl.value = tSize;
      if (tfEl) tfEl.value = tFont;
      if (tBold)  document.getElementById('text-bold')?.classList.add('active');
      if (tItal)  document.getElementById('text-italic')?.classList.add('active');
    }

    div.appendChild(textarea);
    wrapper.appendChild(div);
    textarea.focus();

    _textEditor = {
      div, textarea, pageNum, existingAnnot,
      x: startX / scale, y: startY / scale, scale,
    };

    if (existingAnnot) {
      window.AnnotationLayer.updateAnnotation(pageNum, existingAnnot.id, { _editing: true }, false);
    }

    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { _cancelTextEditor(); }
      if (e.key === 'Enter' && e.ctrlKey) { _commitTextEditor(); }
    });
    // Auto-resize
    textarea.addEventListener('input', () => {
      div.style.height = 'auto';
      textarea.style.height = 'auto';
      textarea.style.height = textarea.scrollHeight + 'px';
      div.style.height = textarea.scrollHeight + 'px';
    });
  }

  function _commitTextEditor() {
    if (!_textEditor) return;
    const { div, textarea, pageNum, existingAnnot, x, y, scale } = _textEditor;
    const text = textarea.value.trim();
    if (existingAnnot) {
      window.AnnotationLayer.updateAnnotation(pageNum, existingAnnot.id, { _editing: false }, false);
    }
    if (text) {
      if (existingAnnot) {
        window.AnnotationLayer.updateAnnotation(pageNum, existingAnnot.id, { text });
      } else {
        window.AnnotationLayer.addAnnotation(pageNum, {
          type: 'text',
          x, y,
          text,
          color:    getTextColor(),
          fontSize: getTextSize(),
          fontFamily: getTextFont(),
          bold:     isTextBold(),
          italic:   isTextItalic(),
          opacity:  getOpacity(),
          scale,
        });
      }
    }
    div.remove();
    _textEditor = null;
    if (window.App) window.App.markModified();
  }

  function _cancelTextEditor() {
    if (!_textEditor) return;
    const { pageNum, existingAnnot } = _textEditor;
    if (existingAnnot) {
      window.AnnotationLayer.updateAnnotation(pageNum, existingAnnot.id, { _editing: false }, false);
    }
    _textEditor.div.remove();
    _textEditor = null;
  }

  // ── Herramienta Imagen ────────────────────────────────────────────────
  async function _handleImageDown(pageNum, pos, scale) {
    const result = await window.electronAPI.openImage();
    if (!result) return;
    const img = new Image();
    img.onload = () => {
      const w = Math.min(img.naturalWidth, 300);
      const h = img.naturalHeight * (w / img.naturalWidth);
      window.AnnotationLayer.addAnnotation(pageNum, {
        type: 'image',
        x: pos.x / scale, y: pos.y / scale,
        w: w / scale, h: h / scale,
        src: `data:image/${result.ext};base64,${result.data}`,
        opacity: 1,
        scale,
      });
      if (window.App) window.App.markModified();
    };
    img.src = `data:image/${result.ext};base64,${result.data}`;
  }

  // ── Preview de formas durante el arrastre ─────────────────────────────
  function _previewShape(pageNum, canvas, pos, scale) {
    // Redibujar todo + preview temporal
    window.AnnotationLayer.redrawPage(pageNum, scale);
    const ctx = canvas.getContext('2d');
    const x1 = _startX, y1 = _startY;
    const x2 = pos.x,   y2 = pos.y;
    const color = getColor();
    const size  = getSize();
    const tool  = _activeTool;
    const shape = _activeShape;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth   = size;
    let fillStyle = null;
    if (shape === 'rect' || shape === 'circle') {
      fillStyle = getFillColor();
    }

    if (tool === 'highlight') {
      ctx.fillStyle = getHighlightColor();
      ctx.globalAlpha = 0.4;
      ctx.fillRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1));
    } else if (tool === 'redact') {
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 1;
      ctx.fillRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1));
    } else if (tool === 'shapes') {
      ctx.globalAlpha = getOpacity();
      if (shape === 'rect') {
        if (fillStyle) {
          ctx.fillStyle = fillStyle;
          ctx.fillRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1));
        }
        ctx.strokeRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1));
      } else if (shape === 'circle') {
        const cx = (x1+x2)/2, cy = (y1+y2)/2;
        const rx = Math.abs(x2-x1)/2, ry = Math.abs(y2-y1)/2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, 2*Math.PI);
        if (fillStyle) {
          ctx.fillStyle = fillStyle;
          ctx.fill();
        }
        ctx.stroke();
      } else if (shape === 'arrow') {
        const headLen = 14;
        const angle = Math.atan2(y2-y1, x2-x1);
        ctx.beginPath();
        ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2,y2);
        ctx.lineTo(x2-headLen*Math.cos(angle-Math.PI/7), y2-headLen*Math.sin(angle-Math.PI/7));
        ctx.lineTo(x2-headLen*Math.cos(angle+Math.PI/7), y2-headLen*Math.sin(angle+Math.PI/7));
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      } else if (shape === 'line') {
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ── Crear anotación de forma definitiva ───────────────────────────────
  function _addShape(pageNum, pos, scale) {
    const x1 = _startX, y1 = _startY;
    const x2 = pos.x,   y2 = pos.y;
    const base = {
      color: getColor(), size: getSize(), opacity: getOpacity(), scale,
    };

    switch (_activeShape) {
      case 'rect': {
        const annot = {
          ...base, type: 'rect',
          x: Math.min(x1,x2)/scale, y: Math.min(y1,y2)/scale,
          w: Math.abs(x2-x1)/scale, h: Math.abs(y2-y1)/scale,
        };
        const fill = getFillColor();
        if (fill) annot.fill = fill;
        window.AnnotationLayer.addAnnotation(pageNum, annot);
        break;
      }
      case 'circle': {
        const annot = {
          ...base, type: 'circle',
          x: Math.min(x1,x2)/scale, y: Math.min(y1,y2)/scale,
          w: Math.abs(x2-x1)/scale, h: Math.abs(y2-y1)/scale,
        };
        const fill = getFillColor();
        if (fill) annot.fill = fill;
        window.AnnotationLayer.addAnnotation(pageNum, annot);
        break;
      }
      case 'arrow':
        window.AnnotationLayer.addAnnotation(pageNum, {
          ...base, type: 'arrow',
          x1: x1/scale, y1: y1/scale,
          x2: x2/scale, y2: y2/scale,
        });
        break;
      case 'line':
        window.AnnotationLayer.addAnnotation(pageNum, {
          ...base, type: 'line',
          x1: x1/scale, y1: y1/scale,
          x2: x2/scale, y2: y2/scale,
        });
        break;
    }
  }

  function _cancelDrawing() {
    _drawing = false;
    _currentPoints = [];
    _currentAnnotId = null;
  }

  return {
    setActiveTool, getActiveTool,
    setActiveShape,
    attachToPage,
    getToolName,
    commitTextEditor: _commitTextEditor,
  };
})();
