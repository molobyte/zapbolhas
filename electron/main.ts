import { app, BrowserWindow, dialog, ipcMain, screen, shell, clipboard, session, Tray, Menu, nativeImage } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { WhatsAppService } from './whatsappClient';

let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let mediaViewerWindow: BrowserWindow | null = null;
let currentMediaViewerData: Record<string, unknown> | null = null;
let waService: WhatsAppService | null = null;
let selectedDisplayId: number | null = null;
let appTray: Tray | null = null;
let isZapBolhasHidden = false;
let isSoundMuted = false;

const TRAY_ICON_FALLBACK_DATA_URL = 'data:image/png;base64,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';

function getAppIconImage(): Electron.NativeImage {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(process.resourcesPath || '', 'tray-icon.png'),
    path.join(process.cwd(), 'public', 'icon.ico'),
    path.join(process.cwd(), 'public', 'tray-icon.png'),
    path.join(__dirname, '../public/icon.ico'),
    path.join(__dirname, '../public/tray-icon.png'),
    path.join(__dirname, '../dist/icon.ico'),
    path.join(__dirname, '../dist/tray-icon.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const img = nativeImage.createFromPath(candidate);
        if (!img.isEmpty()) {
          return img;
        }
      }
    } catch {}
  }
  return nativeImage.createFromDataURL(TRAY_ICON_FALLBACK_DATA_URL);
}

async function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) {
      settingsWindow.restore();
    }
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  const targetDisplay = getTargetDisplay();
  const { x, y, width, height } = targetDisplay.workArea;
  const dialogWidth = 720;
  const dialogHeight = 510;

  settingsWindow = new BrowserWindow({
    width: dialogWidth,
    height: dialogHeight,
    x: Math.round(x + (width - dialogWidth) / 2),
    y: Math.round(y + (height - dialogHeight) / 2),
    title: 'Configurações — WhatsApp Bubbles',
    transparent: true,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    hasShadow: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWindow.setAlwaysOnTop(true, 'pop-up-menu');

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await settingsWindow.loadURL(`${devServerUrl}?view=settings`);
  } else {
    await settingsWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      query: { view: 'settings' },
    });
  }

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

async function openMediaViewerWindow(payload: Record<string, unknown>) {
  currentMediaViewerData = payload;

  if (mediaViewerWindow && !mediaViewerWindow.isDestroyed()) {
    if (mediaViewerWindow.isMinimized()) {
      mediaViewerWindow.restore();
    }
    mediaViewerWindow.webContents.send('media-viewer:data', payload);
    mediaViewerWindow.show();
    mediaViewerWindow.focus();
    return;
  }

  const targetDisplay = getTargetDisplay();
  const { x, y, width, height } = targetDisplay.workArea;
  const dialogWidth = Math.min(860, Math.round(width * 0.72));
  const dialogHeight = Math.min(640, Math.round(height * 0.76));

  mediaViewerWindow = new BrowserWindow({
    width: dialogWidth,
    height: dialogHeight,
    minWidth: 420,
    minHeight: 340,
    x: Math.round(x + (width - dialogWidth) / 2),
    y: Math.round(y + (height - dialogHeight) / 2),
    title: 'Visualizador de Mídia — WhatsApp Bubbles',
    transparent: true,
    frame: false,
    resizable: true,
    minimizable: true,
    maximizable: true,
    alwaysOnTop: true,
    hasShadow: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mediaViewerWindow.setAlwaysOnTop(true, 'pop-up-menu');

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await mediaViewerWindow.loadURL(`${devServerUrl}?view=media-viewer`);
  } else {
    await mediaViewerWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      query: { view: 'media-viewer' },
    });
  }

  mediaViewerWindow.on('closed', () => {
    mediaViewerWindow = null;
  });
}

function updateTrayMenu() {
  if (!appTray) return;

  const primary = screen.getPrimaryDisplay();
  const allDisplays = screen.getAllDisplays();
  const activeTarget = getTargetDisplay();

  const displaySubmenu: Electron.MenuItemConstructorOptions[] = allDisplays.map((d, idx) => {
    const isPrimary = d.id === primary.id;
    const namePart = d.label ? ` (${d.label})` : '';
    const label = `Tela ${idx + 1}${isPrimary ? ' (Principal)' : ''}${namePart} — ${d.bounds.width}x${d.bounds.height}`;
    return {
      label,
      type: 'radio',
      checked: d.id === activeTarget.id,
      click: () => {
        selectedDisplayId = d.id;
        const targetDisplay = getTargetDisplay();
        saveDisplayPreference(targetDisplay);
        if (mainWindow && !mainWindow.isDestroyed()) {
          positionWindowBottomRight(mainWindow);
          mainWindow.webContents.send('display:changed', d.id);
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
          settingsWindow.webContents.send('display:changed', d.id);
        }
        updateTrayMenu();
      },
    };
  });

  const contextMenu = Menu.buildFromTemplate([
    {
      label: isZapBolhasHidden ? 'Revelar ZapBolhas' : 'Esconder ZapBolhas',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:set-visibility', !isZapBolhasHidden);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Configurações',
      click: () => {
        openSettingsWindow();
      },
    },
    {
      label: 'Recarregar',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:action-refresh');
        } else if (waService) {
          waService.refresh();
        }
      },
    },
    {
      label: 'Deslogar do WhatsApp',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:action-logout');
        } else if (waService) {
          waService.logout();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Tela',
      submenu: displaySubmenu,
    },
    {
      label: 'Silenciar audio',
      type: 'checkbox',
      checked: isSoundMuted,
      click: (menuItem) => {
        isSoundMuted = menuItem.checked;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('settings:updated', { soundMuted: isSoundMuted });
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
          settingsWindow.webContents.send('settings:updated', { soundMuted: isSoundMuted });
        }
        updateTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        app.quit();
      },
    },
  ]);

  appTray.setToolTip(
    isZapBolhasHidden
      ? `ZapBolhas v${app.getVersion()} (Escondido — Clique para revelar)`
      : `ZapBolhas v${app.getVersion()} (Ativo — Clique para esconder)`
  );
  appTray.setContextMenu(contextMenu);
}

function createSystemTray() {
  if (appTray) return;
  const icon = getAppIconImage();
  appTray = new Tray(icon);

  appTray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('tray:toggle-visibility');
    }
  });

  updateTrayMenu();
}

