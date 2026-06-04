/* ════════════════════════════════════════════════════════════════════════
   history.js — Undo / Redo
   ════════════════════════════════════════════════════════════════════════ */
window.History = (() => {
  const MAX = 50;
  let stack = [];
  let pointer = -1;

  function push(snapshot) {
    // Eliminar todo lo que haya después del pointer actual
    stack = stack.slice(0, pointer + 1);
    stack.push(snapshot);
    if (stack.length > MAX) stack.shift();
    pointer = stack.length - 1;
    _updateUI();
  }

  function undo() {
    if (!canUndo()) return null;
    pointer--;
    _updateUI();
    return stack[pointer];
  }

  function redo() {
    if (!canRedo()) return null;
    pointer++;
    _updateUI();
    return stack[pointer];
  }

  function canUndo() { return pointer > 0; }
  function canRedo() { return pointer < stack.length - 1; }

  function reset() {
    stack = [];
    pointer = -1;
    _updateUI();
  }

  function _updateUI() {
    const undoBtn = document.getElementById('tb-undo');
    const redoBtn = document.getElementById('tb-redo');
    if (undoBtn) undoBtn.disabled = !canUndo();
    if (redoBtn) redoBtn.disabled = !canRedo();
  }

  return { push, undo, redo, canUndo, canRedo, reset };
})();
