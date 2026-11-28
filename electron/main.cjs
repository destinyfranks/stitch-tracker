// Electron shell: serves the built web app from an app:// origin so IndexedDB
// storage and the pdf.js web worker behave exactly as they do in a browser.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const DIST = path.join(__dirname, '..', 'dist');
const DEV_URL = process.env.ELECTRON_START_URL;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let win;
const pendingFiles = [];

async function sendFile(filePath) {
  if (!filePath || !/\.pdf$/i.test(filePath)) return;
  const bytes = await fs.readFile(filePath);
  const payload = { name: path.basename(filePath), bytes: new Uint8Array(bytes) };
  if (win && !win.webContents.isLoading()) win.webContents.send('open-file', payload);
  else pendingFiles.push(payload);
}

async function openDialog() {
  const res = await dialog.showOpenDialog(win, {
    title: 'Open knitting pattern',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'PDF patterns', extensions: ['pdf'] }],
  });
  for (const f of res.filePaths) await sendFile(f);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    title: 'Pattern Interpreter',
    backgroundColor: '#f4f1ea',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.loadURL(DEV_URL || 'app://stitch/index.html');
  win.webContents.on('did-finish-load', () => {
    while (pendingFiles.length) win.webContents.send('open-file', pendingFiles.shift());
  });
  // open external links in the system browser
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open Pattern PDF…', accelerator: 'CmdOrCtrl+O', click: openDialog },
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]));
}

// macOS: double-click a PDF / drop on dock icon
app.on('open-file', (e, filePath) => { e.preventDefault(); sendFile(filePath); });

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  sendFile(argv.find((a) => /\.pdf$/i.test(a)));
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  ipcMain.handle('open-dialog', openDialog);
  buildMenu();
  createWindow();
  // Windows/Linux: PDF passed on the command line
  sendFile(process.argv.slice(1).find((a) => /\.pdf$/i.test(a)));
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
