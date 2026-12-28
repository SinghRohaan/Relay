const { contextBridge, ipcRenderer: ipc } = require('electron')
contextBridge.exposeInMainWorld('relay', {
  on: (state, eye) => { ipc.on('state', (_, s) => state(s)); ipc.on('eye', (_, e) => eye(e)); ipc.send('ready') },
  hit: b => ipc.send('hit', !!b), grab: off => ipc.send('grab', Number(off) || 0), drop: () => ipc.send('drop'), pet: () => ipc.send('pet'), menu: () => ipc.send('menu'), pick: k => ipc.send('pick', String(k)), answer: yes => ipc.send('answer', !!yes),
})
