const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Ventana
  minimizeWindow: () => ipcRenderer.invoke('window-minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window-maximize'),
  closeWindow: () => ipcRenderer.invoke('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onWindowStateChanged: (cb) => ipcRenderer.on('window-state-changed', (_, state) => cb(state)),

  // Archivos
  openPdf: () => ipcRenderer.invoke('dialog-open-pdf'),
  openImage: () => ipcRenderer.invoke('dialog-open-image'),
  openPdfMerge: () => ipcRenderer.invoke('dialog-open-pdf-merge'),
  savePdf: (filePath, data) => ipcRenderer.invoke('file-save', { filePath, data }),
  saveAsPdf: (data, defaultName) => ipcRenderer.invoke('dialog-save-pdf', { data, defaultName }),
  exportImage: (data, defaultName) => ipcRenderer.invoke('dialog-export-image', { data, defaultName }),

  // Título
  setTitle: (title) => ipcRenderer.invoke('set-title', title),
});
