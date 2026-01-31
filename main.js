/**
 * main.js - Electron Main Process
 * Handles window lifecycle, process management, and IPC communication.
 */

// Suppress deprecated 'textured' window type warnings and other non-critical system logs
process.noDeprecation = true;
const originalEmit = process.emit;
process.emit = function (name, data, ...args) {
  const msg = data && (data.message || data) ? (data.message || data).toString() : '';
  if (name === 'warning' && msg.includes('textured')) return false;
  if (msg.includes('IMKCFRunLoopWakeUpReliable')) return false;
  return originalEmit.apply(process, [name, data, ...args]);
};

import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { fork } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const modelsDir = path.join(process.cwd(), 'models');

let mainWindow = null;
let modelWorker = null;

/**
 * Creates the main application window with a frameless, dark-themed configuration.
 */
function createWindow() {
  nativeTheme.themeSource = 'dark';
  mainWindow = new BrowserWindow({
    width: 1000, height: 750, minWidth: 700, minHeight: 550,
    frame: false, // Frameless window for custom title bar implementation
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'dist', 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
}

app.whenReady().then(createWindow);

/**
 * Ensures the worker process is terminated when the application closes.
 */
app.on('window-all-closed', () => {
  if (modelWorker) {
    modelWorker.kill('SIGKILL');
    modelWorker = null;
  }
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (modelWorker) {
    modelWorker.kill('SIGKILL');
    modelWorker = null;
  }
});

/**
 * IPC Handler: ai-call
 * Manages the lifecycle of the model-worker and forwards requests from the renderer.
 * Using fork with system node prevents SIGTRAP crashes within the Electron runtime.
 */
ipcMain.handle('ai-call', async (event, { action, payload }) => {
  // Reset worker on new load request to ensure a clean state
  if (action === 'load' && modelWorker) {
    modelWorker.kill('SIGKILL');
    modelWorker = null;
  }

  if (!modelWorker) {
    modelWorker = fork(path.join(__dirname, 'model-worker.cjs'), [], {
      execPath: 'node', // Crucial: Run in system Node.js to avoid native module conflicts
      stdio: 'ignore'
    });

    modelWorker.on('exit', () => {
      modelWorker = null;
    });
  }

  return new Promise((resolve) => {
    const responseHandler = (msg) => {
      if (msg.type === 'loaded' && action === 'load') {
        modelWorker.off('message', responseHandler);
        resolve({ success: true });
      } else if (msg.type === 'generated' && action === 'generate') {
        modelWorker.off('message', responseHandler);
        resolve({ success: true, response: msg.response });
      } else if (msg.type === 'error') {
        modelWorker.off('message', responseHandler);
        resolve({ success: false, error: msg.error });
      } else if (msg.type === 'status') {
        event.sender.send('model-status', msg);
      }
    };

    modelWorker.on('message', responseHandler);
    modelWorker.send({ command: action, payload });
  });
});

/**
 * Basic window controls (Close, Minimize, Maximize) sent from custom React title bar.
 */
ipcMain.on('window-control', (e, action) => {
  if (mainWindow) {
    if (action === 'close') mainWindow.close();
    else if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
  }
});