// Largura padrão do overlay para as bolhas/conversas (evita cobrir o lado esquerdo do monitor
// onde ficam players de vídeo do navegador) e margem anti-oclusão de 4px para que o Chromium/Edge
// (NativeWindowOcclusionTrackerWin) nunca considere a janela maximizada do navegador 100% ocluída.
const DEFAULT_OVERLAY_WIDTH = 1200;
const OCCLUSION_SAFE_MARGIN_PX = 4;
let isOverlayFullWidth = false;
let requestedOverlayMinWidth = DEFAULT_OVERLAY_WIDTH;

interface SavedDisplayPref {
  displayId: number;
  label?: string;
  bounds?: { x: number; y: number; width: number; height: number };
}

function loadSavedDisplayPref(): SavedDisplayPref | null {
  try {
    const prefFile = path.join(app.getPath('userData'), 'display-pref.json');
    if (fs.existsSync(prefFile)) {
      const parsed = JSON.parse(fs.readFileSync(prefFile, 'utf-8'));
      if (typeof parsed.displayId === 'number') {
        return parsed;
      }
    }
  } catch {
    // Ignore read error
  }
  return null;
}

function saveDisplayPreference(target: Electron.Display) {
  try {
    const prefFile = path.join(app.getPath('userData'), 'display-pref.json');
    fs.writeFileSync(
      prefFile,
      JSON.stringify({
        displayId: target.id,
        label: target.label || '',
        bounds: target.bounds,
      }),
      'utf-8'
    );
  } catch {
    // Ignore write error
  }
}

function getTargetDisplay(): Electron.Display {
  const allDisplays = screen.getAllDisplays();
  if (allDisplays.length === 0) {
    return screen.getPrimaryDisplay();
  }

  const pref = loadSavedDisplayPref();
  const searchId = selectedDisplayId ?? pref?.displayId;

  if (searchId !== null && searchId !== undefined) {
    const found = allDisplays.find((d) => d.id === searchId);
    if (found) return found;
  }

  if (pref?.label) {
    const foundByLabel = allDisplays.find((d) => d.label === pref.label);
    if (foundByLabel) return foundByLabel;
  }

  if (pref?.bounds) {
    const foundByBounds = allDisplays.find(
      (d) =>
        d.bounds.width === pref.bounds?.width &&
        d.bounds.height === pref.bounds?.height &&
        d.bounds.x === pref.bounds?.x &&
        d.bounds.y === pref.bounds?.y
    );
    if (foundByBounds) return foundByBounds;
  }

  return screen.getPrimaryDisplay();
}

function positionWindowBottomRight(win: BrowserWindow) {
  if (!win || win.isDestroyed()) return;
  const targetDisplay = getTargetDisplay();
  const { x, y, width, height } = targetDisplay.workArea;
  const maxSafeWidth = Math.max(400, width - OCCLUSION_SAFE_MARGIN_PX);
  const maxSafeHeight = Math.max(400, height - OCCLUSION_SAFE_MARGIN_PX);
  const targetWidth = Math.max(DEFAULT_OVERLAY_WIDTH, requestedOverlayMinWidth);
  const overlayWidth = isOverlayFullWidth
    ? maxSafeWidth
    : Math.min(maxSafeWidth, targetWidth);
  const overlayHeight = maxSafeHeight;
  const targetX = Math.round(x + width - overlayWidth);
  const targetY = Math.round(y + height - overlayHeight);

  win.setBounds({
    x: targetX,
    y: targetY,
    width: Math.round(overlayWidth),
    height: Math.round(overlayHeight),
  });
}

function createOverlayWindow() {
  const targetDisplay = getTargetDisplay();
  selectedDisplayId = targetDisplay.id;
  const { x, y, width, height } = targetDisplay.workArea;
  const maxSafeWidth = Math.max(400, width - OCCLUSION_SAFE_MARGIN_PX);
  const maxSafeHeight = Math.max(400, height - OCCLUSION_SAFE_MARGIN_PX);
  const targetWidth = Math.max(DEFAULT_OVERLAY_WIDTH, requestedOverlayMinWidth);
  const overlayWidth = isOverlayFullWidth
    ? maxSafeWidth
    : Math.min(maxSafeWidth, targetWidth);
  const overlayHeight = maxSafeHeight;
  const targetX = Math.round(x + width - overlayWidth);
  const targetY = Math.round(y + height - overlayHeight);

  mainWindow = new BrowserWindow({
    width: overlayWidth,
    height: overlayHeight,
    x: targetX,
    y: targetY,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    icon: getAppIconImage(),
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Corrige imediatamente a limitação de altura que o Windows impõe na criação inicial do BrowserWindow
  positionWindowBottomRight(mainWindow);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
  });

  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
  }, 350);

  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
  }, 1000);

  // Garante que o overlay nunca ocupe espaço na barra de tarefas do Windows
  mainWindow.setSkipTaskbar(true);

  // Always on top above regular windows and popups
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // Critical: Default to click-through so transparent areas pass clicks to Windows desktop/apps
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  // Intercepta qualquer abertura de links externos para abrir no navegador padrão do Windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:') || url.startsWith('mailto:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    if (devServerUrl && url.startsWith(devServerUrl)) {
      return;
    }
    if (url.startsWith('http:') || url.startsWith('https:') || url.startsWith('mailto:')) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  waService = new WhatsAppService(mainWindow);

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    if (mediaViewerWindow && !mediaViewerWindow.isDestroyed()) {
      mediaViewerWindow.close();
      mediaViewerWindow = null;
    }
    mainWindow = null;
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close();
      settingsWindow = null;
    }
  });

  screen.on('display-metrics-changed', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
    updateTrayMenu();
  });

  screen.on('display-added', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
    updateTrayMenu();
  });

  screen.on('display-removed', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
    updateTrayMenu();
  });
}

