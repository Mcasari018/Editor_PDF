/* ════════════════════════════════════════════════════════════════════════
   pdfExporter.js — Serializar anotaciones al PDF con pdf-lib y gestionar
                    operaciones de páginas (eliminar, rotar, insertar, fusionar)
   ════════════════════════════════════════════════════════════════════════ */
window.PdfExporter = (() => {

  // Bytes actuales del PDF (Uint8Array) — se actualizan tras cada operación de página
  let _pdfBytes = null;

  function setPdfBytes(bytes) {
    _pdfBytes = bytes;
  }

  function getPdfBytes() { return _pdfBytes; }

  // ── Convertir anotaciones canvas a pdf-lib ────────────────────────────
  async function buildPdfWithAnnotations() {
    if (!_pdfBytes) throw new Error('No hay PDF cargado');
    if (typeof PDFLib === 'undefined') throw new Error('pdf-lib no disponible');

    const { PDFDocument, rgb, StandardFonts, degrees } = PDFLib;

    // Cargar el PDF original
    const pdfDoc = await PDFDocument.load(_pdfBytes, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();
    
    // Embeber familias de fuentes estándar
    const fonts = {
      Helvetica: {
        normal: await pdfDoc.embedFont(StandardFonts.Helvetica),
        bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
        italic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
        boldItalic: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
      },
      Times: {
        normal: await pdfDoc.embedFont(StandardFonts.TimesRoman),
        bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
        italic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
        boldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
      },
      Courier: {
        normal: await pdfDoc.embedFont(StandardFonts.Courier),
        bold: await pdfDoc.embedFont(StandardFonts.CourierBold),
        italic: await pdfDoc.embedFont(StandardFonts.CourierOblique),
        boldItalic: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
      }
    };
    
    const totalPages = pages.length;

    const allAnnotations = window.AnnotationLayer.getAllAnnotations();
    const rotations = window.PdfRenderer.getRotations();

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = pages[pageNum - 1];
      const { width: pW, height: pH } = page.getSize();
      const annots = allAnnotations[pageNum] || [];
      const rotDeg = rotations[pageNum] || 0;

      // Aplicar rotación de página si la hay
      if (rotDeg !== 0) {
        page.setRotation(degrees(rotDeg));
      }

      // Para calcular la escala entre el canvas y el PDF:
      // Necesitamos conocer el viewport que usó PDF.js al renderizar
      // Usamos el canvas de esa página para obtener dimensiones
      const wrapper = document.getElementById(`page-wrapper-${pageNum}`);
      if (!wrapper) continue;
      const pdfCanvas = wrapper.querySelector('.pdf-canvas');
      if (!pdfCanvas) continue;

      const canvasW = pdfCanvas.width;
      const canvasH = pdfCanvas.height;
      // Factores de conversión canvas → PDF
      const scaleX = pW / canvasW;
      const scaleY = pH / canvasH;

      for (const annot of annots) {
        // En lugar de usar la escala con la que se creó, usamos la escala actual del visor,
        // ya que canvasW y canvasH corresponden a la escala actual.
        const annotScale = window.PdfRenderer.getScale();

        // Convertir coordenadas de anotación (guardadas a scale=1) al espacio del canvas
        // luego al espacio del PDF (origen en esquina inferior izquierda en pdf-lib)
        const toCanvasX = (v) => v * annotScale;
        const toCanvasY = (v) => v * annotScale;
        const toPdfX = (cx) => cx * scaleX;
        const toPdfY = (cy) => pH - cy * scaleY; // Invertir eje Y

        try {
          switch (annot.type) {
            case 'redact': {
              const x  = toPdfX(toCanvasX(annot.x));
              const y  = toPdfY(toCanvasY(annot.y)) - annot.h * annotScale * scaleY;
              const w  = annot.w * annotScale * scaleX;
              const h  = annot.h * annotScale * scaleY;
              page.drawRectangle({ x, y, width: w, height: h, color: rgb(1,1,1), borderWidth: 0 });
              break;
            }

            case 'highlight': {
              const x = toPdfX(toCanvasX(annot.x));
              const y = toPdfY(toCanvasY(annot.y)) - annot.h * annotScale * scaleY;
              const w = annot.w * annotScale * scaleX;
              const h = annot.h * annotScale * scaleY;
              const col = _hexToRgb(annot.color || '#f5c518');
              page.drawRectangle({ x, y, width: w, height: h,
                color: rgb(col.r, col.g, col.b), opacity: 0.4, borderWidth: 0 });
              break;
            }

            case 'rect': {
              const x = toPdfX(toCanvasX(annot.x));
              const y = toPdfY(toCanvasY(annot.y)) - annot.h * annotScale * scaleY;
              const w = annot.w * annotScale * scaleX;
              const h = annot.h * annotScale * scaleY;
              const col = _hexToRgb(annot.color || '#89b4fa');
              const fillRgb = annot.fill ? _hexToRgb(annot.fill) : null;
              page.drawRectangle({ x, y, width: w, height: h,
                borderColor: rgb(col.r, col.g, col.b),
                borderWidth: (annot.size || 2) * Math.min(scaleX, scaleY),
                color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
                opacity: annot.opacity ?? 1, borderOpacity: annot.opacity ?? 1,
              });
              break;
            }

            case 'circle': {
              const cx = toPdfX(toCanvasX(annot.x + annot.w / 2));
              const cy = toPdfY(toCanvasY(annot.y + annot.h / 2));
              const rx = annot.w / 2 * annotScale * scaleX;
              const ry = annot.h / 2 * annotScale * scaleY;
              const col = _hexToRgb(annot.color || '#89b4fa');
              const fillRgb = annot.fill ? _hexToRgb(annot.fill) : null;
              page.drawEllipse({ x: cx, y: cy, xScale: rx, yScale: ry,
                borderColor: rgb(col.r, col.g, col.b),
                borderWidth: (annot.size || 2) * Math.min(scaleX, scaleY),
                color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
                opacity: annot.opacity ?? 1, borderOpacity: annot.opacity ?? 1,
              });
              break;
            }

            case 'line':
            case 'arrow': {
              const x1 = toPdfX(toCanvasX(annot.x1));
              const y1 = toPdfY(toCanvasY(annot.y1));
              const x2 = toPdfX(toCanvasX(annot.x2));
              const y2 = toPdfY(toCanvasY(annot.y2));
              const col = _hexToRgb(annot.color || '#89b4fa');
              page.drawLine({ start: {x:x1,y:y1}, end: {x:x2,y:y2},
                color: rgb(col.r, col.g, col.b),
                thickness: (annot.size || 2) * Math.min(scaleX, scaleY),
                opacity: annot.opacity ?? 1,
              });
              break;
            }

            case 'pen': {
              if (!annot.points || annot.points.length < 2) break;
              const col = _hexToRgb(annot.color || '#e06c75');
              const lineW = (annot.size || 3) * Math.min(scaleX, scaleY);
              for (let i = 1; i < annot.points.length; i++) {
                const px1 = toPdfX(toCanvasX(annot.points[i-1].x));
                const py1 = toPdfY(toCanvasY(annot.points[i-1].y));
                const px2 = toPdfX(toCanvasX(annot.points[i].x));
                const py2 = toPdfY(toCanvasY(annot.points[i].y));
                page.drawLine({ start:{x:px1,y:py1}, end:{x:px2,y:py2},
                  color: rgb(col.r, col.g, col.b),
                  thickness: lineW, opacity: annot.opacity ?? 1,
                });
              }
              break;
            }

            case 'text': {
              const x  = toPdfX(toCanvasX(annot.x));
              const col = _hexToRgb(annot.color || '#000000');
              const fs  = (annot.fontSize || 16) * annotScale * Math.min(scaleX, scaleY);
              const lines = (annot.text || '').split('\n');
              const fam = annot.fontFamily || 'Helvetica';
              const fSet = fonts[fam] || fonts.Helvetica;
              let selFont = fSet.normal;
              if (annot.bold && annot.italic) selFont = fSet.boldItalic;
              else if (annot.bold) selFont = fSet.bold;
              else if (annot.italic) selFont = fSet.italic;

              lines.forEach((line, li) => {
                const y = toPdfY(toCanvasY(annot.y)) - li * fs * 1.3;
                if (line.trim()) {
                  page.drawText(line, {
                    x, y, size: fs,
                    font: selFont,
                    color: rgb(col.r, col.g, col.b),
                    opacity: annot.opacity ?? 1,
                  });
                }
              });
              break;
            }

            case 'image': {
              if (!annot.src) break;
              const base64 = annot.src.split(',')[1];
              if (!base64) break;
              const isJpeg = annot.src.includes('jpeg') || annot.src.includes('jpg');
              const imgBytes = _base64ToBytes(base64);
              let embeddedImg;
              try {
                embeddedImg = isJpeg
                  ? await pdfDoc.embedJpg(imgBytes)
                  : await pdfDoc.embedPng(imgBytes);
              } catch { break; }
              const x = toPdfX(toCanvasX(annot.x));
              const y = toPdfY(toCanvasY(annot.y)) - annot.h * annotScale * scaleY;
              const w = annot.w * annotScale * scaleX;
              const h = annot.h * annotScale * scaleY;
              page.drawImage(embeddedImg, { x, y, width: w, height: h, opacity: annot.opacity ?? 1 });
              break;
            }
          }
        } catch (err) {
          console.warn(`Error al renderizar anotación tipo ${annot.type}:`, err);
        }
      }
    }

    const outBytes = await pdfDoc.save();
    return outBytes;
  }

  // ── Operaciones de página ─────────────────────────────────────────────

  async function deletePage(pageNum) {
    if (!_pdfBytes) return;
    const { PDFDocument } = PDFLib;
    const pdfDoc = await PDFDocument.load(_pdfBytes, { ignoreEncryption: true });
    pdfDoc.removePage(pageNum - 1);
    _pdfBytes = await pdfDoc.save();
    window.AnnotationLayer.deletePage(pageNum);
  }

  async function insertBlankPage(afterPage) {
    if (!_pdfBytes) return;
    const { PDFDocument } = PDFLib;
    const pdfDoc = await PDFDocument.load(_pdfBytes, { ignoreEncryption: true });
    // Obtener dimensiones de la página anterior como referencia
    const refPage = pdfDoc.getPage(Math.min(afterPage - 1, pdfDoc.getPageCount() - 1));
    const { width, height } = refPage.getSize();
    pdfDoc.insertPage(afterPage, [width, height]);
    _pdfBytes = await pdfDoc.save();
    window.AnnotationLayer.insertBlankPage(afterPage);
  }

  async function movePage(fromPage, toPage) {
    if (!_pdfBytes) return;
    const { PDFDocument } = PDFLib;
    const srcDoc  = await PDFDocument.load(_pdfBytes, { ignoreEncryption: true });
    const dstDoc  = await PDFDocument.create();
    const total   = srcDoc.getPageCount();
    const indices = [...Array(total).keys()]; // [0,1,2,...n-1]

    // Reordenar: mover fromPage-1 a la posición toPage-1
    const from = fromPage - 1;
    const to   = toPage - 1;
    indices.splice(from, 1);
    indices.splice(to, 0, from);

    const copiedPages = await dstDoc.copyPages(srcDoc, indices);
    copiedPages.forEach(p => dstDoc.addPage(p));
    _pdfBytes = await dstDoc.save();
  }

  async function mergePdf(otherBase64) {
    if (!_pdfBytes) return;
    const { PDFDocument } = PDFLib;
    const dstDoc = await PDFDocument.load(_pdfBytes, { ignoreEncryption: true });
    const srcBytes = _base64ToBytes(otherBase64);
    const srcDoc   = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
    const copied   = await dstDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    copied.forEach(p => dstDoc.addPage(p));
    _pdfBytes = await dstDoc.save();
  }

  async function extractPage(pageNum) {
    if (!_pdfBytes) return null;
    const { PDFDocument } = PDFLib;
    const srcDoc = await PDFDocument.load(_pdfBytes, { ignoreEncryption: true });
    const newDoc = await PDFDocument.create();
    const [page] = await newDoc.copyPages(srcDoc, [pageNum - 1]);
    newDoc.addPage(page);
    const bytes = await newDoc.save();
    return _bytesToBase64(bytes);
  }

  // ── Utilidades ────────────────────────────────────────────────────────
  function _hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
      ? { r: parseInt(result[1],16)/255, g: parseInt(result[2],16)/255, b: parseInt(result[3],16)/255 }
      : { r: 0, g: 0, b: 0 };
  }

  function _base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function _bytesToBase64(bytes) {
    let bin = '';
    bytes.forEach(b => bin += String.fromCharCode(b));
    return btoa(bin);
  }

  function bytesToBase64(bytes) { return _bytesToBase64(bytes); }

  return {
    setPdfBytes, getPdfBytes,
    buildPdfWithAnnotations,
    deletePage, insertBlankPage, movePage, mergePdf, extractPage,
    bytesToBase64,
  };
})();
