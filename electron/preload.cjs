const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  onOpenFile: (cb) => {
    ipcRenderer.removeAllListeners('open-file');
    ipcRenderer.on('open-file', (_e, { name, bytes }) => cb(name, bytes));
  },
  openDialog: () => ipcRenderer.invoke('open-dialog'),
});