function registerIpcHandlers() {
  ipcMain.on('window:set-ignore-mouse', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (ignore) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
  });

  ipcMain.on('window:set-overlay-expanded', (_event, expanded: boolean) => {
    const next = Boolean(expanded);
    if (isOverlayFullWidth === next) return;
    isOverlayFullWidth = next;
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
  });

  ipcMain.on('window:set-overlay-min-width', (_event, minWidthPx: number) => {
    const clamped = Math.max(DEFAULT_OVERLAY_WIDTH, Math.round(Number(minWidthPx) || DEFAULT_OVERLAY_WIDTH));
    if (requestedOverlayMinWidth === clamped) return;
    requestedOverlayMinWidth = clamped;
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
    }
  });

  ipcMain.on('app:quit', () => {
    app.quit();
  });

  ipcMain.handle('window:open-settings', async () => {
    await openSettingsWindow();
  });

  ipcMain.handle('window:open-media-viewer', async (_event, payload: Record<string, unknown>) => {
    await openMediaViewerWindow(payload);
  });

  ipcMain.on('window:close-media-viewer', () => {
    if (mediaViewerWindow && !mediaViewerWindow.isDestroyed()) {
      mediaViewerWindow.close();
      mediaViewerWindow = null;
    }
  });

  ipcMain.handle('window:get-media-viewer-data', () => {
    return currentMediaViewerData;
  });

  ipcMain.handle('window:get-media-viewer-bounds', () => {
    if (!mediaViewerWindow || mediaViewerWindow.isDestroyed()) return null;
    return {
      ...mediaViewerWindow.getBounds(),
      isMaximized: mediaViewerWindow.isMaximized(),
    };
  });

  ipcMain.on(
    'window:set-media-viewer-bounds',
    (_event, bounds: { x?: number; y?: number; width: number; height: number }) => {
      if (!mediaViewerWindow || mediaViewerWindow.isDestroyed()) return;
      if (mediaViewerWindow.isMaximized()) {
        mediaViewerWindow.unmaximize();
      }
      const current = mediaViewerWindow.getBounds();
      mediaViewerWindow.setBounds({
        x: typeof bounds.x === 'number' ? Math.round(bounds.x) : current.x,
        y: typeof bounds.y === 'number' ? Math.round(bounds.y) : current.y,
        width: Math.max(420, Math.round(bounds.width)),
        height: Math.max(340, Math.round(bounds.height)),
      });
    }
  );

  ipcMain.handle('window:toggle-maximize-media-viewer', () => {
    if (!mediaViewerWindow || mediaViewerWindow.isDestroyed()) return false;
    if (mediaViewerWindow.isMaximized()) {
      mediaViewerWindow.unmaximize();
      return false;
    } else {
      mediaViewerWindow.maximize();
      return true;
    }
  });

  ipcMain.handle('wa:subscribe-presence', async (_event, chatIds: string[]) => {
    if (!waService) return;
    await waService.subscribePresence(chatIds);
  });

  ipcMain.handle(
    'wa:send-chat-state',
    async (_event, payload: { chatId: string; state: 'typing' | 'recording' | 'stop' }) => {
      if (!waService || !payload?.chatId || !payload?.state) return false;
      return await waService.sendChatState(payload.chatId, payload.state);
    }
  );

  ipcMain.on('window:close-settings', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close();
      settingsWindow = null;
    }
  });

  ipcMain.on('settings:broadcast', (_event, patch: Record<string, unknown>) => {
    if (typeof patch?.soundMuted === 'boolean') {
      isSoundMuted = patch.soundMuted;
      updateTrayMenu();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:updated', patch);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('settings:updated', patch);
    }
  });

  ipcMain.on('tray:sync-state', (_event, state: { hidden?: boolean; soundMuted?: boolean }) => {
    let changed = false;
    if (typeof state?.hidden === 'boolean' && isZapBolhasHidden !== state.hidden) {
      isZapBolhasHidden = state.hidden;
      changed = true;
    }
    if (typeof state?.soundMuted === 'boolean' && isSoundMuted !== state.soundMuted) {
      isSoundMuted = state.soundMuted;
      changed = true;
    }
    if (changed) {
      updateTrayMenu();
    }
  });

  ipcMain.handle('wa:refresh', async () => {
    if (!waService) return [];
    return await waService.refresh();
  });

  ipcMain.on('window:reload', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reload();
    }
  });

  ipcMain.handle('wa:logout', async () => {
    if (!waService) return false;
    return await waService.logout();
  });

  ipcMain.handle('wa:reconnect', async () => {
    if (!waService) return { status: 'disconnected', qrDataUrl: null };
    return await waService.reconnect();
  });

  ipcMain.handle('wa:reset-session-qr', async () => {
    if (!waService) return { status: 'disconnected', qrDataUrl: null };
    return await waService.resetSessionForQr();
  });

  ipcMain.handle('window:get-displays', async () => {
    const primary = screen.getPrimaryDisplay();
    const allDisplays = screen.getAllDisplays();
    const activeTarget = getTargetDisplay();
    return {
      currentDisplayId: activeTarget.id,
      displays: allDisplays.map((d, idx) => {
        const isPrimary = d.id === primary.id;
        const namePart = d.label ? ` (${d.label})` : '';
        return {
          id: d.id,
          isPrimary,
          bounds: d.bounds,
          label: `Tela ${idx + 1}${isPrimary ? ' (Principal)' : ''}${namePart} — ${d.bounds.width}x${d.bounds.height}`,
        };
      }),
    };
  });

  ipcMain.handle('window:set-display', async (_event, displayId: number) => {
    selectedDisplayId = displayId;
    const targetDisplay = getTargetDisplay();
    saveDisplayPreference(targetDisplay);
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowBottomRight(mainWindow);
      mainWindow.webContents.send('display:changed', displayId);
    }
    updateTrayMenu();
    return true;
  });

  ipcMain.handle('wa:init', async () => {
    if (!waService) return { status: 'disconnected', qrDataUrl: null };
    return await waService.initialize();
  });

  ipcMain.handle('wa:get-status', async () => {
    if (!waService) return { status: 'disconnected', qrDataUrl: null, error: null };
    return waService.getStatus();
  });

  ipcMain.handle('wa:get-chats', async () => {
    if (!waService) return [];
    return await waService.getRecentChats();
  });

  ipcMain.handle('wa:get-messages', async (_event, chatId: string, limit?: number) => {
    if (!waService) return [];
    return await waService.getMessages(chatId, limit);
  });

  ipcMain.handle(
    'wa:get-group-participants',
    async (_event, chatId: string, query?: string, limit?: number) => {
      if (!waService) return [];
      return await waService.getGroupParticipants(chatId, query, limit || 1000);
    }
  );

  ipcMain.handle('wa:get-group-metadata', async (_event, chatId: string) => {
    if (!waService) return null;
    return await waService.getGroupMetadata(chatId);
  });

  ipcMain.handle('wa:get-saved-contacts', async (_event, query?: string) => {
    if (!waService) return [];
    return await waService.getSavedContacts(query);
  });

  ipcMain.handle('wa:get-sfx', async (_event, type: 'user' | 'group', preset = 'default') => {
    try {
      const prefix = type === 'group' ? 'group' : 'user';
      let baseName = `${prefix}-notification`;
      if (preset === 'crystal') {
        baseName = `${prefix}-crystal`;
      } else if (preset === 'pop') {
        baseName = `${prefix}-pop`;
      } else if (preset === 'custom') {
        baseName = `custom-${prefix}`;
      }

      const searchDirs = [
        path.join(app.getPath('userData'), 'sfx'),
        path.join(process.resourcesPath, 'sfx'),
        path.join(process.cwd(), 'sfx'),
        path.join(__dirname, '../sfx'),
        path.join(__dirname, '../public/sfx'),
      ];
      const exts: Array<{ ext: string; mime: string }> = [
        { ext: '.mp3', mime: 'audio/mpeg' },
        { ext: '.wav', mime: 'audio/wav' },
        { ext: '.ogg', mime: 'audio/ogg' },
      ];

      for (const dir of searchDirs) {
        for (const { ext, mime } of exts) {
          const candidate = path.join(dir, `${baseName}${ext}`);
          if (fs.existsSync(candidate)) {
            const buf = fs.readFileSync(candidate);
            return `data:${mime};base64,${buf.toString('base64')}`;
          }
        }
      }
      return null;
    } catch (err) {
      console.error('[main] Error loading sfx:', err);
      return null;
    }
  });

  ipcMain.handle('wa:select-custom-sound', async (_event, type: 'user' | 'group') => {
    try {
      const res = await dialog.showOpenDialog({
        title:
          type === 'group'
            ? 'Escolher áudio de notificação para Grupos'
            : 'Escolher áudio de notificação para Contatos',
        filters: [
          { name: 'Arquivos de Áudio', extensions: ['mp3', 'wav', 'ogg'] },
        ],
        properties: ['openFile'],
      });

      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return null;
      }

      const sourcePath = res.filePaths[0];
      const ext = path.extname(sourcePath).toLowerCase() || '.wav';
      const mime =
        ext === '.mp3' ? 'audio/mpeg' : ext === '.ogg' ? 'audio/ogg' : 'audio/wav';
      const prefix = type === 'group' ? 'group' : 'user';

      const sfxDir = path.join(app.getPath('userData'), 'sfx');
      if (!fs.existsSync(sfxDir)) {
        fs.mkdirSync(sfxDir, { recursive: true });
      }

      // Remove versões customizadas anteriores com outras extensões
      for (const oldExt of ['.mp3', '.wav', '.ogg']) {
        const oldFile = path.join(sfxDir, `custom-${prefix}${oldExt}`);
        if (fs.existsSync(oldFile)) {
          fs.unlinkSync(oldFile);
        }
      }

      const targetPath = path.join(sfxDir, `custom-${prefix}${ext}`);
      fs.copyFileSync(sourcePath, targetPath);

      const buf = fs.readFileSync(targetPath);
      return {
        fileName: path.basename(sourcePath),
        dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
      };
    } catch (err) {
      console.error('[main] Error selecting custom sound:', err);
      return null;
    }
  });

  ipcMain.handle('wa:download-media', async (_event, msgId: string) => {
    if (!waService) return null;
    return await waService.downloadMedia(msgId);
  });

  ipcMain.handle(
    'wa:save-media-as',
    async (
      _event,
      payload: {
        msgId?: string;
        dataUrl?: string;
        defaultFilename?: string;
      }
    ) => {
      try {
        let resolvedDataUrl = payload?.dataUrl || '';
        if (!resolvedDataUrl && payload?.msgId && waService) {
          resolvedDataUrl = (await waService.downloadMedia(payload.msgId)) || '';
        }
        if (!resolvedDataUrl || !resolvedDataUrl.startsWith('data:')) {
          return { saved: false, error: 'Mídia indisponível para download' };
        }

        const commaIdx = resolvedDataUrl.indexOf(',');
        if (commaIdx === -1) {
          return { saved: false, error: 'Formato de mídia inválido' };
        }
        const header = resolvedDataUrl.slice(0, commaIdx);
        const base64Data = resolvedDataUrl.slice(commaIdx + 1);
        const mimeMatch = /^data:([^;]+)/i.exec(header);
        const mime = (mimeMatch ? mimeMatch[1] : 'application/octet-stream').toLowerCase();

        const mimeToExt = (m: string): string => {
          if (m.includes('pdf')) return '.pdf';
          if (m.includes('ogg') || m.includes('opus')) return '.ogg';
          if (m.includes('mpeg') || m.includes('mp3')) return '.mp3';
          if (m.includes('wav')) return '.wav';
          if (m.includes('mp4') && m.startsWith('audio/')) return '.m4a';
          if (m.includes('aac')) return '.aac';
          if (m.includes('webm') && m.startsWith('audio/')) return '.webm';
          if (m.includes('wordprocessingml') || m.includes('msword')) return '.docx';
          if (m.includes('spreadsheetml') || m.includes('excel')) return '.xlsx';
          if (m.includes('presentationml') || m.includes('powerpoint')) return '.pptx';
          if (m.includes('zip')) return '.zip';
          if (m.includes('rar')) return '.rar';
          if (m.includes('csv')) return '.csv';
          if (m.includes('plain')) return '.txt';
          if (m.includes('png')) return '.png';
          if (m.includes('webp')) return '.webp';
          if (m.includes('gif')) return '.gif';
          if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
          if (m.includes('mp4')) return '.mp4';
          return '';
        };

        const suggestedExt = mimeToExt(mime);
        const sanitizeFilename = (name: string) =>
          name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();

        let baseName = payload?.defaultFilename
          ? sanitizeFilename(payload.defaultFilename)
          : '';
        if (!baseName) {
          const stamp = new Date()
            .toISOString()
            .replace(/[:.]/g, '-')
            .slice(0, 19);
          if (mime.startsWith('audio/')) {
            baseName = `audio-whatsapp-${stamp}${suggestedExt || '.ogg'}`;
          } else if (mime.includes('pdf')) {
            baseName = `documento-whatsapp-${stamp}.pdf`;
          } else {
            baseName = `arquivo-whatsapp-${stamp}${suggestedExt || ''}`;
          }
        } else if (suggestedExt && !path.extname(baseName)) {
          baseName = `${baseName}${suggestedExt}`;
        }

        const extWithoutDot = (path.extname(baseName) || suggestedExt || '')
          .replace(/^\./, '')
          .toLowerCase();
        const filters: Electron.FileFilter[] = [];
        if (extWithoutDot === 'pdf') {
          filters.push({ name: 'Documento PDF (*.pdf)', extensions: ['pdf'] });
        } else if (
          mime.startsWith('audio/') ||
          ['ogg', 'mp3', 'wav', 'm4a', 'aac'].includes(extWithoutDot)
        ) {
          if (extWithoutDot && extWithoutDot !== 'ogg' && extWithoutDot !== 'mp3') {
            filters.push({
              name: `Áudio (*.${extWithoutDot})`,
              extensions: [extWithoutDot],
            });
          }
          filters.push({ name: 'Áudio do WhatsApp (*.ogg)', extensions: ['ogg'] });
          filters.push({ name: 'Áudio MP3 (*.mp3)', extensions: ['mp3'] });
          filters.push({ name: 'Áudio WAV (*.wav)', extensions: ['wav'] });
        } else if (extWithoutDot) {
          filters.push({
            name: `Arquivo (*.${extWithoutDot})`,
            extensions: [extWithoutDot],
          });
        }
        filters.push({ name: 'Todos os Arquivos (*.*)', extensions: ['*'] });

        const downloadsDir = app.getPath('downloads');
        const defaultPath = path.join(downloadsDir, baseName);

        let saveRes: Electron.SaveDialogReturnValue;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(true, 'normal');
          try {
            saveRes = await dialog.showSaveDialog(mainWindow, {
              title: 'Salvar arquivo como...',
              defaultPath,
              filters,
            });
          } finally {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.setAlwaysOnTop(true, 'screen-saver');
            }
          }
        } else {
          saveRes = await dialog.showSaveDialog({
            title: 'Salvar arquivo como...',
            defaultPath,
            filters,
          });
        }

        if (saveRes.canceled || !saveRes.filePath) {
          return { saved: false };
        }

        const targetPath = saveRes.filePath;
        const targetExt = path.extname(targetPath).toLowerCase();
        const rawBuf = Buffer.from(base64Data, 'base64');

        // Se for um áudio OGG/Opus do WhatsApp e o usuário escolheu salvar como .mp3 ou .wav, converte via ffmpeg-static se disponível
        if (
          mime.startsWith('audio/') &&
          (targetExt === '.mp3' || targetExt === '.wav') &&
          suggestedExt !== targetExt
        ) {
          let converted = false;
          try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            let ffmpegPath: string | null = require('ffmpeg-static');
            if (ffmpegPath && ffmpegPath.includes('app.asar')) {
              const unpacked = ffmpegPath.replace('app.asar', 'app.asar.unpacked');
              if (fs.existsSync(unpacked)) ffmpegPath = unpacked;
            }
            if (ffmpegPath && fs.existsSync(ffmpegPath)) {
              // eslint-disable-next-line @typescript-eslint/no-var-requires
              const { execFile } = require('child_process');
              const tempIn = path.join(
                app.getPath('temp'),
                `wa_save_in_${Date.now()}_${Math.random().toString(36).slice(2)}${suggestedExt || '.ogg'}`
              );
              fs.writeFileSync(tempIn, rawBuf);
              const args =
                targetExt === '.mp3'
                  ? ['-y', '-i', tempIn, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', targetPath]
                  : ['-y', '-i', tempIn, '-vn', targetPath];
              converted = await new Promise<boolean>((resolve) => {
                execFile(ffmpegPath!, args, { timeout: 20000 }, (err: Error | null) => {
                  try {
                    if (fs.existsSync(tempIn)) fs.unlinkSync(tempIn);
                  } catch {}
                  resolve(!err && fs.existsSync(targetPath));
                });
              });
            }
          } catch {}

          if (!converted) {
            fs.writeFileSync(targetPath, rawBuf);
          }
        } else {
          fs.writeFileSync(targetPath, rawBuf);
        }

        return { saved: true, filePath: targetPath };
      } catch (err) {
        console.error('[main] Error saving media as:', err);
        return {
          saved: false,
          error: err instanceof Error ? err.message : 'Erro ao salvar arquivo',
        };
      }
    }
  );

  ipcMain.handle('wa:open-saved-file', async (_event, filePath: string) => {
    try {
      if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
        return false;
      }
      const errMsg = await shell.openPath(filePath);
      return !errMsg;
    } catch (err) {
      console.error('[main] Error opening saved file:', err);
      return false;
    }
  });

  ipcMain.handle('wa:show-item-in-folder', async (_event, filePath: string) => {
    try {
      if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
        return false;
      }
      shell.showItemInFolder(filePath);
      return true;
    } catch (err) {
      console.error('[main] Error showing item in folder:', err);
      return false;
    }
  });

  ipcMain.handle('wa:open-external-image', async (_event, dataUrl: string) => {
    try {
      const match = /^data:(image|video)\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
      if (!match) return false;
      const mediaKind = match[1];
      const subtype = match[2];
      const ext =
        mediaKind === 'video'
          ? subtype === 'webm'
            ? 'webm'
            : 'mp4'
          : subtype === 'jpeg'
          ? 'jpg'
          : subtype === 'webp'
          ? 'webp'
          : 'png';
      const base64Data = match[3];
      const tempDir = path.join(app.getPath('temp'), 'whatsapp-bubbles-images');
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      const prefix = mediaKind === 'video' ? 'wa-vid' : 'wa-img';
      const filePath = path.join(tempDir, `${prefix}-${Date.now()}.${ext}`);
      fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
      await shell.openPath(filePath);
      return true;
    } catch (err) {
      console.error('[main] Error opening external media:', err);
      return false;
    }
  });

  ipcMain.handle('wa:open-external-url', async (_event, rawUrl: string) => {
    try {
      if (!rawUrl || typeof rawUrl !== 'string') return false;
      let target = rawUrl.trim();
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) {
        target = `https://${target}`;
      }
      await shell.openExternal(target);
      return true;
    } catch (err) {
      console.error('[main] Error opening external url:', err);
      return false;
    }
  });

  const linkPreviewCache = new Map<string, any>();

  const fetchJsonWithTimeout = async (url: string, timeoutMs = 5500): Promise<any | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) WhatsAppBubbles/1.0',
          Accept: 'application/json',
        },
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const decodeHtmlEntities = (str: string): string => {
    return str
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?[^>]+(>|$)/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&mdash;/g, '—')
      .replace(/&ndash;/g, '–')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
      .trim();
  };

  ipcMain.handle('wa:fetch-link-preview', async (_event, rawUrl: string) => {
    try {
      if (!rawUrl || typeof rawUrl !== 'string') return null;
      let target = rawUrl.trim();
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) {
        target = `https://${target}`;
      }

      if (linkPreviewCache.has(target)) {
        return linkPreviewCache.get(target);
      }

      // 1. YouTube detection
      const ytMatch =
        /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i.exec(
          target
        );
      if (ytMatch && ytMatch[1]) {
        const videoId = ytMatch[1];
        const cacheKey = `yt:${videoId}`;
        if (linkPreviewCache.has(cacheKey)) {
          return linkPreviewCache.get(cacheKey);
        }

        const canonicalYtUrl = `https://www.youtube.com/watch?v=${videoId}`;
        const oembed =
          (await fetchJsonWithTimeout(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalYtUrl)}&format=json`
          )) ||
          (await fetchJsonWithTimeout(
            `https://noembed.com/embed?url=${encodeURIComponent(canonicalYtUrl)}`
          ));

        const preview = {
          provider: 'youtube' as const,
          url: target,
          videoId,
          title: oembed?.title || 'Vídeo do YouTube',
          authorName: oembed?.author_name || 'YouTube',
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          mediaType: 'video' as const,
        };

        linkPreviewCache.set(cacheKey, preview);
        linkPreviewCache.set(target, preview);
        return preview;
      }

      // 2. Twitter / X detection
      const twMatch =
        /(?:twitter\.com|x\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/(?:([^/?#]+)\/status(?:es)?\/|i\/(?:web\/)?status\/)(\d+)/i.exec(
          target
        );
      if (twMatch && twMatch[2]) {
        const urlHandle = twMatch[1] && twMatch[1].toLowerCase() !== 'i' ? twMatch[1] : undefined;
        const tweetId = twMatch[2];
        const cacheKey = `tw:${tweetId}`;
        if (linkPreviewCache.has(cacheKey)) {
          return linkPreviewCache.get(cacheKey);
        }

        // Try FxTwitter public API first (returns avatar, name, handle, full text, media)
        const fxData = await fetchJsonWithTimeout(`https://api.fxtwitter.com/status/${tweetId}`);
        if (fxData?.tweet) {
          const t = fxData.tweet;
          const hasVideo = Boolean(t.media?.videos?.length);
          const hasPhoto = Boolean(t.media?.photos?.length);
          const thumb =
            t.media?.photos?.[0]?.url ||
            t.media?.videos?.[0]?.thumbnail_url ||
            t.media?.mosaic?.formats?.jpeg ||
            undefined;

          const preview = {
            provider: 'twitter' as const,
            url: target,
            tweetId,
            authorName: t.author?.name || urlHandle || 'Post no X',
            authorHandle: t.author?.screen_name
              ? `@${t.author.screen_name}`
              : urlHandle
              ? `@${urlHandle}`
              : undefined,
            authorAvatar: t.author?.avatar_url || undefined,
            description: t.text || '',
            thumbnailUrl: thumb,
            mediaType: hasVideo ? ('video' as const) : hasPhoto ? ('photo' as const) : undefined,
          };

          linkPreviewCache.set(cacheKey, preview);
          linkPreviewCache.set(target, preview);
          return preview;
        }

        // Fallback 1: VxTwitter API
        const vxData = await fetchJsonWithTimeout(
          `https://api.vxtwitter.com/Twitter/status/${tweetId}`
        );
        if (vxData && (vxData.text || vxData.user_name)) {
          const firstMedia = vxData.media_extended?.[0];
          const isVid = firstMedia?.type === 'video' || firstMedia?.type === 'gif';
          const thumb =
            firstMedia?.thumbnail_url || firstMedia?.url || vxData.mediaURLs?.[0] || undefined;

          const preview = {
            provider: 'twitter' as const,
            url: target,
            tweetId,
            authorName: vxData.user_name || urlHandle || 'Post no X',
            authorHandle: vxData.user_screen_name
              ? `@${vxData.user_screen_name}`
              : urlHandle
              ? `@${urlHandle}`
              : undefined,
            authorAvatar: vxData.user_profile_image_url || undefined,
            description: vxData.text || '',
            thumbnailUrl: thumb,
            mediaType: isVid ? ('video' as const) : thumb ? ('photo' as const) : undefined,
          };

          linkPreviewCache.set(cacheKey, preview);
          linkPreviewCache.set(target, preview);
          return preview;
        }

        // Fallback 2: Official Twitter oEmbed
        const oembed = await fetchJsonWithTimeout(
          `https://publish.twitter.com/oembed?url=${encodeURIComponent(
            `https://twitter.com/i/status/${tweetId}`
          )}&omit_script=true`
        );
        if (oembed) {
          let tweetText = '';
          if (typeof oembed.html === 'string') {
            const pMatch = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(oembed.html);
            if (pMatch && pMatch[1]) {
              tweetText = decodeHtmlEntities(pMatch[1]);
            }
          }
          let handleFromAuthorUrl = urlHandle ? `@${urlHandle}` : undefined;
          if (typeof oembed.author_url === 'string') {
            const m = /(?:twitter\.com|x\.com)\/([^/?#]+)/i.exec(oembed.author_url);
            if (m && m[1]) handleFromAuthorUrl = `@${m[1]}`;
          }

          const preview = {
            provider: 'twitter' as const,
            url: target,
            tweetId,
            authorName: oembed.author_name || urlHandle || 'Post no X',
            authorHandle: handleFromAuthorUrl,
            description: tweetText,
          };

          linkPreviewCache.set(cacheKey, preview);
          linkPreviewCache.set(target, preview);
          return preview;
        }
      }

      return null;
    } catch (err) {
      console.error('[main] Error fetching link preview:', err);
      return null;
    }
  });

  ipcMain.handle(
    'wa:forward-messages',
    async (
      _event,
      payload: { targetChatId: string; messageIds: string[] }
    ) => {
      if (!waService) return { success: false, forwardedCount: 0 };
      return await waService.forwardMessages(payload);
    }
  );

  ipcMain.handle(
    'wa:delete-messages',
    async (
      _event,
      payload: { chatId: string; messageIds: string[]; everyone?: boolean }
    ) => {
      if (!waService) return { success: false, deletedCount: 0 };
      return await waService.deleteMessages(payload);
    }
  );

  ipcMain.handle(
    'wa:send-message',
    async (
      _event,
      payload: { chatId: string; text: string; quotedMessageId?: string; mentions?: string[] }
    ) => {
      if (!waService) return null;
      return await waService.sendMessage(payload);
    }
  );

  ipcMain.handle(
    'wa:send-sticker',
    async (
      _event,
      payload: {
        chatId: string;
        stickerDataUrl: string;
        quotedMessageId?: string;
        stickerAudioDataUrl?: string;
        stickerAudioDuration?: number;
        stickerAudioMeta?: Record<string, unknown>;
      }
    ) => {
      if (!waService) return null;
      return await waService.sendSticker(payload as any);
    }
  );

  ipcMain.handle('wa:download-sticker-audio', async (_event, msgId: string) => {
    if (!waService || !msgId) return null;
    return await waService.downloadStickerAudio(msgId);
  });

  ipcMain.handle('wa:select-sticker-audio-file', async () => {
    try {
      const res = await dialog.showOpenDialog({
        title: 'Selecionar Áudio para Figurinha (até 10s)',
        filters: [
          {
            name: 'Arquivos de Áudio',
            extensions: ['mp3', 'ogg', 'opus', 'wav', 'm4a', 'webm', 'aac'],
          },
        ],
        properties: ['openFile'],
      });

      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return null;
      }

      const filePath = res.filePaths[0];
      const buf = fs.readFileSync(filePath);
      const ext = (path.extname(filePath) || '').toLowerCase();
      let mime = 'audio/mpeg';
      if (ext === '.ogg' || ext === '.opus') mime = 'audio/ogg; codecs=opus';
      else if (ext === '.wav') mime = 'audio/wav';
      else if (ext === '.m4a' || ext === '.aac') mime = 'audio/mp4';
      else if (ext === '.webm') mime = 'audio/webm';

      return {
        dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        filename: path.basename(filePath),
      };
    } catch (err) {
      console.error('[main] Error selecting sticker audio file:', err);
      return null;
    }
  });

  ipcMain.handle(
    'wa:send-media',
    async (
      _event,
      payload: {
        chatId: string;
        mediaDataUrl: string;
        caption?: string;
        filename?: string;
        quotedMessageId?: string;
        mentions?: string[];
        sendAudioAsVoice?: boolean;
      }
    ) => {
      if (!waService) return null;
      return await waService.sendMedia(payload);
    }
  );

  ipcMain.handle('wa:select-media-file', async () => {
    try {
      const res = await dialog.showOpenDialog({
        title: 'Selecionar Imagem ou Vídeo',
        filters: [
          {
            name: 'Imagens e Vídeos',
            extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'mov', 'webm', 'mkv', 'avi'],
          },
        ],
        properties: ['openFile'],
      });

      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return null;
      }

      const filePath = res.filePaths[0];
      const buf = fs.readFileSync(filePath);
      const ext = (path.extname(filePath) || '').toLowerCase();
      let mime = 'image/jpeg';
      if (ext === '.png') mime = 'image/png';
      else if (ext === '.webp') mime = 'image/webp';
      else if (ext === '.gif') mime = 'image/gif';
      else if (ext === '.mp4') mime = 'video/mp4';
      else if (ext === '.mov') mime = 'video/quicktime';
      else if (ext === '.webm') mime = 'video/webm';
      else if (ext === '.mkv') mime = 'video/x-matroska';
      else if (ext === '.avi') mime = 'video/x-msvideo';

      const filename = path.basename(filePath);
      const isVideo = mime.startsWith('video/');
      const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image';
      const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;

      return {
        dataUrl,
        mediaType,
        filename,
      };
    } catch (err) {
      console.error('[main] Error selecting media file:', err);
      return null;
    }
  });

  ipcMain.handle('wa:read-clipboard-image', async () => {
    try {
      const items = await clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = (await item.getType(imgType)) as Blob;
          if (blob && typeof blob.arrayBuffer === 'function') {
            const arrayBuf = await blob.arrayBuffer();
            if (arrayBuf.byteLength > 0) {
              const buf = Buffer.from(arrayBuf);
              const ext =
                imgType.includes('jpeg') || imgType.includes('jpg')
                  ? 'jpg'
                  : imgType.includes('webp')
                  ? 'webp'
                  : imgType.includes('gif')
                  ? 'gif'
                  : 'png';
              return {
                dataUrl: `data:${imgType};base64,${buf.toString('base64')}`,
                mediaType: 'image' as const,
                filename: `clipboard.${ext}`,
              };
            }
          }
        }
      }
      return null;
    } catch (err) {
      console.error('[main] Erro ao ler imagem da área de transferência:', err);
      return null;
    }
  });

  ipcMain.handle('wa:get-whatsapp-stickers', async () => {
    if (!waService) return [];
    return await waService.getWhatsAppStickers();
  });

  const getUserStickersDir = () => {
    const dir = path.join(app.getPath('userData'), 'stickers');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  };

  const extToMime = (ext: string): string => {
    const clean = ext.toLowerCase();
    if (clean === '.webp') return 'image/webp';
    if (clean === '.png') return 'image/png';
    if (clean === '.gif') return 'image/gif';
    return 'image/jpeg';
  };

  ipcMain.handle('wa:get-user-stickers', async () => {
    try {
      const userDir = getUserStickersDir();
      const defaultDirs = [
        path.join(process.resourcesPath, 'stickers'),
        path.join(process.cwd(), 'stickers'),
      ];

      const foundFiles = new Map<string, string>();

      // Lê primeiro os stickers do usuário salvos em userData
      if (fs.existsSync(userDir)) {
        for (const f of fs.readdirSync(userDir)) {
          if (/\.(webp|png|jpg|jpeg|gif)$/i.test(f)) {
            foundFiles.set(f, path.join(userDir, f));
          }
        }
      }

      // Lê stickers empacotados padrão
      for (const defDir of defaultDirs) {
        if (fs.existsSync(defDir)) {
          for (const f of fs.readdirSync(defDir)) {
            if (/\.(webp|png|jpg|jpeg|gif)$/i.test(f) && !foundFiles.has(f)) {
              foundFiles.set(f, path.join(defDir, f));
            }
          }
        }
      }

      const withStats = Array.from(foundFiles.entries())
        .map(([fileName, fullPath]) => {
          const stat = fs.statSync(fullPath);
          return { fileName, fullPath, mtime: stat.mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);

      return withStats.map(({ fileName, fullPath }) => {
        const ext = path.extname(fileName);
        const mime = extToMime(ext);
        const buf = fs.readFileSync(fullPath);
        let stickerAudio: Record<string, unknown> | undefined;
        try {
          const sidecarPath = `${fullPath}.audio.json`;
          if (fs.existsSync(sidecarPath)) {
            const parsed = JSON.parse(fs.readFileSync(sidecarPath, 'utf-8'));
            if (parsed && typeof parsed === 'object') {
              stickerAudio = parsed;
            }
          }
        } catch {}
        return {
          id: fileName,
          name: path.basename(fileName, ext),
          dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
          source: 'library' as const,
          ...(stickerAudio ? { stickerAudio } : {}),
        };
      });
    } catch (err) {
      console.error('[main] Error loading user stickers:', err);
      return [];
    }
  });

  ipcMain.handle('wa:import-stickers', async () => {
    try {
      const res = await dialog.showOpenDialog({
        title: 'Adicionar Figurinhas da sua Biblioteca',
        filters: [
          {
            name: 'Figurinhas e Imagens (.webp, .png, .jpg, .gif)',
            extensions: ['webp', 'png', 'jpg', 'jpeg', 'gif'],
          },
        ],
        properties: ['openFile', 'multiSelections'],
      });

      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return [];
      }

      const dir = getUserStickersDir();
      const imported: Array<{
        id: string;
        name: string;
        dataUrl: string;
        source: 'library';
      }> = [];

      for (const srcPath of res.filePaths) {
        const buf = fs.readFileSync(srcPath);
        const ext = (path.extname(srcPath) || '.webp').toLowerCase();
        const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 14);
        const targetFileName = `sticker-${hash}${ext}`;
        const targetPath = path.join(dir, targetFileName);
        fs.writeFileSync(targetPath, buf);

        const mime = extToMime(ext);
        imported.push({
          id: targetFileName,
          name: path.basename(srcPath, ext),
          dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
          source: 'library',
        });
      }

      return imported;
    } catch (err) {
      console.error('[main] Error importing stickers:', err);
      return [];
    }
  });

  ipcMain.handle(
    'wa:save-sticker-to-library',
    async (
      _event,
      payload:
        | string
        | {
            dataUrl: string;
            audioDataUrl?: string;
            audioDuration?: number;
            stickerAudioMeta?: Record<string, unknown>;
          }
    ) => {
      try {
        const dataUrl = typeof payload === 'string' ? payload : payload?.dataUrl;
        if (!dataUrl) return null;
        const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
        if (!match) return null;
        const subtype = match[1].toLowerCase();
        const base64Data = match[2];
        const ext =
          subtype === 'webp'
            ? '.webp'
            : subtype === 'png'
            ? '.png'
            : subtype === 'gif'
            ? '.gif'
            : '.jpg';
        const buf = Buffer.from(base64Data, 'base64');
        const audioDataUrl = typeof payload === 'object' ? payload?.audioDataUrl : undefined;
        const audioDuration = typeof payload === 'object' ? payload?.audioDuration : undefined;
        const stickerAudioMeta = typeof payload === 'object' ? payload?.stickerAudioMeta : undefined;

        const hashInput = audioDataUrl ? Buffer.concat([buf, Buffer.from(audioDataUrl.slice(0, 256))]) : buf;
        const hash = crypto.createHash('sha1').update(hashInput).digest('hex').slice(0, 14);
        const dir = getUserStickersDir();
        const targetFileName = `sticker-${hash}${ext}`;
        const targetPath = path.join(dir, targetFileName);
        fs.writeFileSync(targetPath, buf);

        let stickerAudio: Record<string, unknown> | undefined;
        if (audioDataUrl || stickerAudioMeta) {
          const durSec =
            typeof audioDuration === 'number' && audioDuration > 0
              ? Math.min(10, Math.round(audioDuration))
              : typeof (stickerAudioMeta as any)?.durationSeconds === 'number'
              ? Math.min(10, Math.round((stickerAudioMeta as any).durationSeconds))
              : undefined;
          stickerAudio = {
            ...(stickerAudioMeta || {}),
            ...(audioDataUrl ? { audioUrl: audioDataUrl } : {}),
            ...(durSec ? { durationSeconds: durSec, duration: `0:${String(durSec).padStart(2, '0')}` } : {}),
          };
          try {
            fs.writeFileSync(`${targetPath}.audio.json`, JSON.stringify(stickerAudio), 'utf-8');
          } catch {}
        }

        return {
          id: targetFileName,
          name: `Figurinha ${hash.slice(0, 6)}`,
          dataUrl,
          source: 'library' as const,
          ...(stickerAudio ? { stickerAudio } : {}),
        };
      } catch (err) {
        console.error('[main] Error saving sticker to library:', err);
        return null;
      }
    }
  );

  ipcMain.handle('wa:delete-user-sticker', async (_event, stickerId: string) => {
    try {
      const dir = getUserStickersDir();
      const safeName = path.basename(stickerId);
      const targetPath = path.join(dir, safeName);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      const sidecarPath = `${targetPath}.audio.json`;
      if (fs.existsSync(sidecarPath)) {
        fs.unlinkSync(sidecarPath);
      }
      return true;
    } catch (err) {
      console.error('[main] Error deleting user sticker:', err);
      return false;
    }
  });

  ipcMain.handle('wa:mark-as-read', async (_event, chatId: string) => {
    if (!waService) return;
    await waService.markAsRead(chatId);
  });

  ipcMain.handle('wa:mark-as-unread', async (_event, chatId: string) => {
    if (!waService) return;
    await waService.markAsUnread(chatId);
  });

  ipcMain.handle(
    'wa:send-reaction',
    async (_event, payload: { chatId: string; messageId: string; reaction: string }) => {
      if (!waService) return false;
      const { chatId, messageId, reaction } = payload || {};
      return waService.sendReaction(chatId, messageId, reaction);
    }
  );

  ipcMain.handle(
    'wa:vote-poll',
    async (
      _event,
      payload: { chatId: string; messageId: string; selectedLocalIds: number[] }
    ) => {
      if (!waService) return { success: false };
      const { chatId, messageId, selectedLocalIds } = payload || {};
      return waService.votePoll(chatId, messageId, Array.isArray(selectedLocalIds) ? selectedLocalIds : []);
    }
  );

  ipcMain.handle('wa:get-high-res-pic', async (_event, chatId: string) => {
    if (!waService) return null;
    return waService.getHighResProfilePic(chatId);
  });

  ipcMain.handle('wa:toggle-mute', async (_event, payload: { chatId: string; mute?: boolean }) => {
    if (!waService) return false;
    const { chatId, mute } = payload || {};
    return waService.toggleMute(chatId, mute);
  });
}

app.whenReady().then(() => {
  // Concede permissão de microfone/mídia automaticamente para a gravação de áudio no Electron
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    if (permission === 'media') return true;
    return true;
  });
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media') {
      callback(true);
      return;
    }
    callback(true);
  });

  registerIpcHandlers();
  createOverlayWindow();
  createSystemTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createOverlayWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
