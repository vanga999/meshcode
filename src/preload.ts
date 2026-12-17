import { contextBridge, ipcRenderer } from 'electron'
import type { Call } from './shared'
const call: Call = (action, ...args) => ipcRenderer.invoke('mesh', action, ...args)
contextBridge.exposeInMainWorld('mesh', call)
