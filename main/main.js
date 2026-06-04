const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// Datos portátiles junto al exe
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data'));
}

const isDev = process.argv.includes('--dev');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    frame: false, // Usamos barra de título personalizada
    backgroundColor: '#1e1e2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false, // Necesario para cargar pdf.js worker local
    },
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Maximized events para la barra de título personalizada
  mainWindow.on('maximize', () => {
    mainWindow.webContents.send('window-state-changed', 'maximized');
  });
  mainWindow.on('unmaximize', () => {
    mainWindow.webContents.send('window-state-changed', 'normal');
  });

  // Menú nativo (vacío — usamos menú HTML personalizado)
  Menu.setApplicationMenu(null);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ─── IPC HANDLERS ──────────────────────────────────────────────────────────────

// Ventana: minimizar / maximizar / cerrar
ipcMain.handle('window-minimize', () => mainWindow.minimize());
ipcMain.handle('window-maximize', () => {
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.handle('window-close', () => mainWindow.close());
ipcMain.handle('window-is-maximized', () => mainWindow.isMaximized());

// Abrir fichero PDF
ipcMain.handle('dialog-open-pdf', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Abrir PDF',
    filters: [{ name: 'Documentos PDF', extensions: ['pdf'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const buffer = fs.readFileSync(filePath);
  return { filePath, data: buffer.toString('base64') };
});

// Abrir fichero imagen (para insertar en PDF)
ipcMain.handle('dialog-open-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Insertar imagen',
    filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const buffer = fs.readFileSync(filePath);
  return { filePath, data: buffer.toString('base64'), ext: path.extname(filePath).slice(1).toLowerCase() };
});

// Guardar PDF (sobrescribir)
ipcMain.handle('file-save', async (event, { filePath, data }) => {
  try {
    const buffer = Buffer.from(data, 'base64');
    fs.writeFileSync(filePath, buffer);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Guardar como…
ipcMain.handle('dialog-save-pdf', async (event, { data, defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Guardar PDF como…',
    defaultPath: defaultName || 'documento.pdf',
    filters: [{ name: 'Documentos PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return { success: false };
  try {
    const buffer = Buffer.from(data, 'base64');
    fs.writeFileSync(result.filePath, buffer);
    return { success: true, filePath: result.filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Exportar imagen PNG de página
ipcMain.handle('dialog-export-image', async (event, { data, defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar página como imagen',
    defaultPath: defaultName || 'pagina.png',
    filters: [{ name: 'Imagen PNG', extensions: ['png'] }],
  });
  if (result.canceled || !result.filePath) return { success: false };
  try {
    const buffer = Buffer.from(data.split(',')[1] || data, 'base64');
    fs.writeFileSync(result.filePath, buffer);
    return { success: true, filePath: result.filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Abrir segundo PDF para fusionar
ipcMain.handle('dialog-open-pdf-merge', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Seleccionar PDF para fusionar',
    filters: [{ name: 'Documentos PDF', extensions: ['pdf'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const buffer = fs.readFileSync(filePath);
  return { filePath, data: buffer.toString('base64') };
});

// Actualizar título de la ventana
ipcMain.handle('set-title', (event, title) => {
  mainWindow.setTitle(title);
});
