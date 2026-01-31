/**
 * preload.cjs - IPC Bridge
 * Safely exposes a limited set of IPC methods to the renderer process.
 * Acts as a secure gateway between the browser environment and Electron's Node.js capabilities.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Triggers the model loading sequence in the main process
  loadModel: () => ipcRenderer.invoke('ai-call', { action: 'load' }),
  
  // Sends a text generation request with chat history
  generate: (prompt) => ipcRenderer.invoke('ai-call', { action: 'generate', payload: { prompt } }),
  
  // Forwards custom title bar actions (Close, Minimize, Maximize)
  winControl: (action) => ipcRenderer.send('window-control', action),
  
  // Registers a callback to receive status updates (loading/downloading) from the backend
  onModelStatus: (callback) => {
    const sub = (e, data) => callback(data);
    ipcRenderer.on('model-status', sub);
    // Returns a cleanup function to prevent memory leaks or duplicate listeners
    return () => ipcRenderer.removeListener('model-status', sub);
  }
});