import { BrowserWindow, app } from 'electron';
import { Client, LocalAuth, MessageMedia } from 'whatsapp-web.js';
import * as QRCode from 'qrcode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execFile } from 'child_process';

let ffmpegExecutablePath: string | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  ffmpegExecutablePath = require('ffmpeg-static');
  if (ffmpegExecutablePath && ffmpegExecutablePath.includes('app.asar')) {
    const unpacked = ffmpegExecutablePath.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) {
      ffmpegExecutablePath = unpacked;
    }
  }
} catch (err) {
  console.warn('[WhatsAppService] ffmpeg-static não disponível:', err);
}

async function convertAudioToWhatsAppVoiceOgg(
  inputBuffer: Buffer
): Promise<{ buffer: Buffer; isOgg: boolean }> {
  if (!ffmpegExecutablePath || !fs.existsSync(ffmpegExecutablePath)) {
    return { buffer: inputBuffer, isOgg: false };
  }

  const tempInput = path.join(
    os.tmpdir(),
    `wa_voice_in_${Date.now()}_${Math.random().toString(36).slice(2)}.webm`
  );
  const tempOutput = path.join(
    os.tmpdir(),
    `wa_voice_out_${Date.now()}_${Math.random().toString(36).slice(2)}.ogg`
  );

  try {
    fs.writeFileSync(tempInput, inputBuffer);
  } catch (err) {
    console.error('[WhatsAppService] Falha ao escrever tempInput para áudio:', err);
    return { buffer: inputBuffer, isOgg: false };
  }

  return new Promise<{ buffer: Buffer; isOgg: boolean }>((resolve) => {
    // Transcodifica para Opus mono 48kHz em container OGG limpo.
    // O WhatsApp no iOS (iPhone) exige estritamente áudio Opus em 48.000 Hz (48kHz) mono
    // com timestamps limpos (-avoid_negative_ts make_zero) e sem metadados (-map_metadata -1).
    // Taxas diferentes como 16kHz quebram o decodificador CoreAudio/AVFoundation no iOS,
    // disparando o erro "Este áudio não está mais disponível. Peça para reenviá-lo".
    execFile(
      ffmpegExecutablePath!,
      [
        '-y',
        '-i',
        tempInput,
        '-vn',
        '-c:a',
        'libopus',
        '-b:a',
        '32k',
        '-vbr',
        'on',
        '-ar',
        '48000',
        '-ac',
        '1',
        '-application',
        'voip',
        '-avoid_negative_ts',
        'make_zero',
        '-map_metadata',
        '-1',
        '-f',
        'ogg',
        tempOutput,
      ],
      { timeout: 15000 },
      (err, _stdout, stderr) => {
        try {
          if (fs.existsSync(tempInput)) fs.unlinkSync(tempInput);
        } catch {}

        if (err) {
          console.error('[WhatsAppService] Erro ao converter áudio com ffmpeg:', err, stderr);
          try {
            if (fs.existsSync(tempOutput)) fs.unlinkSync(tempOutput);
          } catch {}
          resolve({ buffer: inputBuffer, isOgg: false });
          return;
        }

        try {
          if (fs.existsSync(tempOutput)) {
            const outBuf = fs.readFileSync(tempOutput);
            try {
              fs.unlinkSync(tempOutput);
            } catch {}
            resolve({ buffer: outBuf, isOgg: true });
            return;
          }
        } catch (readErr) {
          console.error('[WhatsAppService] Falha ao ler arquivo OGG convertido:', readErr);
        }
        resolve({ buffer: inputBuffer, isOgg: false });
      }
    );
  });
}

async function convertAudioToStickerAudioOgg(
  inputBuffer: Buffer,
  inputExt = '.webm'
): Promise<{ buffer: Buffer; isOgg: boolean }> {
  if (!ffmpegExecutablePath || !fs.existsSync(ffmpegExecutablePath)) {
    return { buffer: inputBuffer, isOgg: false };
  }

  const safeExt = inputExt.startsWith('.') ? inputExt : `.${inputExt}`;
  const tempInput = path.join(
    os.tmpdir(),
    `wa_stkaudio_in_${Date.now()}_${Math.random().toString(36).slice(2)}${safeExt}`
  );
  const tempOutput = path.join(
    os.tmpdir(),
    `wa_stkaudio_out_${Date.now()}_${Math.random().toString(36).slice(2)}.ogg`
  );

  try {
    fs.writeFileSync(tempInput, inputBuffer);
  } catch (err) {
    console.error('[WhatsAppService] Falha ao escrever tempInput para áudio da figurinha:', err);
    return { buffer: inputBuffer, isOgg: false };
  }

  return new Promise<{ buffer: Buffer; isOgg: boolean }>((resolve) => {
    // Limita a 10 segundos (padrão WhatsApp Sound Stickers) em Opus mono 48kHz OGG limpo
    execFile(
      ffmpegExecutablePath!,
      [
        '-y',
        '-i',
        tempInput,
        '-t',
        '10',
        '-vn',
        '-c:a',
        'libopus',
        '-b:a',
        '32k',
        '-vbr',
        'on',
        '-ar',
        '48000',
        '-ac',
        '1',
        '-application',
        'voip',
        '-avoid_negative_ts',
        'make_zero',
        '-map_metadata',
        '-1',
        '-f',
        'ogg',
        tempOutput,
      ],
      { timeout: 15000 },
      (err, _stdout, stderr) => {
        try {
          if (fs.existsSync(tempInput)) fs.unlinkSync(tempInput);
        } catch {}

        if (err) {
          console.error('[WhatsAppService] Erro ao converter áudio de figurinha:', err, stderr);
          try {
            if (fs.existsSync(tempOutput)) fs.unlinkSync(tempOutput);
          } catch {}
          resolve({ buffer: inputBuffer, isOgg: false });
          return;
        }

        try {
          if (fs.existsSync(tempOutput)) {
            const outBuf = fs.readFileSync(tempOutput);
            try {
              fs.unlinkSync(tempOutput);
            } catch {}
            resolve({ buffer: outBuf, isOgg: true });
            return;
          }
        } catch (readErr) {
          console.error('[WhatsAppService] Falha ao ler OGG da figurinha:', readErr);
        }
        resolve({ buffer: inputBuffer, isOgg: false });
      }
    );
  });
}

export interface StickerAudioDescriptor {
  audioUrl?: string;
  duration?: string;
  durationSeconds?: number;
  mimetype?: string;
  directPath?: string | null;
  deprecatedMms3Url?: string | null;
  mediaKey?: string | null;
  mediaKeyTimestamp?: number;
  filehash?: string;
  encFilehash?: string;
  size?: number;
}

export interface FormattedChatSummary {
  id: string;
  name: string;
  parentName?: string;
  avatar: string;
  parentAvatar?: string;
  unreadCount: number;
  isMarkedUnread?: boolean;
  isGroup: boolean;
  isMuted?: boolean;
  hasMention?: boolean;
  isPinned?: boolean;
  timestamp?: number;
  lastMessage: {
    text: string;
    senderName?: string;
    mediaType: 'text' | 'sticker' | 'photo' | 'video' | 'audio';
    hasAudio?: boolean;
    fromMe?: boolean;
    ack?: 'sent' | 'delivered' | 'read';
    duration?: string;
    timestamp: string;
    timestampMs?: number;
  };
}

export interface FormattedChatMessage {
  id: string;
  chatId: string;
  text: string;
  timestamp: string;
  dateLabel?: string;
  fromMe: boolean;
  type: 'text' | 'audio' | 'image' | 'video' | 'sticker' | 'document' | 'poll';
  isViewOnce?: boolean;
  senderName?: string;
  senderColor?: string;
  senderAvatar?: string;
  imageUrl?: string;
  videoUrl?: string;
  mediaDuration?: string;
  isHdLoaded?: boolean;
  ack?: 'sent' | 'delivered' | 'read';
  quotedMessage?: {
    id: string;
    author: string;
    authorColor?: string;
    text: string;
    fromMe?: boolean;
  };
  reaction?: string;
  reactions?: Array<{
    emoji: string;
    count: number;
    fromMe?: boolean;
    senders?: Array<{
      id: string;
      name?: string;
      avatar?: string;
      fromMe?: boolean;
      timestamp?: number;
    }>;
  }>;
  audioData?: {
    duration: string;
    durationSeconds: number;
    audioUrl?: string;
    senderAvatar: string;
    waveform: number[];
    filename?: string;
  };
  stickerAudio?: StickerAudioDescriptor;
  documentData?: {
    filename: string;
    mimetype: string;
    filesize?: number;
    pageCount?: number;
  };
  pollData?: {
    question: string;
    options: Array<{
      localId: number;
      name: string;
      count: number;
      selectedByMe: boolean;
      voters: Array<{
        id: string;
        name: string;
        avatar?: string;
        fromMe: boolean;
        timestamp?: number;
      }>;
    }>;
    allowMultipleAnswers: boolean;
    selectableOptionsCount: number;
    totalVotes: number;
  };
  mentions?: string[];
}

function findBrowserExecutable(): string | undefined {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe')
      : '',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function formatTime(unixSeconds: number): string {
  if (!unixSeconds) return '';
  const date = new Date(unixSeconds * 1000);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function formatDateLabel(unixSeconds: number): string {
  if (!unixSeconds) return 'Hoje';
  const msgDate = new Date(unixSeconds * 1000);
  const now = new Date();

  const isSameDay = (d1: Date, d2: Date) =>
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate();

  if (isSameDay(msgDate, now)) return 'Hoje';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(msgDate, yesterday)) return 'Ontem';

  const dd = String(msgDate.getDate()).padStart(2, '0');
  const mm = String(msgDate.getMonth() + 1).padStart(2, '0');
  const yyyy = msgDate.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDuration(seconds: number): string {
  const s = Math.max(1, Math.round(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, '0');
  return `${mins}:${rem}`;
}

function generateDeterministicWaveform(seed: string, length = 34): number[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < length; i++) {
    const val = Math.abs(Math.sin(hash + i * 0.7) * 0.75 + Math.cos(i * 1.3) * 0.25);
    bars.push(Math.max(0.18, Math.min(1, Number(val.toFixed(2)))));
  }
  return bars;
}

function pickSenderColor(seed: string): string {
  const cleanSeed = (seed || '').replace(/^~/, '').trim();
  const palette = ['#53BDEB', '#06CF9C', '#E59866', '#F472B6', '#A78BFA', '#FBBF24'];
  let hash = 0;
  for (let i = 0; i < cleanSeed.length; i++) {
    hash = (hash << 5) - hash + cleanSeed.charCodeAt(i);
    hash |= 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

function createInitialsAvatarDataUrl(name: string): string {
  const safeName =
    typeof name === 'string'
      ? typeof (name as any).toWellFormed === 'function'
        ? (name as any).toWellFormed()
        : name.replace(/[\uD800-\uDFFF]/g, '')
      : '';

  // Remove diacríticos e mantém apenas letras e números ASCII limpos
  const clean = safeName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, '')
    .trim();

  let initials = 'WA';
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2 && parts[0][0] && parts[1][0]) {
      initials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else {
      initials = clean.slice(0, 2).toUpperCase();
    }
  }

  // Garante que initials contenha exclusivamente caracteres alfanuméricos seguros
  initials = initials.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || 'WA';

  const bgColors = ['#005C4B', '#1F2C34', '#025144', '#2A3942', '#128C7E'];
  let hash = 0;
  for (let i = 0; i < safeName.length; i++) {
    hash = safeName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const bg = bgColors[Math.abs(hash) % bgColors.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#E9EDEF" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="600">${initials}</text></svg>`;

  try {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  } catch (_) {
    return `data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2280%22%20height%3D%2280%22%20viewBox%3D%220%200%2080%2080%22%3E%3Crect%20width%3D%2280%22%20height%3D%2280%22%20rx%3D%2240%22%20fill%3D%22%23005C4B%22%2F%3E%3Ctext%20x%3D%2250%25%22%20y%3D%2254%25%22%20dominant-baseline%3D%22middle%22%20text-anchor%3D%22middle%22%20fill%3D%22%23E9EDEF%22%20font-family%3D%22Segoe%20UI%2C%20Arial%2C%20sans-serif%22%20font-size%3D%2228%22%20font-weight%3D%22600%22%3EWA%3C%2Ftext%3E%3C%2Fsvg%3E`;
  }
}

function isRawMediaBase64OrKey(str?: string | null): boolean {
  if (!str || typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (/\s/.test(trimmed)) return false;

  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:video/') ||
    trimmed.startsWith('/9j/') ||
    trimmed.startsWith('iVBORw0KGgo') ||
    trimmed.startsWith('R0lGODlh') ||
    trimmed.startsWith('UklGR')
  ) {
    return true;
  }

  if (trimmed.length < 32) return false;
  if (/^[A-Za-zÀ-ÿ]+$/.test(trimmed)) return false;

  const uniqueChars = new Set(trimmed);
  if (uniqueChars.size <= 5) return false;

  if (/^[A-Za-z0-9+/=]{40,70}$/.test(trimmed) && trimmed.endsWith('=') && /[0-9]/.test(trimmed)) {
    return true;
  }

  if (trimmed.length >= 100 && /^[A-Za-z0-9+/=]+$/.test(trimmed)) {
    const hasSymbols = /[+/=]/.test(trimmed);
    const hasDigits = /[0-9]/.test(trimmed);
    const hasUpper = /[A-Z]/.test(trimmed);
    const hasLower = /[a-z]/.test(trimmed);
    if (hasDigits && (hasSymbols || (hasUpper && hasLower))) {
      return true;
    }
  }

  return false;
}

function mapAck(ack?: number): 'sent' | 'delivered' | 'read' {
  if (ack && ack >= 3) return 'read';
  if (ack === 2) return 'delivered';
  return 'sent';
}

function logMediaDebug(msg: string) {
  try {
    const dir = app.isPackaged ? app.getPath('userData') : process.cwd();
    const p = path.join(dir, 'media_debug.log');
    fs.appendFileSync(p, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch {}
}

function logPresenceDebug(msg: string) {
  try {
    const dir = app.isPackaged ? app.getPath('userData') : process.cwd();
    const p = path.join(dir, 'presence_debug.log');
    try {
      if (fs.existsSync(p) && fs.statSync(p).size > 512 * 1024) {
        fs.writeFileSync(p, `[${new Date().toISOString()}] Log rotacionado\n`, 'utf8');
      }
    } catch {}
    fs.appendFileSync(p, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch {}
}

export type WaConnectionStatus =
  | 'disconnected'
  | 'initializing'
  | 'qr'
  | 'authenticated'
  | 'ready'
  | 'error';

export type WaSyncStage =
  | 'launching_browser'
  | 'opening_whatsapp'
  | 'checking_session'
  | 'awaiting_qr'
  | 'authenticating'
  | 'syncing_messages'
  | 'loading_chats'
  | 'ready'
  | 'session_expired'
  | 'disconnected'
  | 'stalled'
  | 'error';

export interface WaConnectionDetails {
  stage: WaSyncStage;
  title: string;
  detail: string;
  isConnected: boolean;
  hasSavedSession: boolean;
  canRetry: boolean;
  needsQrCode: boolean;
  progressPercent?: number | null;
  chatsLoadedCount?: number;
  waWebState?: string | null;
  lastActivityAt: number;
  stageStartedAt: number;
  reason?: string | null;
}

export class WhatsAppService {
  private client: Client | null = null;
  private mainWindow: BrowserWindow | null = null;
  private status: WaConnectionStatus = 'disconnected';
  private qrDataUrl: string | null = null;
  private lastError: string | null = null;
  private avatarCache = new Map<string, string>();
  private mediaCache = new Map<string, string>();
  private stickerAudioCache = new Map<string, string>();
  private myAvatarUrl = createInitialsAvatarDataUrl('Eu');
  private syncTimer: NodeJS.Timeout | null = null;
  private startupMonitorTimer: NodeJS.Timeout | null = null;
  private offlineSettleTimer: NodeJS.Timeout | null = null;
  private unreadRefreshTimer: NodeJS.Timeout | null = null;
  private isProbingStartup = false;
  private isStabilizingInitialSync = false;
  private isOfflineDeliveryActive = false;
  private initGeneration = 0;
  private hasEmittedInitialChats = false;
  private lastLoadingPercent: number | null = null;
  private lastProbeChatsCount = 0;
  private lastProbeSocketState: string | null = null;
  private unpairedDetectedAt: number | null = null;
  private connectionDetails: WaConnectionDetails = {
    stage: 'launching_browser',
    title: 'Preparando WhatsApp...',
    detail: 'Aguardando inicialização da sessão.',
    isConnected: false,
    hasSavedSession: false,
    canRetry: true,
    needsQrCode: false,
    progressPercent: null,
    chatsLoadedCount: 0,
    waWebState: null,
    lastActivityAt: Date.now(),
    stageStartedAt: Date.now(),
    reason: null,
  };

  constructor(mainWindow: BrowserWindow) {
    this.mainWindow = mainWindow;
  }

  public setMainWindow(win: BrowserWindow) {
    this.mainWindow = win;
  }

  private getAuthDataPath(): string {
    return path.join(app.getPath('userData'), 'wwebjs_auth');
  }

  private hasSavedLocalAuthSession(): boolean {
    try {
      const idbDir = path.join(
        this.getAuthDataPath(),
        'session',
        'Default',
        'IndexedDB',
        'https_web.whatsapp.com_0.indexeddb.leveldb'
      );
      if (fs.existsSync(idbDir)) {
        const entries = fs.readdirSync(idbDir);
        if (entries.length > 0) return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public getStatus() {
    return {
      status: this.status,
      qrDataUrl: this.qrDataUrl,
      error: this.lastError,
      details: this.connectionDetails,
    };
  }

  private emitToRenderer(channel: string, payload?: unknown) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, payload);
    }
  }

  private updateStatus(
    status: WaConnectionStatus,
    error: string | null = null,
    detailsPatch?: Partial<WaConnectionDetails>
  ) {
    const now = Date.now();
    this.status = status;
    this.lastError = error;

    if (detailsPatch) {
      const stageChanged =
        detailsPatch.stage !== undefined && detailsPatch.stage !== this.connectionDetails.stage;
      this.connectionDetails = {
        ...this.connectionDetails,
        ...detailsPatch,
        hasSavedSession:
          detailsPatch.hasSavedSession !== undefined
            ? detailsPatch.hasSavedSession
            : this.hasSavedLocalAuthSession(),
        stageStartedAt: stageChanged
          ? now
          : detailsPatch.stageStartedAt ?? this.connectionDetails.stageStartedAt,
        lastActivityAt: detailsPatch.lastActivityAt ?? now,
      };
    }

    this.emitToRenderer('wa:status-change', {
      status: this.status,
      error: this.lastError,
      details: this.connectionDetails,
    });
  }

  private updateConnectionDetails(
    patch: Partial<WaConnectionDetails>,
    markActivity = true
  ) {
    const now = Date.now();
    const prev = this.connectionDetails;
    const stageChanged = patch.stage !== undefined && patch.stage !== prev.stage;
    const next: WaConnectionDetails = {
      ...prev,
      ...patch,
      stageStartedAt: stageChanged ? now : patch.stageStartedAt ?? prev.stageStartedAt,
      lastActivityAt: markActivity ? now : patch.lastActivityAt ?? prev.lastActivityAt,
    };

    const changed =
      prev.stage !== next.stage ||
      prev.title !== next.title ||
      prev.detail !== next.detail ||
      prev.isConnected !== next.isConnected ||
      prev.canRetry !== next.canRetry ||
      prev.needsQrCode !== next.needsQrCode ||
      prev.progressPercent !== next.progressPercent ||
      prev.chatsLoadedCount !== next.chatsLoadedCount ||
      prev.waWebState !== next.waWebState ||
      prev.reason !== next.reason;

    this.connectionDetails = next;

    if (changed) {
      this.emitToRenderer('wa:status-change', {
        status: this.status,
        error: this.lastError,
        details: this.connectionDetails,
      });
    }
  }

  private stopStartupMonitor() {
    if (this.startupMonitorTimer) {
      clearInterval(this.startupMonitorTimer);
      this.startupMonitorTimer = null;
    }
    this.isProbingStartup = false;
  }

  private startStartupMonitor(gen: number) {
    this.stopStartupMonitor();
    this.startupMonitorTimer = setInterval(() => {
      if (gen !== this.initGeneration) {
        this.stopStartupMonitor();
        return;
      }
      this.probeStartupProgress(gen).catch(() => {});
    }, 2000);
  }

  private async probeStartupProgress(gen: number) {
    if (this.isProbingStartup || gen !== this.initGeneration) return;

    if (
      this.status === 'qr' ||
      this.status === 'disconnected' ||
      this.status === 'error' ||
      (this.status === 'ready' && this.hasEmittedInitialChats)
    ) {
      this.stopStartupMonitor();
      return;
    }

    this.isProbingStartup = true;
    try {
      const now = Date.now();
      const hasSaved = this.hasSavedLocalAuthSession();
      const client = this.client;

      if (!client) {
        this.stopStartupMonitor();
        return;
      }

      const browser = (client as any).pupBrowser;
      const page = client.pupPage;

      if (browser && typeof browser.isConnected === 'function' && !browser.isConnected()) {
        this.stopStartupMonitor();
        this.updateStatus('disconnected', 'O navegador em segundo plano foi encerrado.', {
          stage: 'disconnected',
          title: 'Conexão interrompida',
          detail: 'O processo do WhatsApp Web foi fechado inesperadamente. Tente reconectar.',
          isConnected: false,
          hasSavedSession: hasSaved,
          canRetry: true,
          needsQrCode: true,
          reason: 'BROWSER_CLOSED',
        });
        return;
      }

      if (!page) {
        const silentMs = now - this.connectionDetails.lastActivityAt;
        if (silentMs >= 20000 && this.connectionDetails.stage !== 'stalled') {
          this.updateConnectionDetails(
            {
              stage: 'stalled',
              title: 'Demorando para iniciar',
              detail:
                'O motor do WhatsApp em segundo plano está demorando mais que o normal para abrir. Tente reconectar.',
              isConnected: false,
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: true,
              reason: 'BROWSER_LAUNCH_SLOW',
            },
            false
          );
        }
        return;
      }

      if (page.isClosed()) {
        this.stopStartupMonitor();
        this.updateStatus('disconnected', 'A página do WhatsApp Web foi fechada.', {
          stage: 'disconnected',
          title: 'Sessão encerrada',
          detail: 'A aba interna do WhatsApp Web fechou inesperadamente. Clique para reconectar.',
          isConnected: false,
          hasSavedSession: hasSaved,
          canRetry: true,
          needsQrCode: true,
          reason: 'PAGE_CLOSED',
        });
        return;
      }

      const probePromise = page
        .evaluate(() => {
          const w = window as any;
          let socketState: string | null = null;
          let hasSynced = false;
          let offlineProgress: number | null = null;
          let domProgress: number | null = null;
          let chatsCount = 0;

          try {
            const socketMod = typeof w.require === 'function' ? w.require('WAWebSocketModel') : null;
            if (socketMod?.Socket) {
              socketState = typeof socketMod.Socket.state === 'string' ? socketMod.Socket.state : null;
              hasSynced = Boolean(socketMod.Socket.hasSynced);
            }
          } catch {}

          try {
            const handler =
              (typeof w.require === 'function'
                ? w.require('WAWebOfflineHandler')?.OfflineMessageHandler
                : null) || w.AuthStore?.OfflineMessageHandler;
            if (handler && typeof handler.getOfflineDeliveryProgress === 'function') {
              const p = Number(handler.getOfflineDeliveryProgress());
              if (!Number.isNaN(p) && p >= 0 && p <= 100) {
                offlineProgress = Math.round(p);
              }
            }
          } catch {}

          try {
            const progEl = document.querySelector('progress') as HTMLProgressElement | null;
            if (progEl && typeof progEl.value === 'number' && typeof progEl.max === 'number' && progEl.max > 0) {
              domProgress = Math.max(0, Math.min(100, Math.round((progEl.value / progEl.max) * 100)));
            }
          } catch {}

          try {
            const cols = typeof w.require === 'function' ? w.require('WAWebCollections') : null;
            if (cols?.Chat) {
              chatsCount =
                typeof cols.Chat.length === 'number'
                  ? cols.Chat.length
                  : Array.isArray(cols.Chat.getModelsArray?.())
                  ? cols.Chat.getModelsArray().length
                  : 0;
            }
          } catch {}

          const hasQrCanvas = Boolean(
            document.querySelector(
              '[data-ref] canvas, canvas[aria-label*="QR"], canvas[aria-label*="Scan"], [data-testid="qrcode"]'
            )
          );
          const hasQrReloadBtn = Boolean(
            document.querySelector('[data-testid="refresh-large"], [data-ref] button')
          );

          return {
            onLine: navigator.onLine,
            url: window.location.href || '',
            readyState: document.readyState,
            socketState,
            hasSynced,
            offlineProgress,
            domProgress,
            chatsCount,
            hasQrCanvas,
            hasQrReloadBtn,
          };
        })
        .catch(() => null);

      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500));
      const probe = await Promise.race([probePromise, timeoutPromise]);

      if (gen !== this.initGeneration) return;

      if (!probe) {
        const silentMs = now - this.connectionDetails.lastActivityAt;
        if (silentMs >= 25000 && this.connectionDetails.stage !== 'stalled') {
          this.updateConnectionDetails(
            {
              stage: 'stalled',
              title: 'WhatsApp Web sem resposta',
              detail: hasSaved
                ? 'A sessão salva não respondeu até o momento. O token pode ter expirado ou o carregamento travou.'
                : 'O WhatsApp Web está demorando muito para responder.',
              isConnected: this.status === 'authenticated' || this.status === 'ready',
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: true,
              reason: 'PAGE_UNRESPONSIVE',
            },
            false
          );
        }
        return;
      }

      if (!probe.onLine) {
        this.updateConnectionDetails(
          {
            stage: 'disconnected',
            title: 'Sem conexão com a internet',
            detail: 'Verifique sua rede. Assim que a internet voltar, tente reconectar.',
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: false,
            waWebState: probe.socketState,
            reason: 'OFFLINE',
          },
          false
        );
        return;
      }

      const detectedPct =
        this.lastLoadingPercent !== null
          ? Math.max(this.lastLoadingPercent, probe.offlineProgress ?? 0, probe.domProgress ?? 0)
          : probe.offlineProgress ?? probe.domProgress;

      const madeProgress =
        (detectedPct !== null && detectedPct !== this.connectionDetails.progressPercent) ||
        probe.chatsCount > this.lastProbeChatsCount ||
        (probe.socketState !== null && probe.socketState !== this.lastProbeSocketState);

      if (probe.chatsCount > this.lastProbeChatsCount) {
        this.lastProbeChatsCount = probe.chatsCount;
      }
      if (probe.socketState) {
        this.lastProbeSocketState = probe.socketState;
      }

      // Detecta tela de QR / sessão não pareada mesmo se o evento 'qr' atrasar ou expirar
      if (
        this.status === 'initializing' &&
        (probe.socketState === 'UNPAIRED' ||
          probe.socketState === 'UNPAIRED_IDLE' ||
          probe.hasQrCanvas ||
          probe.hasQrReloadBtn)
      ) {
        if (!this.unpairedDetectedAt) {
          this.unpairedDetectedAt = now;
        }
        const unpairedForMs = now - this.unpairedDetectedAt;

        if (probe.hasQrReloadBtn || unpairedForMs >= 6000) {
          this.updateConnectionDetails(
            {
              stage: 'session_expired',
              title: hasSaved ? 'Sessão desconectada ou expirada' : 'Leitura de QR Code necessária',
              detail: hasSaved
                ? 'O token salvo não está mais conectado ao seu celular. Clique abaixo para ler o QR Code novamente.'
                : 'Nenhuma sessão ativa foi encontrada. Clique abaixo para gerar e ler o QR Code.',
              isConnected: false,
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: true,
              progressPercent: null,
              waWebState: probe.socketState || 'UNPAIRED',
              reason: probe.hasQrReloadBtn ? 'QR_EXPIRED' : 'UNPAIRED',
            },
            false
          );
        } else {
          this.updateConnectionDetails(
            {
              stage: 'checking_session',
              title: 'Sessão anterior desconectada',
              detail: 'Preparando QR Code para conectar seu WhatsApp novamente...',
              isConnected: false,
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: true,
              waWebState: probe.socketState || 'UNPAIRED',
            },
            madeProgress
          );
        }
        return;
      }

      this.unpairedDetectedAt = null;

      if (probe.socketState === 'CONFLICT') {
        this.updateConnectionDetails(
          {
            stage: 'disconnected',
            title: 'Sessão aberta em outro local',
            detail: 'O WhatsApp detectou conflito de conexão. Tente reconectar ou leia um novo QR Code.',
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: true,
            waWebState: 'CONFLICT',
            reason: 'CONFLICT',
          },
          false
        );
        return;
      }

      if (probe.socketState === 'TIMEOUT') {
        this.updateConnectionDetails(
          {
            stage: 'stalled',
            title: 'Tempo limite na conexão',
            detail: 'Não houve resposta do WhatsApp. Verifique sua internet/celular e tente reconectar.',
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: true,
            waWebState: 'TIMEOUT',
            reason: 'TIMEOUT',
          },
          false
        );
        return;
      }

      if (
        probe.socketState === 'PROXYBLOCK' ||
        probe.socketState === 'TOS_BLOCK' ||
        probe.socketState === 'SMB_TOS_BLOCK' ||
        probe.socketState === 'DEPRECATED_VERSION'
      ) {
        this.updateConnectionDetails(
          {
            stage: 'error',
            title: 'Conexão bloqueada pelo WhatsApp',
            detail: `O WhatsApp Web reportou o estado ${probe.socketState}. Tente gerar uma nova sessão via QR Code.`,
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: true,
            waWebState: probe.socketState,
            reason: probe.socketState,
          },
          false
        );
        return;
      }

      const isAlreadyConnected =
        this.status === 'ready' ||
        this.status === 'authenticated' ||
        probe.socketState === 'CONNECTED' ||
        probe.hasSynced ||
        (detectedPct !== null && detectedPct > 0);

      // Se já está ready (após estabilização inicial) e existem conversas na memória mas ainda não emitimos, puxa agora!
      if (
        this.status === 'ready' &&
        !this.isStabilizingInitialSync &&
        !this.hasEmittedInitialChats &&
        probe.chatsCount > 0
      ) {
        const chats = await this.getRecentChats();
        if (gen !== this.initGeneration) return;
        if (chats.length > 0) {
          this.hasEmittedInitialChats = true;
          this.stopStartupMonitor();
          this.updateConnectionDetails({
            stage: 'ready',
            title: 'Conectado',
            detail: `${chats.length} conversas sincronizadas.`,
            isConnected: true,
            hasSavedSession: true,
            canRetry: false,
            needsQrCode: false,
            progressPercent: 100,
            chatsLoadedCount: chats.length,
            waWebState: 'CONNECTED',
            reason: null,
          });
          this.emitToRenderer('wa:chats-loaded', chats);
          this.subscribePresence(chats.slice(0, 25).map((c) => c.id)).catch(() => {});
          return;
        }
      }

      const silentMs = now - this.connectionDetails.lastActivityAt;

      if (isAlreadyConnected) {
        if (!madeProgress && silentMs >= 35000) {
          this.updateConnectionDetails(
            {
              stage: 'stalled',
              title: 'Sincronização demorando muito',
              detail:
                'Conectado ao WhatsApp, mas o carregamento não avançou recentemente. Aguarde mais um pouco, reconecte ou leia um novo QR Code.',
              isConnected: true,
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: true,
              progressPercent: detectedPct,
              chatsLoadedCount: probe.chatsCount,
              waWebState: probe.socketState || 'CONNECTED',
              reason: 'SYNC_SLOW',
            },
            false
          );
          return;
        }

        if (this.status === 'ready') {
          this.updateConnectionDetails(
            {
              stage: 'loading_chats',
              title: 'Carregando lista de conversas...',
              detail:
                probe.chatsCount > 0
                  ? `Conectado! Organizando ${probe.chatsCount} conversas recentes...`
                  : 'Conectado! Aguardando o WhatsApp finalizar a leitura das conversas...',
              isConnected: true,
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: false,
              progressPercent: detectedPct ?? 100,
              chatsLoadedCount: probe.chatsCount,
              waWebState: probe.socketState || 'CONNECTED',
              reason: null,
            },
            madeProgress
          );
        } else {
          const pctLabel = detectedPct !== null ? ` (${detectedPct}%)` : '';
          const chatsLabel = probe.chatsCount > 0 ? ` • ${probe.chatsCount} conversas` : '';
          this.updateConnectionDetails(
            {
              stage: 'syncing_messages',
              title: 'Lendo mensagens recebidas...',
              detail: `Conectado ao WhatsApp — baixando mensagens recentes${pctLabel}${chatsLabel}`,
              isConnected: true,
              hasSavedSession: hasSaved,
              canRetry: true,
              needsQrCode: false,
              progressPercent: detectedPct,
              chatsLoadedCount: probe.chatsCount,
              waWebState: probe.socketState || 'CONNECTED',
              reason: null,
            },
            madeProgress
          );
        }
        return;
      }

      // Ainda não conectou (OPENING, PAIRING, ou carregando página)
      if (!madeProgress && silentMs >= 25000) {
        this.updateConnectionDetails(
          {
            stage: 'stalled',
            title: 'Conexão demorando mais que o normal',
            detail: hasSaved
              ? 'Ainda não foi possível validar sua sessão salva. O token pode ter expirado ou o WhatsApp não respondeu.'
              : 'O WhatsApp Web está demorando para iniciar. Tente reconectar ou gerar um novo QR Code.',
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: true,
            progressPercent: detectedPct,
            chatsLoadedCount: probe.chatsCount,
            waWebState: probe.socketState,
            reason: 'CONNECT_TIMEOUT',
          },
          false
        );
        return;
      }

      if (probe.socketState === 'PAIRING') {
        this.updateConnectionDetails(
          {
            stage: 'authenticating',
            title: 'Pareando com seu celular...',
            detail: 'Confirmando autenticação com o WhatsApp no telefone...',
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: false,
            waWebState: 'PAIRING',
          },
          madeProgress
        );
      } else if (probe.socketState === 'OPENING' || probe.url.includes('web.whatsapp.com')) {
        this.updateConnectionDetails(
          {
            stage: probe.socketState === 'OPENING' ? 'checking_session' : 'opening_whatsapp',
            title: hasSaved ? 'Validando sessão salva...' : 'Conectando ao WhatsApp Web...',
            detail: hasSaved
              ? 'Verificando se o token salvo ainda está conectado ao seu celular...'
              : 'Carregando página do WhatsApp Web para iniciar a conexão...',
            isConnected: false,
            hasSavedSession: hasSaved,
            canRetry: true,
            needsQrCode: false,
            waWebState: probe.socketState,
          },
          madeProgress
        );
      }
    } finally {
      this.isProbingStartup = false;
    }
  }

  private async destroyClientSafely(shouldLogoutFirst = false): Promise<void> {
    this.stopStartupMonitor();
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.offlineSettleTimer) {
      clearTimeout(this.offlineSettleTimer);
      this.offlineSettleTimer = null;
    }
    if (this.unreadRefreshTimer) {
      clearTimeout(this.unreadRefreshTimer);
      this.unreadRefreshTimer = null;
    }
    this.isStabilizingInitialSync = false;
    this.isOfflineDeliveryActive = false;

    const oldClient = this.client;
    this.client = null;
    if (!oldClient) return;

    if (shouldLogoutFirst && (this.status === 'ready' || this.status === 'authenticated')) {
      await Promise.race([
        oldClient.logout().catch(() => null),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    }

    let destroyFinished = false;
    await Promise.race([
      oldClient
        .destroy()
        .then(() => {
          destroyFinished = true;
        })
        .catch(() => {
          destroyFinished = true;
        }),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);

    if (!destroyFinished) {
      try {
        const proc = (oldClient as any).pupBrowser?.process?.();
        if (proc && !proc.killed) {
          proc.kill();
        }
      } catch {}
    }
  }

  private async clearAuthDataDir(): Promise<void> {
    const authDataPath = this.getAuthDataPath();
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (!fs.existsSync(authDataPath)) return;
        fs.rmSync(authDataPath, { recursive: true, force: true });
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }

  public async initialize(): Promise<{
    status: WaConnectionStatus;
    qrDataUrl?: string | null;
    details?: WaConnectionDetails;
  }> {
    if (
      this.client &&
      (this.status === 'initializing' ||
        this.status === 'qr' ||
        this.status === 'ready' ||
        this.status === 'authenticated')
    ) {
      if (this.status === 'ready') {
        this.getRecentChats().then((chats) => {
          if (chats.length > 0) {
            this.hasEmittedInitialChats = true;
            this.emitToRenderer('wa:chats-loaded', chats);
          }
        });
      }
      return {
        status: this.status,
        qrDataUrl: this.qrDataUrl,
        details: this.connectionDetails,
      };
    }

    // Se havia algum client anterior em erro/desconectado, garante limpeza antes de recriar
    if (this.client) {
      await this.destroyClientSafely(false);
    }

    const gen = ++this.initGeneration;
    this.hasEmittedInitialChats = false;
    this.isStabilizingInitialSync = false;
    this.isOfflineDeliveryActive = false;
    this.lastLoadingPercent = null;
    this.lastProbeChatsCount = 0;
    this.lastProbeSocketState = null;
    this.unpairedDetectedAt = null;
    this.qrDataUrl = null;

    const hasSaved = this.hasSavedLocalAuthSession();
    const now = Date.now();
    this.updateStatus('initializing', null, {
      stage: 'launching_browser',
      title: hasSaved ? 'Iniciando sessão salva...' : 'Iniciando WhatsApp...',
      detail: hasSaved
        ? 'Abrindo navegador em segundo plano para reconectar sua conta...'
        : 'Abrindo navegador em segundo plano para gerar o QR Code...',
      isConnected: false,
      hasSavedSession: hasSaved,
      canRetry: true,
      needsQrCode: false,
      progressPercent: null,
      chatsLoadedCount: 0,
      waWebState: null,
      lastActivityAt: now,
      stageStartedAt: now,
      reason: null,
    });

    try {
      const executablePath = findBrowserExecutable();
      const authDataPath = this.getAuthDataPath();

      this.client = new Client({
        authStrategy: new LocalAuth({
          dataPath: authDataPath,
        }),
        puppeteer: {
          headless: true,
          executablePath,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--disable-gpu',
          ],
        },
      });

      this.patchClientInjectForLoginPage(this.client);
      this.registerEvents(gen);
      this.startStartupMonitor(gen);

      this.client.initialize().catch((err: Error) => {
        if (gen !== this.initGeneration) return;
        console.error('[WhatsAppService] Client initialization error:', err);
        this.stopStartupMonitor();
        const errMsg = err?.message || 'Falha ao iniciar o WhatsApp Web';
        this.updateStatus('error', errMsg, {
          stage: 'error',
          title: 'Falha ao iniciar WhatsApp',
          detail: `${errMsg}. Você pode tentar reconectar ou iniciar uma nova sessão via QR Code.`,
          isConnected: false,
          hasSavedSession: this.hasSavedLocalAuthSession(),
          canRetry: true,
          needsQrCode: true,
          reason: errMsg,
        });
      });

      return {
        status: this.status,
        qrDataUrl: this.qrDataUrl,
        details: this.connectionDetails,
      };
    } catch (err: unknown) {
      if (gen !== this.initGeneration) {
        return {
          status: this.status,
          qrDataUrl: this.qrDataUrl,
          details: this.connectionDetails,
        };
      }
      this.stopStartupMonitor();
      const message = err instanceof Error ? err.message : 'Erro desconhecido';
      this.updateStatus('error', message, {
        stage: 'error',
        title: 'Erro ao iniciar conexão',
        detail: `${message}. Tente reconectar ou gerar um novo QR Code.`,
        isConnected: false,
        hasSavedSession: this.hasSavedLocalAuthSession(),
        canRetry: true,
        needsQrCode: true,
        reason: message,
      });
      return {
        status: 'error',
        qrDataUrl: null,
        details: this.connectionDetails,
      };
    }
  }

  public async reconnect(): Promise<{
    status: WaConnectionStatus;
    qrDataUrl?: string | null;
    details?: WaConnectionDetails;
  }> {
    console.log('[WhatsAppService] Reconnect requested (preserving saved session)...');
    this.initGeneration++;
    await this.destroyClientSafely(false);
    this.qrDataUrl = null;
    this.avatarCache.clear();
    this.mediaCache.clear();
    this.stickerAudioCache.clear();
    this.status = 'disconnected';
    return await this.initialize();
  }

  public async resetSessionForQr(): Promise<{
    status: WaConnectionStatus;
    qrDataUrl?: string | null;
    details?: WaConnectionDetails;
  }> {
    console.log('[WhatsAppService] Reset session for fresh QR Code requested...');
    this.initGeneration++;
    await this.destroyClientSafely(false);
    this.qrDataUrl = null;
    this.avatarCache.clear();
    this.mediaCache.clear();
    this.stickerAudioCache.clear();
    this.status = 'disconnected';
    await this.clearAuthDataDir();
    return await this.initialize();
  }

  /**
   * Compatibilidade com a nova rota https://web.whatsapp.com/login/ (WhatsApp Web 2.3000.1056+):
   * Quando não há sessão autenticada, o WhatsApp Web redireciona para /login/, onde o módulo
   * WAWebSocketModel ainda não é carregado (window.require('WAWebSocketModel') === null),
   * fazendo o whatsapp-web.js falhar com "Cannot read properties of null (reading 'Socket')".
   * Este patch aguarda os módulos de login (WAWebConnModel/Conn.ref), fornece um shim seguro
   * apenas quando WAWebSocketModel é nulo em /login/, e devolve o módulo real assim que o
   * usuário escaneia o QR Code e a página navega para a sessão autenticada.
   */
  private patchClientInjectForLoginPage(client: Client) {
    const anyClient = client as any;
    const origInject = anyClient.inject;
    if (typeof origInject !== 'function' || anyClient._loginPagePatched) return;

    let injectQueue: Promise<void> = Promise.resolve();

    anyClient.inject = function patchedInject(this: any) {
      const self = this;
      const run = async () => {
        const page = self.pupPage;
        if (!page || page.isClosed()) return;

        const timeoutMs = self.options?.authTimeoutMs || 30000;
        const start = Date.now();
        let readyKind: 'socket' | 'login' | null = null;

        while (Date.now() - start < timeoutMs) {
          if (page.isClosed()) return;
          try {
            readyKind = await page.evaluate(() => {
              const w = window as any;
              if (!w.Debug?.VERSION || typeof w.require !== 'function') return null;
              try {
                const sockMod = w.require('WAWebSocketModel');
                if (sockMod && sockMod.Socket && !sockMod.__isZapBolhasShim) {
                  return 'socket';
                }
              } catch {}

              const isLoginPath = window.location.pathname.startsWith('/login');
              if (isLoginPath) {
                try {
                  const connMod = w.require('WAWebConnModel');
                  const cmdMod = w.require('WAWebCmd');
                  if (connMod?.Conn && cmdMod?.Cmd) {
                    return 'login';
                  }
                } catch {}
              }
              return null;
            });
          } catch {
            // Navegação/redirect em andamento (ex: / -> /login/ ou /login/ -> /)
            readyKind = null;
          }

          if (readyKind) break;
          await new Promise((r) => setTimeout(r, 250));
        }

        if (!readyKind || page.isClosed()) {
          // Fallback: deixa o inject original reportar erro/timeout padrão
          await origInject.call(self);
          return;
        }

        if (readyKind === 'login') {
          // Evita reinjeção duplicada no mesmo documento /login/ (ex: framenavigated de subframes)
          const alreadyInjectedLogin = await page
            .evaluate(() => Boolean((window as any).__zapBolhasLoginInjected))
            .catch(() => false);
          if (alreadyInjectedLogin) {
            return;
          }

          // Aguarda o Conn.ref (token do QR Code) ser gerado pelo WhatsApp Web antes de emitir o QR inicial
          const refStart = Date.now();
          while (Date.now() - refStart < 12000) {
            if (page.isClosed()) return;
            try {
              const refReady = await page.evaluate(() => {
                const w = window as any;
                if (!window.location.pathname.startsWith('/login')) return 'navigated';
                const ref = w.require?.('WAWebConnModel')?.Conn?.ref;
                return typeof ref === 'string' && ref.length > 0 ? 'ready' : null;
              });
              if (refReady === 'navigated') return;
              if (refReady === 'ready') break;
            } catch {
              return;
            }
            await new Promise((r) => setTimeout(r, 200));
          }

          await page.evaluate(() => {
            const w = window as any;
            w.__zapBolhasLoginInjected = true;

            if (typeof w.require === 'function' && !w.require.__zapBolhasLoginPatched) {
              const origRequire = w.require;
              const shimSocket = {
                state: 'UNPAIRED',
                hasSynced: false,
                on: () => {},
                off: () => {},
                takeover: () => {},
                logout: () => Promise.resolve(),
              };
              const shimMod = {
                Socket: shimSocket,
                __isZapBolhasShim: true,
              };
              const wrappedRequire = function (this: any, modName: string) {
                const res = origRequire.apply(this, arguments as any);
                if (modName === 'WAWebSocketModel' && (!res || !res.Socket)) {
                  return shimMod;
                }
                return res;
              };
              Object.assign(wrappedRequire, origRequire);
              (wrappedRequire as any).__zapBolhasLoginPatched = true;
              w.require = wrappedRequire;
            }

            try {
              const cmdMod = w.require('WAWebCmd');
              const loginUtils = w.require('WAWebLoginLaunchSocketUtils');
              if (
                cmdMod?.Cmd &&
                typeof cmdMod.Cmd.refreshQR !== 'function' &&
                typeof loginUtils?.refreshLoginQR === 'function'
              ) {
                cmdMod.Cmd.refreshQR = () => loginUtils.refreshLoginQR();
              }
            } catch {}
          });
        }

        try {
          await origInject.call(self);
        } catch (err: any) {
          const msg = String(err?.message || err || '');
          // Ignora erros transitórios de navegação durante o redirect /login/ -> / após escanear o QR
          if (
            msg.includes('Execution context was destroyed') ||
            msg.includes('Cannot find context with specified id')
          ) {
            console.warn('[WhatsAppService] Navegação detectada durante inject; aguardando novo frame...');
            return;
          }
          throw err;
        }

        // Na página principal autenticada, se hasSynced já ficou true antes do listener ser anexado, dispara agora
        if (readyKind === 'socket') {
          try {
            await page.evaluate(async () => {
              const w = window as any;
              const sock = w.require?.('WAWebSocketModel')?.Socket;
              if (
                sock?.hasSynced &&
                typeof w.WWebJS === 'undefined' &&
                typeof w.onAppStateHasSyncedEvent === 'function'
              ) {
                await w.onAppStateHasSyncedEvent();
              }
            });
          } catch {}
        }
      };

      injectQueue = injectQueue.then(run, run);
      return injectQueue;
    };

    anyClient._loginPagePatched = true;
  }

  private async patchWWebJSGetChatModel() {
    if (!this.client?.pupPage) return;
    try {
      // 1. Re-evaluate LoadUtils from whatsapp-web.js to guarantee our patched Utils.js is active
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { LoadUtils } = require('whatsapp-web.js/src/util/Injected/Utils');
        if (typeof LoadUtils === 'function') {
          await this.client.pupPage.evaluate(LoadUtils);
        }
      } catch (loadErr) {
        console.warn('[WhatsAppService] LoadUtils evaluation warning:', loadErr);
      }

      // 2. Wrap all memoized getters and model helpers so they never crash
      await this.client.pupPage.evaluate(() => {
        const w = window as any;
        if (!w.WWebJS) return;

        // Wrap WhatsApp Web internal getters to prevent "Data passed to getter must include an id property (it's how we memoize) but got undefined"
        const getterModules = [
          'WAWebContactGetters',
          'WAWebChatGetters',
          'WAWebFrontendContactGetters',
          'WAWebMsgGetters',
        ];

        for (const modName of getterModules) {
          try {
            const mod = typeof w.require === 'function' ? w.require(modName) : null;
            if (mod) {
              for (const fnName of Object.keys(mod)) {
                const origFn = mod[fnName];
                if (typeof origFn === 'function' && !origFn._safePatched) {
                  const safeFn = function (this: any, target: any, ...args: any[]) {
                    try {
                      return origFn.call(this, target, ...args);
                    } catch (err: any) {
                      const errStr = String(err?.message || err || '');
                      if (
                        errStr.includes("it's how we memoize") ||
                        errStr.includes('Getter was called with')
                      ) {
                        return false;
                      }
                      throw err;
                    }
                  };
                  Object.assign(safeFn, origFn);
                  (safeFn as any)._safePatched = true;
                  mod[fnName] = safeFn;
                }
              }
            }
          } catch {}
        }

        // 2. Wrap addAndSendMsgToChat to sanitize outgoing message objects
        try {
          const sendChatAction = typeof w.require === 'function' ? w.require('WAWebSendMsgChatAction') : null;
          if (sendChatAction && typeof sendChatAction.addAndSendMsgToChat === 'function' && !sendChatAction.addAndSendMsgToChat._safePatched) {
            const origAddAndSend = sendChatAction.addAndSendMsgToChat;
            sendChatAction.addAndSendMsgToChat = function (this: any, chat: any, message: any, ...rest: any[]) {
              if (message) {
                delete message.__x_id;
                // If message.id was wiped by spread, recover from newMsgKey or id
                if (!message.id && message.__x_id) {
                  message.id = message.__x_id;
                }
                // Ensure from is not undefined (critical for @lid and memoize getters)
                if (!message.from) {
                  try {
                    const mePrefs = typeof w.require === 'function' ? w.require('WAWebUserPrefsMeUser') : {};
                    message.from = (typeof mePrefs?.getMaybeMePnUser === 'function' ? mePrefs.getMaybeMePnUser() : null) ||
                                   (typeof mePrefs?.getMeUser === 'function' ? mePrefs.getMeUser() : null) ||
                                   (typeof w.require === 'function' ? w.require('WAWebConnModel')?.Conn?.wid : null);
                  } catch {}
                }
              }
              return origAddAndSend.call(this, chat, message, ...rest);
            };
            sendChatAction.addAndSendMsgToChat._safePatched = true;
          }
        } catch {}

        // Safe WWebJS.getChatModel
        const origGetChatModel = w.WWebJS.getChatModel;
        if (typeof origGetChatModel === 'function' && !w.WWebJS._patchedSafeGetChatModel) {
          w.WWebJS.getChatModel = async function (chat: Record<string, unknown>, opts?: unknown) {
            try {
              return await origGetChatModel.call(this, chat, opts);
            } catch {
              if (!chat) return null;
              const serialize = chat.serialize as (() => Record<string, unknown>) | undefined;
              const model = typeof serialize === 'function' ? serialize.call(chat) : { id: chat.id };
              model.isGroup = Boolean(chat.groupMetadata);
              model.formattedTitle = chat.formattedTitle || chat.name;
              return model;
            }
          };
          w.WWebJS._patchedSafeGetChatModel = true;
        }

        // Safe WWebJS.processStickerData
        const origProcessStickerData = w.WWebJS.processStickerData;
        if (typeof origProcessStickerData === 'function' && !w.WWebJS._patchedSafeProcessSticker) {
          w.WWebJS.processStickerData = async function (mediaInfo: unknown) {
            try {
              return await origProcessStickerData.call(this, mediaInfo);
            } catch {
              if (typeof w.WWebJS?.processMediaData === 'function') {
                return await w.WWebJS.processMediaData(mediaInfo, {
                  forceSticker: true,
                  forceGif: false,
                  forceVoice: false,
                  forceDocument: false,
                  forceMediaHd: false,
                  sendToChannel: false,
                  sendToStatus: false,
                });
              }
              throw new Error('Failed to process sticker media');
            }
          };
          w.WWebJS._patchedSafeProcessSticker = true;
        }

        // Safe WWebJS.getMessageModel
        const origGetMessageModel = w.WWebJS.getMessageModel;
        if (typeof origGetMessageModel === 'function' && !w.WWebJS._patchedSafeGetMsgModel) {
          w.WWebJS.getMessageModel = function (message: any) {
            if (!message) return null;
            try {
              return origGetMessageModel.call(this, message);
            } catch {
              return {
                id: message.id || { _serialized: message.id?._serialized || String(message.id) },
                ack: message.ack,
                body: message.body,
                type: message.type || 'chat',
                t: message.t,
                from: message.from,
                to: message.to,
                pollName: message.pollName,
                pollOptions: message.pollOptions || [],
              };
            }
          };
          w.WWebJS._patchedSafeGetMsgModel = true;
        }

        // Safe window.onPollVoteEvent wrapper so poll vote events never crash on Backbone models or Uint8Array
        if (typeof w.onPollVoteEvent === 'function' && !w.onPollVoteEvent._safePatched) {
          const origPollVoteEvent = w.onPollVoteEvent;
          const safePollVoteEvent = async function (votes: any[]) {
            try {
              if (!Array.isArray(votes)) return;
              const sanitized = votes.map((v: any) => {
                const pMsg = v?.parentMessage;
                let safeParent: any = null;
                if (pMsg && typeof w.WWebJS?.getMessageModel === 'function') {
                  try {
                    safeParent = w.WWebJS.getMessageModel(pMsg);
                  } catch {}
                }
                if (!safeParent || !safeParent.id) {
                  const rawKey = v?.parentMsgKey || pMsg?.id;
                  const keyStr =
                    typeof rawKey === 'string'
                      ? rawKey
                      : rawKey?._serialized || String(rawKey || '');
                  safeParent = {
                    id:
                      typeof rawKey === 'object' && rawKey
                        ? rawKey
                        : { _serialized: keyStr },
                    pollOptions: Array.isArray(pMsg?.pollOptions) ? pMsg.pollOptions : [],
                    type: 'poll_creation',
                  };
                }
                let localIds: number[] = [];
                const rawIds = v?.selectedOptionLocalIds;
                if (Array.isArray(rawIds)) {
                  localIds = rawIds
                    .map((x: any) => Number(x))
                    .filter((n: number) => !Number.isNaN(n));
                } else if (
                  rawIds &&
                  typeof rawIds === 'object' &&
                  typeof rawIds.length === 'number'
                ) {
                  localIds = Array.from(rawIds as ArrayLike<number>)
                    .map((x: any) => Number(x))
                    .filter((n: number) => !Number.isNaN(n));
                }
                return {
                  ...v,
                  selectedOptionLocalIds: localIds,
                  parentMessage: safeParent,
                };
              });
              return await origPollVoteEvent(sanitized);
            } catch {}
          };
          (safePollVoteEvent as any)._safePatched = true;
          w.onPollVoteEvent = safePollVoteEvent;
        }
      });
    } catch {
      // Ignore patch error
    }
  }

  private registerEvents(gen: number) {
    if (!this.client) return;

    this.client.on('loading_screen', (percent: number | string, message: string) => {
      if (gen !== this.initGeneration) return;
      const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
      this.lastLoadingPercent = pct;
      const hasSaved = this.hasSavedLocalAuthSession();
      this.updateConnectionDetails({
        stage: 'syncing_messages',
        title: 'Lendo mensagens recebidas...',
        detail:
          pct < 100
            ? `Conectado ao WhatsApp — baixando mensagens que chegaram enquanto você estava fora (${pct}%)`
            : `Mensagens sincronizadas (${pct}%) — finalizando abertura das conversas...`,
        isConnected: true,
        hasSavedSession: hasSaved,
        canRetry: true,
        needsQrCode: false,
        progressPercent: pct,
        waWebState: 'CONNECTED',
        reason: message || null,
      });
    });

    this.client.on('qr', async (qr: string) => {
      if (gen !== this.initGeneration) return;
      if (!qr || qr.startsWith('undefined,') || qr.startsWith('null,')) return;
      try {
        const dataUrl = await QRCode.toDataURL(qr, {
          width: 240,
          margin: 2,
          color: {
            dark: '#111B21',
            light: '#FFFFFF',
          },
        });
        if (gen !== this.initGeneration) return;
        this.qrDataUrl = dataUrl;
        this.stopStartupMonitor();
        const hasSaved = this.hasSavedLocalAuthSession();
        this.updateStatus('qr', null, {
          stage: 'awaiting_qr',
          title: 'Escaneie o QR Code',
          detail: hasSaved
            ? 'Sua sessão anterior desconectou. Leia o QR Code no celular para reconectar.'
            : 'Nenhuma sessão conectada. Leia o QR Code com o WhatsApp do celular.',
          isConnected: false,
          hasSavedSession: hasSaved,
          canRetry: true,
          needsQrCode: true,
          progressPercent: null,
          waWebState: 'UNPAIRED',
          reason: null,
        });
        this.emitToRenderer('wa:qr', dataUrl);
      } catch (err) {
        console.error('[WhatsAppService] QR generation failed:', err);
      }
    });

    this.client.on('authenticated', () => {
      if (gen !== this.initGeneration) return;
      this.qrDataUrl = null;
      this.updateStatus('authenticated', null, {
        stage: 'syncing_messages',
        title: 'Sessão conectada! Lendo mensagens...',
        detail: 'Autenticação confirmada — sincronizando mensagens recentes do WhatsApp...',
        isConnected: true,
        hasSavedSession: true,
        canRetry: true,
        needsQrCode: false,
        progressPercent: this.lastLoadingPercent,
        waWebState: 'CONNECTED',
        reason: null,
      });
      this.startStartupMonitor(gen);
    });

    this.client.on('auth_failure', (msg: string) => {
      if (gen !== this.initGeneration) return;
      console.warn('[WhatsAppService] Authentication failure:', msg);
      this.stopStartupMonitor();
      this.qrDataUrl = null;
      this.updateStatus('disconnected', msg || 'Falha ao restaurar sessão salva', {
        stage: 'session_expired',
        title: 'Sessão expirada ou inválida',
        detail:
          'O token salvo não foi aceito pelo WhatsApp. Leia o QR Code novamente para conectar sua conta.',
        isConnected: false,
        hasSavedSession: this.hasSavedLocalAuthSession(),
        canRetry: true,
        needsQrCode: true,
        progressPercent: null,
        waWebState: 'UNPAIRED',
        reason: msg || 'AUTH_FAILURE',
      });
    });

    this.client.on('change_state', (state: string) => {
      if (gen !== this.initGeneration) return;
      const stateStr = String(state || '');
      this.lastProbeSocketState = stateStr;
      if (stateStr === 'CONFLICT') {
        this.updateConnectionDetails({
          stage: 'disconnected',
          title: 'Sessão em conflito',
          detail: 'O WhatsApp Web foi aberto ou desconectado em outro lugar. Tente reconectar.',
          isConnected: false,
          canRetry: true,
          needsQrCode: true,
          waWebState: stateStr,
          reason: 'CONFLICT',
        });
      } else if (stateStr === 'TIMEOUT') {
        this.updateConnectionDetails({
          stage: 'stalled',
          title: 'Conexão expirou (Timeout)',
          detail: 'Não foi possível comunicar com o WhatsApp. Verifique sua internet ou reconecte.',
          isConnected: false,
          canRetry: true,
          needsQrCode: true,
          waWebState: stateStr,
          reason: 'TIMEOUT',
        });
      } else if (stateStr === 'UNPAIRED' || stateStr === 'UNPAIRED_IDLE') {
        this.updateConnectionDetails({
          stage: 'session_expired',
          title: 'Sessão desconectada',
          detail: 'O aparelho foi desconectado no celular. Leia o QR Code novamente para voltar.',
          isConnected: false,
          canRetry: true,
          needsQrCode: true,
          waWebState: stateStr,
          reason: stateStr,
        });
      } else if (stateStr === 'CONNECTED' && !this.hasEmittedInitialChats) {
        this.updateConnectionDetails({
          stage: this.status === 'ready' ? 'loading_chats' : 'syncing_messages',
          title:
            this.status === 'ready'
              ? 'Carregando suas conversas...'
              : 'Conectado! Lendo mensagens...',
          detail: 'Sessão ativa no WhatsApp — sincronizando conversas recentes...',
          isConnected: true,
          canRetry: true,
          needsQrCode: false,
          waWebState: stateStr,
        });
      }
    });

    this.client.on('ready', async () => {
      if (gen !== this.initGeneration) return;
      this.qrDataUrl = null;
      this.isStabilizingInitialSync = true;
      await this.patchWWebJSGetChatModel();
      if (gen !== this.initGeneration) return;

      // Mantém status 'authenticated' durante a estabilização de leitura/fila offline
      // para evitar que o app abra bolhas com contadores desatualizados de mensagens já lidas no celular.
      this.updateConnectionDetails({
        stage: 'syncing_messages',
        title: 'Validando mensagens lidas...',
        detail: 'Sincronizando mensagens e confirmações de leitura de outros dispositivos...',
        isConnected: true,
        hasSavedSession: true,
        canRetry: true,
        needsQrCode: false,
        progressPercent: this.lastLoadingPercent,
        waWebState: 'CONNECTED',
        reason: null,
      });

      await this.setupPresenceObserver().catch(() => {});
      await this.setupUnreadSyncObserver().catch(() => {});

      try {
        await (this.client as any).sendPresenceAvailable?.().catch?.(() => {});
      } catch {}

      try {
        if (this.client?.info?.wid?._serialized) {
          const ownPic = await this.client
            .getProfilePicUrl(this.client.info.wid._serialized)
            .catch(() => '');
          if (ownPic) this.myAvatarUrl = ownPic;
        }
      } catch {
        // Ignore own pic error
      }

      // Aguarda a entrega offline e os recibos de leitura (read-self / AppStateSync) do celular estabilizarem
      await this.waitForInitialReadSyncToSettle(gen);
      if (gen !== this.initGeneration) return;

      this.isStabilizingInitialSync = false;
      this.updateStatus('ready', null, {
        stage: 'loading_chats',
        title: 'Carregando suas conversas...',
        detail: 'Conectado ao WhatsApp! Organizando a lista de conversas recentes...',
        isConnected: true,
        hasSavedSession: true,
        canRetry: true,
        needsQrCode: false,
        progressPercent: 100,
        waWebState: 'CONNECTED',
        reason: null,
      });
      this.emitToRenderer('wa:ready');

      const emitChatsIfReady = (chats: FormattedChatSummary[]) => {
        if (gen !== this.initGeneration) return;
        if (chats.length > 0) {
          this.hasEmittedInitialChats = true;
          this.stopStartupMonitor();
          this.updateConnectionDetails({
            stage: 'ready',
            title: 'Conectado',
            detail: `${chats.length} conversas sincronizadas.`,
            isConnected: true,
            hasSavedSession: true,
            canRetry: false,
            needsQrCode: false,
            progressPercent: 100,
            chatsLoadedCount: chats.length,
            waWebState: 'CONNECTED',
            reason: null,
          });
          this.emitToRenderer('wa:chats-loaded', chats);
          this.subscribePresence(chats.slice(0, 25).map((c) => c.id)).catch(() => {});
        }
      };

      const chats = await this.getRecentChats();
      emitChatsIfReady(chats);

      // Re-sincronizações pós-boot caso a agenda/IndexedDB ou recibos tardios do celular terminem de hidratar após o ready
      for (const delayMs of [2200, 5500, 11000]) {
        setTimeout(async () => {
          if (gen === this.initGeneration && this.status === 'ready') {
            const hydratedChats = await this.getRecentChats();
            emitChatsIfReady(hydratedChats);
          }
        }, delayMs);
      }

      // Sincronização leve periódica para manter contadores e novas conversas atualizados
      if (this.syncTimer) clearInterval(this.syncTimer);
      this.syncTimer = setInterval(async () => {
        if (gen === this.initGeneration && this.status === 'ready') {
          const updatedChats = await this.getRecentChats();
          if (updatedChats.length > 0) {
            if (!this.hasEmittedInitialChats) {
              emitChatsIfReady(updatedChats);
            } else {
              this.emitToRenderer('wa:chats-loaded', updatedChats);
            }
          }
        }
      }, 8000);
    });

    this.client.on('message_create', async (msg) => {
      try {
        if (gen !== this.initGeneration) return;
        if (!this.hasEmittedInitialChats || this.isStabilizingInitialSync) return;

        const chatId = msg.fromMe ? msg.to : msg.from;
        if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@newsletter')) return;

        // Durante entrega de fila offline após reconexão/retorno de suspensão, não dispara bolhas individuais;
        // o lote final após estabilização sincronizará todas as conversas com estado de leitura atualizado.
        if (this.isOfflineDeliveryActive) return;

        const msgTsMs = Number(msg.timestamp || 0) * 1000;
        const isOldOfflineMessage = msgTsMs > 0 && Date.now() - msgTsMs > 60_000;

        if (!msg.fromMe && isOldOfflineMessage) {
          await new Promise((r) => setTimeout(r, 450));
          if (gen !== this.initGeneration || this.isOfflineDeliveryActive) return;
        }

        const allChats = await this.getRecentChats();
        const targetChat = allChats.find((c) => c.id === chatId);
        if (!targetChat) return;

        // Só dispara criação de bolha/incremento de não lidas para mensagens recebidas (!msg.fromMe)
        // que realmente ainda não foram lidas em outro dispositivo (celular/Web).
        if (!msg.fromMe) {
          let alreadyRead = targetChat.unreadCount === 0 && !targetChat.isMarkedUnread;

          // Para mensagem recente que chegou com unreadCount === 0, revalida rapidamente após 180ms
          // para distinguir micro-atraso de incremento vs. leitura imediata no celular
          if (alreadyRead && !isOldOfflineMessage) {
            await new Promise((r) => setTimeout(r, 180));
            if (gen !== this.initGeneration) return;
            const liveState = await this.getLiveChatUnreadState(chatId);
            if (liveState) {
              targetChat.unreadCount = liveState.unreadCount;
              targetChat.isMarkedUnread = liveState.isMarkedUnread;
              alreadyRead = liveState.unreadCount === 0 && !liveState.isMarkedUnread;
            }
          }

          const recentMsgs = await this.getMessages(chatId, 5);
          const latestMsg = recentMsgs[recentMsgs.length - 1];
          if (latestMsg) {
            this.emitToRenderer('wa:message-received', {
              chat: targetChat,
              message: latestMsg,
              alreadyRead,
            });
          } else if (alreadyRead) {
            this.emitToRenderer('wa:chats-loaded', allChats);
          }
        } else {
          this.emitToRenderer('wa:chats-loaded', allChats);
        }
      } catch (err) {
        console.error('[WhatsAppService] Error handling message_create:', err);
      }
    });

    this.client.on('message_ack', (msg: any, ack: number) => {
      try {
        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          return val._serialized || val.id || '';
        };
        const messageId = serializeId(msg?.id);
        const chatId = serializeId(msg?.to || msg?.from || msg?.id?.remote);
        const mappedAck = mapAck(ack);

        this.emitToRenderer('wa:message-ack', {
          chatId,
          messageId,
          ack: mappedAck,
        });
      } catch (err) {
        console.error('[WhatsAppService] Error handling message_ack:', err);
      }
    });

    this.client.on('message_reaction', async (reaction: any) => {
      try {
        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          return val._serialized || val.id || '';
        };

        const serializeKey = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (val._serialized) return val._serialized;
          const fromMe = Boolean(val.fromMe);
          const remote = serializeId(val.remote);
          const id = val.id || '';
          if (remote && id) {
            return `${fromMe}_${remote}_${id}`;
          }
          return id;
        };

        const parentId =
          serializeKey(reaction.msgId) ||
          serializeKey(reaction.parentMsgKey) ||
          serializeKey(reaction.reactionParentKey) ||
          '';

        let chatId =
          serializeId(reaction.msgId?.remote) ||
          serializeId(reaction.parentMsgKey?.remote) ||
          '';
        if (!chatId && parentId) {
          const match = parentId.match(/_([0-9a-zA-Z._-]+@(c\.us|g\.us|broadcast))_/);
          if (match) {
            chatId = match[1];
          } else {
            const parts = parentId.split('_');
            if (parts.length >= 2 && (parts[1].endsWith('@c.us') || parts[1].endsWith('@g.us'))) {
              chatId = parts[1];
            }
          }
        }

        const emoji = String(reaction.reaction || reaction.reactionText || '').trim();

        let senderId =
          serializeId(reaction.senderId) ||
          serializeId(reaction.senderUserJid) ||
          serializeId(reaction.author) ||
          serializeId(reaction.from) ||
          '';

        let fromMe = Boolean(reaction.id?.fromMe ?? reaction.msgKey?.fromMe ?? false);
        if (!fromMe && typeof reaction.id === 'string' && reaction.id.startsWith('true_')) {
          fromMe = true;
        }
        if (!fromMe && this.client?.info?.wid) {
          const myWid = serializeId(this.client.info.wid);
          if (myWid && senderId && (senderId === myWid || senderId.split('@')[0] === myWid.split('@')[0])) {
            fromMe = true;
          }
        }

        let senderName: string | undefined;
        let senderAvatar: string | undefined;
        if (fromMe) {
          senderName = 'Você';
        } else if (senderId && this.client?.pupPage) {
          try {
            const info = await this.client.pupPage.evaluate(async (sJid: string) => {
              const w = window as any;
              const c = w.require?.('WAWebCollections')?.Contact?.get?.(sJid);
              const name = c?.name || c?.shortName || c?.displayName || c?.pushname || c?.formattedTitle || '';
              const pic = w.require?.('WAWebCollections')?.ProfilePicThumb?.get?.(sJid);
              const avatar = pic?.eurl || pic?.img || pic?.imgFull || '';
              return { name, avatar };
            }, senderId);
            if (info) {
              senderName = info.name || undefined;
              senderAvatar = info.avatar || undefined;
            }
          } catch {
            // Ignore contact lookup error
          }
        }

        // Tenta obter também a lista completa e oficial de reações atualizadas para essa mensagem
        let fullReactions: any[] | undefined;
        if (this.client?.pupPage && parentId) {
          try {
            fullReactions = await this.client.pupPage.evaluate(async (pId: string) => {
              const w = window as any;
              const ReactionsCol = w.require?.('WAWebCollections')?.Reactions;
              if (!ReactionsCol) return null;
              let rObj = ReactionsCol.get?.(pId);
              if (!rObj && ReactionsCol.find) {
                rObj = await Promise.race([
                  ReactionsCol.find(pId),
                  new Promise((r) => setTimeout(() => r(null), 300)),
                ]);
              }
              if (!rObj) return null;
              const rawList =
                typeof rObj.reactions?.serialize === 'function'
                  ? rObj.reactions.serialize()
                  : typeof rObj.reactions?.getModelsArray === 'function'
                  ? rObj.reactions.getModelsArray()
                  : Array.isArray(rObj.reactions)
                  ? rObj.reactions
                  : [];
              if (!rawList || rawList.length === 0) return null;
              return rawList.map((r: any) => ({
                emoji: r.aggregateEmoji || r.reactionText || r.emoji || r.id,
                count: Number(r.count || (r.senders?.length ?? 1)),
                fromMe: Boolean(r.hasReactionByMe),
                senders: (r.senders || []).map((s: any) => ({
                  id: s.senderUserJid || s.author || '',
                  fromMe: Boolean(s.msgKey?.fromMe ?? s.fromMe ?? false),
                  timestamp: Number(s.timestamp || 0),
                })),
              }));
            }, parentId);
          } catch {
            // Ignore error
          }
        }

        if (parentId) {
          this.emitToRenderer('wa:reaction-received', {
            messageId: parentId,
            chatId,
            reaction: emoji,
            senderId,
            senderName,
            senderAvatar,
            fromMe,
            reactions: fullReactions || undefined,
            timestamp: reaction.timestamp ? Number(reaction.timestamp) : Date.now(),
          });
        }
      } catch (err) {
        console.error('[WhatsAppService] Error handling message_reaction:', err);
      }
    });

    this.client.on('vote_update', async (vote: any) => {
      try {
        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          return val._serialized || val.id || '';
        };

        const parentId =
          serializeId(vote?.parentMessage?.id) ||
          serializeId(vote?.parentMsgKey) ||
          '';
        if (!parentId) return;

        let chatId =
          serializeId(vote?.parentMessage?.to) ||
          serializeId(vote?.parentMessage?.from) ||
          serializeId(vote?.parentMessage?.id?.remote) ||
          serializeId(vote?.parentMsgKey?.remote) ||
          '';
        if (!chatId && parentId) {
          const match = parentId.match(/_([0-9a-zA-Z._-]+@(c\.us|g\.us|broadcast|lid))_/);
          if (match) {
            chatId = match[1];
          }
        }

        const pollData = await this.getPollDataForMessage(chatId, parentId);
        if (pollData) {
          this.emitToRenderer('wa:poll-vote-received', {
            chatId,
            messageId: parentId,
            pollData,
          });
        }
      } catch (err) {
        console.error('[WhatsAppService] Error handling vote_update:', err);
      }
    });

    this.client.on('message_revoke_everyone', async (after: any, before: any) => {
      try {
        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          return val._serialized || val.id || '';
        };

        const messageId = serializeId(after?.id) || serializeId(before?.id);
        const chatId = serializeId(
          after?.to || after?.from || after?.id?.remote || before?.to || before?.from || before?.id?.remote
        );

        if (messageId && chatId) {
          this.emitToRenderer('wa:message-deleted', {
            chatId,
            messageId,
            everyone: true,
          });
        }
      } catch (err) {
        console.error('[WhatsAppService] Error handling message_revoke_everyone:', err);
      }
    });

    this.client.on('message_revoke_me', async (msg: any) => {
      try {
        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          return val._serialized || val.id || '';
        };

        const messageId = serializeId(msg?.id);
        const chatId = serializeId(msg?.to || msg?.from || msg?.id?.remote);

        if (messageId && chatId) {
          this.emitToRenderer('wa:message-deleted', {
            chatId,
            messageId,
            everyone: false,
          });
        }
      } catch (err) {
        console.error('[WhatsAppService] Error handling message_revoke_me:', err);
      }
    });

    this.client.on('disconnected', (reason: string) => {
      if (gen !== this.initGeneration) return;
      console.warn('[WhatsAppService] Client disconnected:', reason);
      this.stopStartupMonitor();
      if (this.syncTimer) {
        clearInterval(this.syncTimer);
        this.syncTimer = null;
      }
      if (this.offlineSettleTimer) {
        clearTimeout(this.offlineSettleTimer);
        this.offlineSettleTimer = null;
      }
      if (this.unreadRefreshTimer) {
        clearTimeout(this.unreadRefreshTimer);
        this.unreadRefreshTimer = null;
      }
      this.isStabilizingInitialSync = false;
      this.isOfflineDeliveryActive = false;
      this.qrDataUrl = null;
      const reasonStr = String(reason || '');
      const upper = reasonStr.toUpperCase();
      const isTokenLost =
        upper.includes('LOGOUT') ||
        upper.includes('UNPAIRED') ||
        upper.includes('NAVIGATION');
      const isQrExpired = upper.includes('MAX QRCODE') || upper.includes('QRCODE');

      this.updateStatus('disconnected', reasonStr, {
        stage: isTokenLost ? 'session_expired' : 'disconnected',
        title: isQrExpired
          ? 'QR Code expirou'
          : isTokenLost
          ? 'Sessão desconectada (token perdido)'
          : 'Conexão com o WhatsApp perdida',
        detail: isQrExpired
          ? 'O tempo para escanear o QR Code terminou. Clique abaixo para gerar um novo QR Code.'
          : isTokenLost
          ? 'O acesso foi encerrado no celular ou o token expirou. Leia o QR Code novamente para reconectar.'
          : 'A conexão foi interrompida. Você pode tentar reconectar ou ler um novo QR Code.',
        isConnected: false,
        hasSavedSession: this.hasSavedLocalAuthSession(),
        canRetry: true,
        needsQrCode: true,
        progressPercent: null,
        waWebState: reasonStr || 'DISCONNECTED',
        reason: reasonStr || 'DISCONNECTED',
      });
    });
  }

  public async getRecentChats(): Promise<FormattedChatSummary[]> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return [];
    }

    try {
      const rawChats = await this.client.pupPage.evaluate(async () => {
        const w = window as unknown as {
          require: (mod: string) => Record<string, any>;
        };
        const collections = w.require('WAWebCollections');
        const ChatCol = collections.Chat;
        const ProfilePicThumb = collections.ProfilePicThumb;
        const ContactCol = collections.Contact;
        const widFactory = w.require('WAWebWidFactory');
        const ContactGetters = w.require('WAWebContactGetters');
        const lidUtils = w.require('WAWebLidMigrationUtils');

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        const getProp = (obj: any, key: string): any => {
          if (!obj) return undefined;
          if (typeof obj.get === 'function') {
            try {
              const v = obj.get(key);
              if (v !== undefined) return v;
            } catch (_) {}
          }
          return obj[key] ?? obj.attributes?.[key] ?? obj.__x?.[key] ?? obj._data?.[key];
        };

        const isRawMediaBase64OrKey = (str: any): boolean => {
          if (!str || typeof str !== 'string') return false;
          const trimmed = str.trim();
          if (/\s/.test(trimmed)) return false;

          if (
            trimmed.startsWith('data:image/') ||
            trimmed.startsWith('data:video/') ||
            trimmed.startsWith('/9j/') ||
            trimmed.startsWith('iVBORw0KGgo') ||
            trimmed.startsWith('R0lGODlh') ||
            trimmed.startsWith('UklGR')
          ) {
            return true;
          }

          if (trimmed.length < 32) return false;
          if (/^[A-Za-zÀ-ÿ]+$/.test(trimmed)) return false;

          const uniqueChars = new Set(trimmed);
          if (uniqueChars.size <= 5) return false;

          if (/^[A-Za-z0-9+/=]{40,70}$/.test(trimmed) && trimmed.endsWith('=') && /[0-9]/.test(trimmed)) {
            return true;
          }

          if (trimmed.length >= 100 && /^[A-Za-z0-9+/=]+$/.test(trimmed)) {
            const hasSymbols = /[+/=]/.test(trimmed);
            const hasDigits = /[0-9]/.test(trimmed);
            const hasUpper = /[A-Z]/.test(trimmed);
            const hasLower = /[a-z]/.test(trimmed);
            if (hasDigits && (hasSymbols || (hasUpper && hasLower))) {
              return true;
            }
          }

          return false;
        };

        const checkIsViewOnce = (m: any): boolean => {
          if (!m) return false;

          const rawTypeEarly = String(getProp(m, 'type') || '');
          if (
            rawTypeEarly === 'poll_creation' ||
            rawTypeEarly === 'pollCreation' ||
            rawTypeEarly === 'poll_update' ||
            rawTypeEarly === 'event_creation' ||
            rawTypeEarly === 'scheduled_event_creation' ||
            rawTypeEarly === 'vcard' ||
            rawTypeEarly === 'multi_vcard' ||
            rawTypeEarly === 'location' ||
            rawTypeEarly === 'live_location' ||
            Boolean(getProp(m, 'pollName')) ||
            (Array.isArray(getProp(m, 'pollOptions')) && getProp(m, 'pollOptions').length > 0)
          ) {
            return false;
          }

          const mediaData = getProp(m, 'mediaData') || m.mediaData || m.__x_mediaData;
          const dataObj = m._data || {};

          if (
            getProp(m, 'isViewOnce') ||
            getProp(m, 'viewOnce') ||
            getProp(m, 'isViewOnceOpened') ||
            getProp(m, 'viewOnceOpened') ||
            getProp(m, 'isViewOnceV2') ||
            getProp(m, 'viewOnceV2') ||
            getProp(m, 'isViewOnceV1') ||
            getProp(m, 'viewOnceMessage') ||
            getProp(m, 'viewOnceMessageV2') ||
            getProp(m, 'viewOnceMessageV2Extension') ||
            getProp(m, 'type') === 'view_once' ||
            getProp(m, 'subtype') === 'view_once' ||
            m.isViewOnce === true ||
            m.viewOnce === true ||
            m.isViewOnceOpened === true ||
            m.viewOnceOpened === true ||
            m.__x_isViewOnce === true ||
            m.__x_isViewOnceOpened === true ||
            m.__x_viewOnce === true ||
            m.__x_viewOnceOpened === true ||
            (typeof m.isViewOnce === 'function' && m.isViewOnce()) ||
            (typeof m.isViewOnceOpened === 'function' && m.isViewOnceOpened()) ||
            (mediaData && (
              getProp(mediaData, 'isViewOnce') ||
              getProp(mediaData, 'viewOnce') ||
              getProp(mediaData, 'isViewOnceOpened') ||
              getProp(mediaData, 'viewOnceOpened') ||
              getProp(mediaData, 'isViewOnceV2') ||
              mediaData.isViewOnce === true ||
              mediaData.viewOnce === true ||
              mediaData.isViewOnceOpened === true ||
              mediaData.viewOnceOpened === true
            )) ||
            (dataObj && (
              dataObj.isViewOnce === true ||
              dataObj.viewOnce === true ||
              dataObj.isViewOnceOpened === true ||
              dataObj.viewOnceOpened === true ||
              dataObj.type === 'view_once' ||
              dataObj.subtype === 'view_once' ||
              dataObj.viewOnceMessage ||
              dataObj.viewOnceMessageV2
            ))
          ) {
            return true;
          }

          if (typeof m.serialize === 'function') {
            try {
              const s = m.serialize();
              if (
                s?.isViewOnce ||
                s?.viewOnce ||
                s?.isViewOnceOpened ||
                s?.viewOnceOpened ||
                s?.type === 'view_once' ||
                s?.subtype === 'view_once' ||
                s?.viewOnceMessage ||
                s?.viewOnceMessageV2 ||
                s?.mediaData?.isViewOnce ||
                s?.mediaData?.isViewOnceOpened
              ) {
                return true;
              }
            } catch (_) {}
          }

          const fromMe = Boolean(m.id?.fromMe || m.fromMe);
          const rawType = String(getProp(m, 'type') || '');
          const directPath = getProp(m, 'directPath') || (mediaData && getProp(mediaData, 'directPath'));
          const renderableUrl = getProp(mediaData, 'renderableUrl');
          const body = String(getProp(m, 'body') || '').trim();
          const caption = String(getProp(m, 'caption') || '').trim();

          // 2. Se o body for uma mediaKey pura em base64 (como 'MLFJqi4g1bZ/UbmrH/S/PBh146yzj/jPL+RvuwYUwsUiqLiH/2Q==')
          // Nenhum texto humano real é uma chave base64 pura de 40 a 70 caracteres terminada em '='
          const isMediaKey = /^[A-Za-z0-9+/=]{40,70}$/.test(body) && body.endsWith('=') && !/\s/.test(body);
          if (isMediaKey) {
            return true;
          }

          // 3. Se for mídia sem directPath e sem renderableUrl:
          // Se for enviada por nós (fromMe) sem legenda e sem corpo, é uma visualização única enviada pelo celular
          if ((rawType === 'image' || rawType === 'video' || rawType === 'view_once') && !directPath && !renderableUrl) {
            if (!fromMe || (!caption && !body)) {
              return true;
            }
          }

          // 4. Se for mensagem sem texto, sem legenda, sem directPath e sem renderableUrl
          if (
            !body &&
            !caption &&
            !directPath &&
            !renderableUrl &&
            rawType !== 'chat' &&
            rawType !== 'ptt' &&
            rawType !== 'audio' &&
            rawType !== 'sticker' &&
            rawType !== 'document' &&
            rawType !== 'revoked' &&
            rawType !== 'reaction'
          ) {
            return true;
          }

          return false;
        };

        const loadIdbContactMap = async (): Promise<Map<string, any>> => {
          return new Promise((resolve) => {
            const timer = setTimeout(() => resolve(new Map()), 300);
            try {
              const req = indexedDB.open('model-storage');
              req.onerror = () => {
                clearTimeout(timer);
                resolve(new Map());
              };
              req.onsuccess = (e: any) => {
                try {
                  const db = e.target.result;
                  let storeName = '';
                  if (db.objectStoreNames.contains('contact')) {
                    storeName = 'contact';
                  } else if (db.objectStoreNames.contains('contacts')) {
                    storeName = 'contacts';
                  }
                  if (!storeName) {
                    clearTimeout(timer);
                    resolve(new Map());
                    return;
                  }
                  const tx = db.transaction(storeName, 'readonly');
                  const store = tx.objectStore(storeName);
                  const getAllReq = store.getAll();
                  getAllReq.onsuccess = (ev: any) => {
                    clearTimeout(timer);
                    const list = ev.target.result || [];
                    const map = new Map<string, any>();
                    const toBrKey = (val: string) => {
                      const d = (val || '').split('@')[0].replace(/\D/g, '');
                      if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
                        return `br:${d.slice(0, 4)}${d.slice(-8)}`;
                      }
                      return '';
                    };
                    const setWithPriority = (k: string, item: any) => {
                      if (!k) return;
                      const prev = map.get(k);
                      if (!prev || (!prev.name && (item.name || item.shortName || item.displayName))) {
                        map.set(k, item);
                      }
                    };
                    for (const item of list) {
                      if (item && item.id) {
                        const strId =
                          typeof item.id === 'string'
                            ? item.id
                            : item.id._serialized || '';
                        if (strId) {
                          setWithPriority(strId, item);
                          const cleanId = strId.split('@')[0];
                          if (cleanId) setWithPriority(cleanId, item);
                          setWithPriority(toBrKey(strId), item);
                        }
                        if (item.phoneNumber) {
                          const pn =
                            typeof item.phoneNumber === 'string'
                              ? item.phoneNumber
                              : item.phoneNumber._serialized || '';
                          if (pn) {
                            setWithPriority(pn, item);
                            const clean = pn.split('@')[0];
                            if (clean) setWithPriority(clean, item);
                            setWithPriority(toBrKey(pn), item);
                          }
                        }
                      }
                    }
                    resolve(map);
                  };
                  getAllReq.onerror = () => {
                    clearTimeout(timer);
                    resolve(new Map());
                  };
                } catch (_) {
                  clearTimeout(timer);
                  resolve(new Map());
                }
              };
            } catch (_) {
              clearTimeout(timer);
              resolve(new Map());
            }
          });
        };

        const idbMap = await loadIdbContactMap();

        const getBrPhoneKey = (val: string): string => {
          const d = (val || '').split('@')[0].replace(/\D/g, '');
          if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
            return `br:${d.slice(0, 4)}${d.slice(-8)}`;
          }
          return '';
        };

        const isPhoneLikeStr = (val: any): boolean => {
          if (!val || typeof val !== 'string') return true;
          const trimmed = val.replace(/^~/, '').trim();
          if (!trimmed) return true;
          if (trimmed.startsWith('+')) return true;
          if (trimmed.endsWith('@c.us') || trimmed.endsWith('@lid') || trimmed.endsWith('@g.us')) return true;
          const digits = trimmed.replace(/\D/g, '');
          const letters = trimmed.replace(/[^a-zA-Z\u00C0-\u00FF]/g, '');
          if (digits.length >= 8 && letters.length === 0) return true;
          return false;
        };

        const hasExplicitSavedName = (obj: any): boolean => {
          if (!obj) return false;
          const raw =
            (ContactGetters?.getName ? (() => { try { return ContactGetters.getName(obj); } catch { return ''; } })() : '') ||
            (typeof obj.get === 'function' ? (() => { try { return obj.get('name') || obj.get('shortName') || obj.get('displayName'); } catch { return ''; } })() : '') ||
            obj.name ||
            obj.shortName ||
            obj.displayName ||
            obj.attributes?.name ||
            obj.attributes?.shortName ||
            obj.attributes?.displayName ||
            obj.__x_name ||
            obj._data?.name ||
            '';
          return Boolean(raw && !isPhoneLikeStr(String(raw)));
        };

        const extractRealSavedName = (obj: any): string => {
          if (!obj) return '';
          const candidates: any[] = [];
          if (ContactGetters?.getName) {
            try { candidates.push(ContactGetters.getName(obj)); } catch (_) {}
          }
          if (typeof obj.get === 'function') {
            try {
              candidates.push(obj.get('name'), obj.get('shortName'), obj.get('displayName'));
            } catch (_) {}
          }
          candidates.push(
            obj.name,
            obj.shortName,
            obj.displayName,
            obj.attributes?.name,
            obj.attributes?.shortName,
            obj.attributes?.displayName,
            obj.__x_name,
            obj.__x_shortName,
            obj.__x_displayName,
            obj._data?.name,
            obj._data?.shortName,
            obj._data?.displayName
          );
          if (obj.isBusiness || obj.isEnterprise) {
            candidates.push(
              obj.verifiedName,
              obj.attributes?.verifiedName,
              ContactGetters?.getVerifiedName ? (() => { try { return ContactGetters.getVerifiedName(obj); } catch { return ''; } })() : ''
            );
          }

          for (const c of candidates) {
            if (typeof c === 'string') {
              const clean = c.replace(/^~/, '').trim();
              if (clean && !isPhoneLikeStr(clean)) {
                return clean;
              }
            }
          }

          // Fallback para formattedTitle apenas se não for número de telefone e for um contato salvo
          const ft =
            (typeof obj.get === 'function' ? (() => { try { return obj.get('formattedTitle'); } catch { return ''; } })() : '') ||
            obj.formattedTitle ||
            obj.attributes?.formattedTitle ||
            '';
          if (typeof ft === 'string') {
            const cleanFt = ft.replace(/^~/, '').trim();
            if (cleanFt && !isPhoneLikeStr(cleanFt)) {
              const push = String(
                (typeof obj.get === 'function' ? (() => { try { return obj.get('pushname') || obj.get('notifyName'); } catch { return ''; } })() : '') ||
                obj.pushname ||
                obj.notifyName ||
                obj.attributes?.pushname ||
                obj.attributes?.notifyName ||
                ''
              ).replace(/^~/, '').trim();
              if (
                obj.isMyContact ||
                obj.isAddressBookContact ||
                obj.attributes?.isMyContact ||
                obj.attributes?.isAddressBookContact ||
                cleanFt !== push
              ) {
                return cleanFt;
              }
            }
          }
          return '';
        };

        const extractPushnameFromObj = (obj: any): string => {
          if (!obj) return '';
          let p = '';
          if (ContactGetters?.getPushname) {
            try { p = ContactGetters.getPushname(obj) || ''; } catch (_) {}
          }
          if (!p) {
            p =
              (typeof obj.get === 'function'
                ? (() => { try { return obj.get('pushname') || obj.get('notifyName'); } catch { return ''; } })()
                : '') ||
              obj.pushname ||
              obj.notifyName ||
              obj.attributes?.pushname ||
              obj.attributes?.notifyName ||
              obj.__x_pushname ||
              obj.__x_notifyName ||
              obj._data?.pushname ||
              obj._data?.notifyName ||
              '';
          }
          const clean = String(p || '').replace(/^~/, '').trim();
          return clean && !isPhoneLikeStr(clean) ? clean : '';
        };

        const contactIndex = new Map<string, any>();
        const setContactIndex = (k: string, cm: any) => {
          if (!k || !cm) return;
          const prev = contactIndex.get(k);
          if (!prev || (!hasExplicitSavedName(prev) && hasExplicitSavedName(cm))) {
            contactIndex.set(k, cm);
          }
        };
        try {
          if (ContactCol?.getModelsArray) {
            const arr = ContactCol.getModelsArray();
            for (const cm of arr) {
              if (!cm) continue;
              const sid = serializeId(cm.id);
              if (sid) {
                setContactIndex(sid, cm);
                const user = sid.split('@')[0];
                if (user) setContactIndex(user, cm);
                setContactIndex(getBrPhoneKey(sid), cm);
              }
              if (cm.lid) {
                const lidSid = serializeId(cm.lid);
                if (lidSid) {
                  setContactIndex(lidSid, cm);
                  const lidUser = lidSid.split('@')[0];
                  if (lidUser) setContactIndex(lidUser, cm);
                }
              }
              if (cm.phoneNumber) {
                const pnSid = serializeId(cm.phoneNumber);
                if (pnSid) {
                  setContactIndex(pnSid, cm);
                  const pnUser = pnSid.split('@')[0];
                  if (pnUser) setContactIndex(pnUser, cm);
                  setContactIndex(getBrPhoneKey(pnSid), cm);
                }
              }
            }
          }
        } catch (_) {}

        const formatPhone = (num: string) => {
          if (!num) return '';
          const digits = num.replace(/\D/g, '');
          if (digits.length === 13 && digits.startsWith('55')) {
            return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
          }
          if (digits.length === 12 && digits.startsWith('55')) {
            return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
          }
          return digits ? `+${digits}` : num;
        };

        const resolveSender = (rawAuthor: any, notifyName?: string) => {
          const authorId = serializeId(rawAuthor);
          if (!authorId && !rawAuthor) {
            const cleanNotify = (notifyName || '').replace(/^~/, '').trim();
            return {
              senderName: cleanNotify ? `~${cleanNotify}` : '',
              isSavedContact: false,
              savedName: '',
              pushname: cleanNotify,
              contact: null,
              cleanPhone: '',
              phoneNumber: '',
            };
          }

          const candidateContacts: any[] = [];
          const addCandidateContact = (c: any) => {
            if (c && !candidateContacts.includes(c)) candidateContacts.push(c);
          };

          if (rawAuthor && typeof rawAuthor === 'object') {
            try { addCandidateContact(ContactCol?.get(rawAuthor)); } catch (_) {}
          }
          if (authorId) {
            try { addCandidateContact(ContactCol?.get(authorId)); } catch (_) {}
            addCandidateContact(contactIndex.get(authorId));
            const rawUser = authorId.split('@')[0];
            if (rawUser) addCandidateContact(contactIndex.get(rawUser));
          }

          let pnWidStr = '';
          if (lidUtils?.toPn) {
            try {
              let targetWid = rawAuthor;
              if ((!targetWid || typeof targetWid !== 'object') && authorId && widFactory?.createWid) {
                targetWid = widFactory.createWid(authorId);
              }
              if (targetWid) {
                const pnWid = lidUtils.toPn(targetWid);
                if (pnWid) {
                  pnWidStr = serializeId(pnWid);
                  try { addCandidateContact(ContactCol?.get(pnWid)); } catch (_) {}
                  if (pnWidStr) {
                    addCandidateContact(contactIndex.get(pnWidStr));
                    addCandidateContact(contactIndex.get(pnWidStr.split('@')[0]));
                  }
                }
              }
            } catch (_) {}
          }

          // Extrai phoneNumber de qualquer candidato já encontrado
          for (const cc of [...candidateContacts]) {
            const cPn = serializeId(cc?.phoneNumber);
            if (cPn) {
              if (!pnWidStr) pnWidStr = cPn;
              try { addCandidateContact(ContactCol?.get(cPn)); } catch (_) {}
              addCandidateContact(contactIndex.get(cPn));
              addCandidateContact(contactIndex.get(cPn.split('@')[0]));
            }
          }

          const brKeyAuthor = getBrPhoneKey(pnWidStr || authorId);
          if (brKeyAuthor) {
            addCandidateContact(contactIndex.get(brKeyAuthor));
          }

          const candidateIdbItems: any[] = [];
          const addCandidateIdb = (item: any) => {
            if (item && !candidateIdbItems.includes(item)) candidateIdbItems.push(item);
          };
          if (authorId) {
            addCandidateIdb(idbMap.get(authorId));
            addCandidateIdb(idbMap.get(authorId.split('@')[0]));
          }
          if (pnWidStr) {
            addCandidateIdb(idbMap.get(pnWidStr));
            addCandidateIdb(idbMap.get(pnWidStr.split('@')[0]));
          }
          if (brKeyAuthor) {
            addCandidateIdb(idbMap.get(brKeyAuthor));
          }

          const idbItemWithPhone = candidateIdbItems.find((it) => it?.phoneNumber);
          const idbPhone = idbItemWithPhone?.phoneNumber
            ? serializeId(idbItemWithPhone.phoneNumber) || String(idbItemWithPhone.phoneNumber)
            : '';

          if (idbPhone) {
            try { addCandidateContact(ContactCol?.get(idbPhone)); } catch (_) {}
            addCandidateContact(contactIndex.get(idbPhone));
            addCandidateContact(contactIndex.get(idbPhone.split('@')[0]));
            const brKeyIdb = getBrPhoneKey(idbPhone);
            if (brKeyIdb) {
              addCandidateContact(contactIndex.get(brKeyIdb));
              addCandidateIdb(idbMap.get(brKeyIdb));
            }
          }

          const resolvedPhone =
            idbPhone ||
            pnWidStr ||
            (authorId.includes('@c.us') ? authorId : '');
          const cleanPhone = resolvedPhone
            ? resolvedPhone.split('@')[0]
            : authorId.split('@')[0];

          const contact =
            candidateContacts.find((c) => extractRealSavedName(c)) ||
            candidateContacts[0] ||
            null;
          const idbItem =
            candidateIdbItems.find((it) => extractRealSavedName(it)) ||
            candidateIdbItems[0] ||
            null;

          let savedName = '';
          for (const cc of candidateContacts) {
            savedName = extractRealSavedName(cc);
            if (savedName) break;
          }
          if (!savedName) {
            for (const it of candidateIdbItems) {
              savedName = extractRealSavedName(it);
              if (savedName) break;
            }
          }

          const cleanSaved = savedName ? savedName.replace(/^~/, '').trim() : '';
          const isRealSavedName = Boolean(cleanSaved && !isPhoneLikeStr(cleanSaved));

          let pushname = '';
          for (const cc of candidateContacts) {
            pushname = extractPushnameFromObj(cc);
            if (pushname) break;
          }
          if (!pushname) {
            for (const it of candidateIdbItems) {
              pushname = extractPushnameFromObj(it);
              if (pushname) break;
            }
          }
          if (!pushname && notifyName) {
            const cleanN = notifyName.replace(/^~/, '').trim();
            if (cleanN && !isPhoneLikeStr(cleanN)) {
              pushname = cleanN;
            }
          }
          const cleanPushname = pushname ? pushname.replace(/^~/, '').trim() : '';

          if (isRealSavedName) {
            return {
              senderName: cleanSaved,
              isSavedContact: true,
              savedName: cleanSaved,
              pushname: cleanPushname,
              contact,
              phoneNumber: resolvedPhone,
              cleanPhone,
            };
          }

          if (cleanPushname) {
            return {
              senderName: `~${cleanPushname}`,
              isSavedContact: false,
              savedName: '',
              pushname: cleanPushname,
              contact,
              phoneNumber: resolvedPhone,
              cleanPhone,
            };
          }

          const formattedPhone = formatPhone(cleanPhone);
          return {
            senderName: formattedPhone || cleanPhone || 'Membro',
            isSavedContact: false,
            savedName: '',
            pushname: '',
            contact,
            phoneNumber: resolvedPhone,
            cleanPhone,
          };
        };

        const myIds = new Set<string>();
        try {
          const mePrefs = (typeof w.require === 'function' ? w.require('WAWebUserPrefsMeUser') : null) || {};
          const connMod = (typeof w.require === 'function' ? w.require('WAWebConnModel') : null) || {};
          const addMe = (val: any) => {
            if (!val) return;
            const sid = serializeId(val);
            if (sid) {
              myIds.add(sid);
              const u = sid.split('@')[0];
              if (u) myIds.add(u);
            }
          };
          addMe(mePrefs.getMaybeMePnUser?.());
          addMe(mePrefs.getMaybeMeLidUser?.());
          addMe(mePrefs.getMeUser?.());
          addMe(connMod.Conn?.wid);
        } catch (_) {}

        const formatMentionsInText = (
          rawText: string,
          rawMsg?: any
        ): { text: string; mentions: string[] } => {
          if (!rawText || typeof rawText !== 'string' || !rawText.includes('@')) {
            return { text: rawText || '', mentions: [] };
          }

          let formatted = rawText;
          const collectedMentions: string[] = [];

          const mentionedJids: any[] = Array.isArray(rawMsg?.mentionedJidList)
            ? rawMsg.mentionedJidList
            : [];

          for (const item of mentionedJids) {
            if (!item) continue;
            const sid = serializeId(item);
            const user = sid ? sid.split('@')[0] : (typeof item === 'string' ? item : item.user);
            if (!user) continue;

            let displayName = '';
            if (myIds.has(user) || myIds.has(sid)) {
              displayName = 'Você';
            } else {
              const senderInfo = resolveSender(item);
              const name =
                senderInfo.savedName ||
                senderInfo.pushname ||
                senderInfo.senderName;
              displayName = name ? name.replace(/^~/, '').trim() : '';
            }

            if (displayName) {
              if (!collectedMentions.includes(displayName)) {
                collectedMentions.push(displayName);
              }
              const escapedUser = user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const regWithServer = new RegExp(`@${escapedUser}@(lid|c\\.us)(?=[^a-zA-Z0-9_]|$)`, 'g');
              const regUserOnly = new RegExp(`@${escapedUser}(?=[^a-zA-Z0-9_]|$)`, 'g');
              formatted = formatted.replace(regWithServer, `@${displayName}`);
              formatted = formatted.replace(regUserOnly, `@${displayName}`);
            }
          }

          const groupMentions: any[] = Array.isArray(rawMsg?.groupMentions) ? rawMsg.groupMentions : [];
          for (const gm of groupMentions) {
            if (!gm) continue;
            const gJid = serializeId(gm.groupJid);
            const gUser = gJid ? gJid.split('@')[0] : '';
            const subject = gm.groupSubject || '';
            if (gUser && subject) {
              if (!collectedMentions.includes(subject)) {
                collectedMentions.push(subject);
              }
              const escaped = gUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const reg = new RegExp(`@${escaped}(?=[^a-zA-Z0-9_]|$)`, 'g');
              formatted = formatted.replace(reg, `@${subject}`);
            }
          }

          formatted = formatted.replace(/@(\d{7,20})(?=[^a-zA-Z0-9_]|$)/g, (match, digits) => {
            if (myIds.has(digits)) {
              if (!collectedMentions.includes('Você')) {
                collectedMentions.push('Você');
              }
              return '@Você';
            }

            const contact = contactIndex.get(digits) || idbMap.get(digits);
            if (contact) {
              const senderInfo = resolveSender(contact);
              const name = senderInfo.savedName || senderInfo.pushname || senderInfo.senderName;
              if (name) {
                const cleanName = name.replace(/^~/, '').trim();
                if (cleanName && cleanName !== digits && !cleanName.startsWith('+')) {
                  if (!collectedMentions.includes(cleanName)) {
                    collectedMentions.push(cleanName);
                  }
                  return `@${cleanName}`;
                }
              }
            }

            try {
              if (widFactory?.createWid) {
                const widLid = widFactory.createWid(`${digits}@lid`);
                const senderLid = resolveSender(widLid);
                const nameLid = senderLid.savedName || senderLid.pushname || senderLid.senderName;
                if (nameLid) {
                  const clean = nameLid.replace(/^~/, '').trim();
                  if (clean && clean !== digits && !clean.startsWith('+')) {
                    if (!collectedMentions.includes(clean)) {
                      collectedMentions.push(clean);
                    }
                    return `@${clean}`;
                  }
                }

                const widPn = widFactory.createWid(`${digits}@c.us`);
                const senderPn = resolveSender(widPn);
                const namePn = senderPn.savedName || senderPn.pushname || senderPn.senderName;
                if (namePn) {
                  const clean = namePn.replace(/^~/, '').trim();
                  if (clean && clean !== digits && !clean.startsWith('+')) {
                    if (!collectedMentions.includes(clean)) {
                      collectedMentions.push(clean);
                    }
                    return `@${clean}`;
                  }
                }
              }
            } catch {}

            const formattedDigits = formatPhone(digits);
            if (formattedDigits && formattedDigits !== digits) {
              return `@${formattedDigits}`;
            }

            return match;
          });

          return { text: formatted, mentions: collectedMentions };
        };

        const allChats: any[] = ChatCol.getModelsArray()
          .filter((c: any) => {
            const cid = serializeId(c.id);
            return (
              !c.archive &&
              cid &&
              cid !== 'status@broadcast' &&
              !cid.endsWith('@newsletter')
            );
          })
          .sort((a: any, b: any) => {
            const pinA = Number(getProp(a, 'pin') || a.pin || 0);
            const pinB = Number(getProp(b, 'pin') || b.pin || 0);
            if (pinA > 0 && pinB === 0) return -1;
            if (pinB > 0 && pinA === 0) return 1;
            if (pinA > 0 && pinB > 0) return pinB - pinA;
            return (b.t || 0) - (a.t || 0);
          })
          .slice(0, 50);

        const results = [];

        for (const c of allChats) {
          const id: string = serializeId(c.id);
          const contactModel = ContactCol?.get(id) || c.contact;

          const msgs: any[] = (c.msgs?.getModelsArray?.() || []).filter(
            (m: any) =>
              !m.isNotification &&
              m.type !== 'e2e_notification' &&
              m.type !== 'gp2' &&
              m.type !== 'notification_template' &&
              m.type !== 'poll_update' &&
              m.type !== 'reaction'
          );
          const lastMsg = msgs[msgs.length - 1];
          const lastIncomingMsg = [...msgs].reverse().find((m: any) => !m.id?.fromMe);

          const isGroup = Boolean(c.groupMetadata || c.id?.server === 'g.us' || id.endsWith('@g.us'));
          let name: string = 'Contato';
          if (isGroup) {
            name =
              c.formattedTitle ||
              c.name ||
              contactModel?.name ||
              c.id?.user ||
              'Grupo';
          } else {
            const senderInfo = resolveSender(c.id, lastIncomingMsg?.notifyName);
            const savedContactName =
              senderInfo.savedName ||
              extractRealSavedName(c.contact) ||
              extractRealSavedName(contactModel) ||
              extractRealSavedName(c);
            const rawChatName = typeof c.name === 'string' ? c.name.trim() : '';
            const rawFormattedTitle = typeof c.formattedTitle === 'string' ? c.formattedTitle.trim() : '';
            const nonPhoneTitle =
              (rawChatName && !isPhoneLikeStr(rawChatName) ? rawChatName : '') ||
              (rawFormattedTitle && !isPhoneLikeStr(rawFormattedTitle) ? rawFormattedTitle : '');

            name =
              savedContactName ||
              nonPhoneTitle ||
              senderInfo.pushname ||
              extractPushnameFromObj(contactModel) ||
              extractPushnameFromObj(c.contact) ||
              (lastIncomingMsg?.notifyName && !isPhoneLikeStr(lastIncomingMsg.notifyName) ? lastIncomingMsg.notifyName : '') ||
              rawFormattedTitle ||
              rawChatName ||
              senderInfo.senderName ||
              c.id?.user ||
              'Contato';
          }

          let avatar = '';
          try {
            const pic = ProfilePicThumb?.get(id) || c.contact?.profilePicThumb;
            avatar = pic?.eurl || pic?.img || pic?.imgFull || '';
            if (!avatar && ProfilePicThumb?.find) {
              const found: any = await Promise.race([
                ProfilePicThumb.find(c.id),
                new Promise((r) => setTimeout(() => r(null), 350)),
              ]);
              avatar = found?.eurl || found?.img || '';
            }
          } catch {
            avatar = '';
          }

          const isMuted = Boolean(c.mute?.expiration && c.mute.expiration !== 0);
          const rawUnreadVal = Number(getProp(c, 'unreadCount') ?? c.unreadCount ?? 0);
          const rawUnread = Number.isFinite(rawUnreadVal) ? rawUnreadVal : 0;
          // No WhatsApp Web, unreadCount === -1 representa "marcado como não lido" manualmente;
          // quando lido em outro dispositivo, o WhatsApp Web zera unreadCount para 0.
          // Não confiar em flag local stale `markedAsUnread` quando rawUnread === 0.
          const isMarkedUnread = rawUnread < 0;
          let validatedUnread = isMarkedUnread ? -1 : (rawUnread > 0 ? rawUnread : 0);

          // Validação cruzada com o histórico de mensagens da conversa:
          // se o usuário já respondeu pelo celular (mensagem fromMe), mensagens anteriores a essa
          // resposta já foram lidas; limita unreadCount ao total de recebidas após a última fromMe.
          if (!isMarkedUnread && validatedUnread > 0 && msgs.length > 0) {
            let lastFromMeIdx = -1;
            for (let mi = msgs.length - 1; mi >= 0; mi--) {
              if (msgs[mi]?.id?.fromMe) {
                lastFromMeIdx = mi;
                break;
              }
            }
            if (lastFromMeIdx !== -1) {
              let incomingAfterMyLastMsg = 0;
              for (let mi = lastFromMeIdx + 1; mi < msgs.length; mi++) {
                if (!msgs[mi]?.id?.fromMe) {
                  incomingAfterMyLastMsg++;
                }
              }
              if (incomingAfterMyLastMsg < validatedUnread) {
                validatedUnread = incomingAfterMyLastMsg;
              }
            }
          }

          const unreadCount = validatedUnread;

          const unreadMentionCount = unreadCount > 0 ? Number(c.unreadMentionCount || 0) : 0;
          let hasMention = Boolean(isGroup && unreadCount > 0 && (c.hasUnreadMention || unreadMentionCount > 0));

          if (!hasMention && isGroup && unreadCount > 0) {
            const unreadMsgs = msgs.slice(-Math.min(unreadCount, 15));
            for (const um of unreadMsgs) {
              if (!um.id?.fromMe) {
                // 1. Menção direta ao usuário (@Você)
                const mentionedJids: any[] = Array.isArray(um.mentionedJidList) ? um.mentionedJidList : [];
                for (const mj of mentionedJids) {
                  const sid = serializeId(mj);
                  const u = sid ? sid.split('@')[0] : (typeof mj === 'string' ? mj : mj?.user || '');
                  if (u && (myIds.has(u) || myIds.has(sid))) {
                    hasMention = true;
                    break;
                  }
                }
                if (hasMention) break;

                // 2. Resposta a uma mensagem do usuário (citação / quote)
                const isQuotedFromMe = Boolean(
                  um.quotedMsg?.id?.fromMe ||
                  um.quotedMsg?.fromMe ||
                  um._quotedMsgObj?.id?.fromMe ||
                  um._quotedMsgObj?.fromMe
                );
                if (isQuotedFromMe) {
                  hasMention = true;
                  break;
                }

                if (um.quotedParticipant) {
                  const qsid = serializeId(um.quotedParticipant);
                  const qu = qsid ? qsid.split('@')[0] : (typeof um.quotedParticipant === 'string' ? um.quotedParticipant : um.quotedParticipant?.user || '');
                  if (qu && (myIds.has(qu) || myIds.has(qsid))) {
                    hasMention = true;
                    break;
                  }
                }
              }
            }
          }

          let senderName = '';
          if (lastMsg && !lastMsg.id?.fromMe && isGroup) {
            const info = resolveSender(lastMsg.author, lastMsg.notifyName);
            senderName = info.senderName;
          }

          let rawType = String(getProp(lastMsg, 'type') || 'chat');
          if (
            rawType !== 'poll_creation' &&
            (Boolean(getProp(lastMsg, 'pollName')) ||
              (Array.isArray(getProp(lastMsg, 'pollOptions')) &&
                getProp(lastMsg, 'pollOptions').length > 0))
          ) {
            rawType = 'poll_creation';
          }
          const isViewOnce = checkIsViewOnce(lastMsg);
          if (isViewOnce && (rawType === 'view_once' || rawType === 'chat')) {
            const mime = String(getProp(lastMsg, 'mimetype') || getProp(lastMsg?.mediaData, 'mimetype') || '');
            rawType = mime.startsWith('video/') ? 'video' : 'image';
          }
          const isChat = rawType === 'chat';
          const rawBody = isViewOnce
            ? String(getProp(lastMsg, 'caption') || '')
            : rawType === 'poll_creation'
            ? String(getProp(lastMsg, 'pollName') || getProp(lastMsg, 'body') || '')
            : isChat
            ? String(getProp(lastMsg, 'body') || '')
            : rawType === 'document'
            ? String(
                getProp(lastMsg, 'filename') ||
                  getProp(lastMsg?.mediaData, 'filename') ||
                  getProp(lastMsg, 'caption') ||
                  ''
              )
            : String(getProp(lastMsg, 'caption') || '');
          const formattedLastMsg = formatMentionsInText(rawBody, lastMsg);
          const cleanLastMsgText = isRawMediaBase64OrKey(formattedLastMsg.text) ? '' : formattedLastMsg.text;

          const rawPin = Number(getProp(c, 'pin') || c.pin || 0);
          const isChatPinned = Boolean(rawPin > 0 || c.isPinned || c.pinned);

          results.push({
            id,
            name,
            avatar,
            unreadCount,
            isMarkedUnread,
            isGroup,
            isMuted,
            hasMention,
            isPinned: isChatPinned,
            timestamp: Number(lastMsg?.t || c.t || 0),
            lastMsgType: rawType,
            lastMsgHasStickerAudio:
              rawType === 'sticker' && Boolean(getProp(lastMsg, 'stickerAudio') || lastMsg?.stickerAudio),
            lastMsgIsViewOnce: isViewOnce,
            lastMsgBody: cleanLastMsgText,
            lastMsgFromMe: Boolean(lastMsg?.id?.fromMe),
            lastMsgAck: Number(lastMsg?.ack || 0),
            lastMsgDuration: Number(lastMsg?.duration || 0),
            senderName,
          });
        }

        return results;
      });

      return rawChats.map((raw: any) => {
        if (raw.avatar) {
          this.avatarCache.set(raw.id, raw.avatar);
        }
        const avatar =
          raw.avatar ||
          this.avatarCache.get(raw.id) ||
          createInitialsAvatarDataUrl(raw.name);

        const isViewOnce = Boolean(
          raw.lastMsgIsViewOnce ||
          raw.lastMsgType === 'view_once'
        );

        let mediaType: 'text' | 'sticker' | 'photo' | 'video' | 'audio' = 'text';
        let text = raw.lastMsgBody || '';
        let duration: string | undefined;
        let hasAudio: boolean | undefined;

        if (raw.lastMsgType === 'sticker') {
          mediaType = 'sticker';
          hasAudio = Boolean(raw.lastMsgHasStickerAudio);
          text = hasAudio ? 'Figurinha com áudio' : 'Figurinha';
        } else if (raw.lastMsgType === 'image' || isViewOnce) {
          mediaType = 'photo';
          text = isViewOnce
            ? (raw.lastMsgBody ? `📷 Foto (1x): ${raw.lastMsgBody}` : '📷 Mensagem de visualização única')
            : (raw.lastMsgBody || 'Foto');
        } else if (
          raw.lastMsgType === 'video' ||
          raw.lastMsgType === 'ptv' ||
          raw.lastMsgType === 'gif'
        ) {
          mediaType = 'video';
          text = isViewOnce
            ? (raw.lastMsgBody ? `🎥 Vídeo (1x): ${raw.lastMsgBody}` : '🎥 Mensagem de visualização única')
            : (raw.lastMsgBody || 'Vídeo');
        } else if (raw.lastMsgType === 'ptt' || raw.lastMsgType === 'audio') {
          mediaType = 'audio';
          duration = formatDuration(raw.lastMsgDuration || 15);
          text = duration;
        } else if (raw.lastMsgType === 'revoked') {
          text = '🚫 Mensagem apagada';
        } else if (raw.lastMsgType === 'call_log') {
          text = '📞 Chamada de voz';
        } else if (raw.lastMsgType === 'document') {
          text = raw.lastMsgBody
            ? raw.lastMsgBody.startsWith('📄')
              ? raw.lastMsgBody
              : `📄 ${raw.lastMsgBody}`
            : '📄 Documento';
        } else if (raw.lastMsgType === 'poll_creation') {
          text = raw.lastMsgBody
            ? raw.lastMsgBody.startsWith('📊')
              ? raw.lastMsgBody
              : `📊 ${raw.lastMsgBody}`
            : '📊 Enquete';
        }

        const rawTimestampSec = Number(raw.timestamp || 0);
        const rawTimestampMs =
          rawTimestampSec > 0
            ? rawTimestampSec < 1e11
              ? rawTimestampSec * 1000
              : rawTimestampSec
            : 0;

        return {
          id: raw.id,
          name: raw.name,
          avatar,
          unreadCount: raw.unreadCount,
          isMarkedUnread: raw.isMarkedUnread || raw.unreadCount === -1,
          isGroup: raw.isGroup,
          isMuted: raw.isMuted,
          hasMention: Boolean(raw.hasMention),
          isPinned: Boolean(raw.isPinned),
          timestamp: rawTimestampMs,
          lastMessage: {
            text,
            senderName: raw.senderName || undefined,
            mediaType,
            ...(hasAudio ? { hasAudio: true } : {}),
            fromMe: raw.lastMsgFromMe,
            ack: mapAck(raw.lastMsgAck),
            duration,
            timestamp: formatTime(raw.timestamp),
            timestampMs: rawTimestampMs,
          },
        };
      });
    } catch (err) {
      console.error('[WhatsAppService] Error in getRecentChats:', err);
      return [];
    }
  }

  public async getMessages(chatId: string, limit = 100): Promise<FormattedChatMessage[]> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return [];
    }

    try {
      const chatAvatar =
        this.avatarCache.get(chatId) || createInitialsAvatarDataUrl(chatId);

      const rawMsgs = await this.client.pupPage.evaluate(
        async (targetChatId: string, maxLimit: number) => {
          const w = window as unknown as {
            require: (mod: string) => Record<string, any>;
          };
          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
            if (typeof val.toString === 'function') {
              const s = val.toString();
              if (s && s !== '[object Object]') return s;
            }
            return '';
          };

          const getProp = (obj: any, key: string): any => {
            if (!obj) return undefined;
            if (typeof obj.get === 'function') {
              try {
                const v = obj.get(key);
                if (v !== undefined) return v;
              } catch (_) {}
            }
            return obj[key] ?? obj.attributes?.[key] ?? obj.__x?.[key] ?? obj._data?.[key];
          };

          const checkIsViewOnce = (m: any): boolean => {
            if (!m) return false;

            const rawTypeEarly = String(getProp(m, 'type') || '');
            if (
              rawTypeEarly === 'poll_creation' ||
              rawTypeEarly === 'pollCreation' ||
              rawTypeEarly === 'poll_update' ||
              rawTypeEarly === 'event_creation' ||
              rawTypeEarly === 'scheduled_event_creation' ||
              rawTypeEarly === 'vcard' ||
              rawTypeEarly === 'multi_vcard' ||
              rawTypeEarly === 'location' ||
              rawTypeEarly === 'live_location' ||
              Boolean(getProp(m, 'pollName')) ||
              (Array.isArray(getProp(m, 'pollOptions')) && getProp(m, 'pollOptions').length > 0)
            ) {
              return false;
            }

            const mediaData = getProp(m, 'mediaData') || m.mediaData || m.__x_mediaData;
            const dataObj = m._data || {};

            if (
              getProp(m, 'isViewOnce') ||
              getProp(m, 'viewOnce') ||
              getProp(m, 'isViewOnceOpened') ||
              getProp(m, 'viewOnceOpened') ||
              getProp(m, 'isViewOnceV2') ||
              getProp(m, 'viewOnceV2') ||
              getProp(m, 'isViewOnceV1') ||
              getProp(m, 'viewOnceMessage') ||
              getProp(m, 'viewOnceMessageV2') ||
              getProp(m, 'viewOnceMessageV2Extension') ||
              getProp(m, 'type') === 'view_once' ||
              getProp(m, 'subtype') === 'view_once' ||
              m.isViewOnce === true ||
              m.viewOnce === true ||
              m.isViewOnceOpened === true ||
              m.viewOnceOpened === true ||
              m.__x_isViewOnce === true ||
              m.__x_isViewOnceOpened === true ||
              m.__x_viewOnce === true ||
              m.__x_viewOnceOpened === true ||
              (typeof m.isViewOnce === 'function' && m.isViewOnce()) ||
              (typeof m.isViewOnceOpened === 'function' && m.isViewOnceOpened()) ||
              (mediaData && (
                getProp(mediaData, 'isViewOnce') ||
                getProp(mediaData, 'viewOnce') ||
                getProp(mediaData, 'isViewOnceOpened') ||
                getProp(mediaData, 'viewOnceOpened') ||
                getProp(mediaData, 'isViewOnceV2') ||
                mediaData.isViewOnce === true ||
                mediaData.viewOnce === true ||
                mediaData.isViewOnceOpened === true ||
                mediaData.viewOnceOpened === true
              )) ||
              (dataObj && (
                dataObj.isViewOnce === true ||
                dataObj.viewOnce === true ||
                dataObj.isViewOnceOpened === true ||
                dataObj.viewOnceOpened === true ||
                dataObj.type === 'view_once' ||
                dataObj.subtype === 'view_once' ||
                dataObj.viewOnceMessage ||
                dataObj.viewOnceMessageV2
              ))
            ) {
              return true;
            }

            if (typeof m.serialize === 'function') {
              try {
                const s = m.serialize();
                if (
                  s?.isViewOnce ||
                  s?.viewOnce ||
                  s?.isViewOnceOpened ||
                  s?.viewOnceOpened ||
                  s?.type === 'view_once' ||
                  s?.subtype === 'view_once' ||
                  s?.viewOnceMessage ||
                  s?.viewOnceMessageV2 ||
                  s?.mediaData?.isViewOnce ||
                  s?.mediaData?.isViewOnceOpened
                ) {
                  return true;
                }
              } catch (_) {}
            }

            const fromMe = Boolean(m.id?.fromMe || m.fromMe);
            const rawType = String(getProp(m, 'type') || '');
            const directPath = getProp(m, 'directPath') || (mediaData && getProp(mediaData, 'directPath'));
            const renderableUrl = getProp(mediaData, 'renderableUrl');
            const body = String(getProp(m, 'body') || '').trim();
            const caption = String(getProp(m, 'caption') || '').trim();

            // 2. Se o body for uma mediaKey pura em base64 (como 'MLFJqi4g1bZ/UbmrH/S/PBh146yzj/jPL+RvuwYUwsUiqLiH/2Q==')
            // Nenhum texto humano real é uma chave base64 pura de 40 a 70 caracteres terminada em '='
            const isMediaKey = /^[A-Za-z0-9+/=]{40,70}$/.test(body) && body.endsWith('=') && !/\s/.test(body);
            if (isMediaKey) {
              return true;
            }

            // 3. Se for mídia sem directPath e sem renderableUrl:
            // Se for enviada por nós (fromMe) sem legenda e sem corpo, é uma visualização única enviada pelo celular
            if ((rawType === 'image' || rawType === 'video' || rawType === 'view_once') && !directPath && !renderableUrl) {
              if (!fromMe || (!caption && !body)) {
                return true;
              }
            }

            // 4. Se for mensagem sem texto, sem legenda, sem directPath e sem renderableUrl
            if (
              !body &&
              !caption &&
              !directPath &&
              !renderableUrl &&
              rawType !== 'chat' &&
              rawType !== 'ptt' &&
              rawType !== 'audio' &&
              rawType !== 'sticker' &&
              rawType !== 'document' &&
              rawType !== 'revoked' &&
              rawType !== 'reaction'
            ) {
              return true;
            }

            return false;
          };

          const isRawMediaBase64OrKey = (str: any): boolean => {
            if (!str || typeof str !== 'string') return false;
            const trimmed = str.trim();
            if (/\s/.test(trimmed)) return false;

            if (
              trimmed.startsWith('data:image/') ||
              trimmed.startsWith('data:video/') ||
              trimmed.startsWith('/9j/') ||
              trimmed.startsWith('iVBORw0KGgo') ||
              trimmed.startsWith('R0lGODlh') ||
              trimmed.startsWith('UklGR')
            ) {
              return true;
            }

            if (trimmed.length < 32) return false;
            if (/^[A-Za-zÀ-ÿ]+$/.test(trimmed)) return false;

            const uniqueChars = new Set(trimmed);
            if (uniqueChars.size <= 5) return false;

            if (/^[A-Za-z0-9+/=]{40,70}$/.test(trimmed) && trimmed.endsWith('=') && /[0-9]/.test(trimmed)) {
              return true;
            }

            if (trimmed.length >= 100 && /^[A-Za-z0-9+/=]+$/.test(trimmed)) {
              const hasSymbols = /[+/=]/.test(trimmed);
              const hasDigits = /[0-9]/.test(trimmed);
              const hasUpper = /[A-Z]/.test(trimmed);
              const hasLower = /[a-z]/.test(trimmed);
              if (hasDigits && (hasSymbols || (hasUpper && hasLower))) {
                return true;
              }
            }

            return false;
          };

          const collections = w.require('WAWebCollections');
          const ChatCol = collections.Chat;
          const ContactCol = collections.Contact;
          const ProfilePicThumb = collections.ProfilePicThumb;
          const widFactory = w.require('WAWebWidFactory');
          const ContactGetters = w.require('WAWebContactGetters');
          const lidUtils = w.require('WAWebLidMigrationUtils');

          const loadIdbContactMap = async (): Promise<Map<string, any>> => {
            return new Promise((resolve) => {
              const timer = setTimeout(() => resolve(new Map()), 300);
              try {
                const req = indexedDB.open('model-storage');
                req.onerror = () => {
                  clearTimeout(timer);
                  resolve(new Map());
                };
                req.onsuccess = (e: any) => {
                  try {
                    const db = e.target.result;
                    let storeName = '';
                    if (db.objectStoreNames.contains('contact')) {
                      storeName = 'contact';
                    } else if (db.objectStoreNames.contains('contacts')) {
                      storeName = 'contacts';
                    }
                    if (!storeName) {
                      clearTimeout(timer);
                      resolve(new Map());
                      return;
                    }
                    const tx = db.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    const getAllReq = store.getAll();
                    getAllReq.onsuccess = (ev: any) => {
                      clearTimeout(timer);
                      const list = ev.target.result || [];
                      const map = new Map<string, any>();
                      for (const item of list) {
                        if (item && item.id) {
                          const strId =
                            typeof item.id === 'string'
                              ? item.id
                              : item.id._serialized || '';
                          if (strId) map.set(strId, item);
                          if (item.phoneNumber) {
                            const pn =
                              typeof item.phoneNumber === 'string'
                                ? item.phoneNumber
                                : item.phoneNumber._serialized || '';
                            if (pn) {
                              map.set(pn, item);
                              const clean = pn.split('@')[0];
                              if (clean) map.set(clean, item);
                            }
                          }
                        }
                      }
                      resolve(map);
                    };
                    getAllReq.onerror = () => {
                      clearTimeout(timer);
                      resolve(new Map());
                    };
                  } catch (_) {
                    clearTimeout(timer);
                    resolve(new Map());
                  }
                };
              } catch (_) {
                clearTimeout(timer);
                resolve(new Map());
              }
            });
          };

          const idbMap = await loadIdbContactMap();

          const contactIndex = new Map<string, any>();
          try {
            if (ContactCol?.getModelsArray) {
              const arr = ContactCol.getModelsArray();
              for (const cm of arr) {
                if (!cm) continue;
                const sid = serializeId(cm.id);
                if (sid) {
                  contactIndex.set(sid, cm);
                  const user = sid.split('@')[0];
                  if (user) contactIndex.set(user, cm);
                }
                if (cm.lid) {
                  const lidSid = serializeId(cm.lid);
                  if (lidSid) {
                    contactIndex.set(lidSid, cm);
                    const lidUser = lidSid.split('@')[0];
                    if (lidUser) contactIndex.set(lidUser, cm);
                  }
                }
                if (cm.phoneNumber) {
                  const pnSid = serializeId(cm.phoneNumber);
                  if (pnSid) {
                    contactIndex.set(pnSid, cm);
                    const pnUser = pnSid.split('@')[0];
                    if (pnUser) contactIndex.set(pnUser, cm);
                  }
                }
              }
            }
          } catch (_) {}

          const formatPhone = (num: string) => {
            if (!num) return '';
            const digits = num.replace(/\D/g, '');
            if (digits.length === 13 && digits.startsWith('55')) {
              return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
            }
            if (digits.length === 12 && digits.startsWith('55')) {
              return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
            }
            return digits ? `+${digits}` : num;
          };

          const resolveSender = (rawAuthor: any, notifyName?: string) => {
            const authorId = serializeId(rawAuthor);
            if (!authorId && !rawAuthor) {
              const cleanNotify = (notifyName || '').replace(/^~/, '').trim();
              return {
                senderName: cleanNotify ? `~${cleanNotify}` : '',
                isSavedContact: false,
                savedName: '',
                pushname: cleanNotify,
                contact: null,
                cleanPhone: '',
                phoneNumber: '',
              };
            }

            let contact: any = null;
            if (rawAuthor && typeof rawAuthor === 'object') {
              try { contact = ContactCol?.get(rawAuthor); } catch (_) {}
            }
            if (!contact && authorId) {
              try { contact = ContactCol?.get(authorId); } catch (_) {}
              if (!contact) contact = contactIndex.get(authorId);
            }

            let pnWidStr = '';
            if (lidUtils?.toPn) {
              try {
                let targetWid = rawAuthor;
                if ((!targetWid || typeof targetWid !== 'object') && authorId && widFactory?.createWid) {
                  targetWid = widFactory.createWid(authorId);
                }
                if (targetWid) {
                  const pnWid = lidUtils.toPn(targetWid);
                  if (pnWid) {
                    pnWidStr = serializeId(pnWid);
                    if (!contact) {
                      contact = ContactCol?.get(pnWid) || contactIndex.get(pnWidStr);
                    }
                  }
                }
              } catch (_) {}
            }

            const idbItem =
              (authorId && idbMap.get(authorId)) ||
              (pnWidStr && idbMap.get(pnWidStr)) ||
              null;

            const idbPhone = idbItem?.phoneNumber
              ? serializeId(idbItem.phoneNumber) || String(idbItem.phoneNumber)
              : '';

            if (!contact && idbPhone) {
              contact =
                ContactCol?.get(idbPhone) ||
                contactIndex.get(idbPhone) ||
                contactIndex.get(idbPhone.split('@')[0]);
            }

            if (!contact && authorId) {
              const rawUser = authorId.split('@')[0];
              if (rawUser) {
                contact = contactIndex.get(rawUser);
              }
            }

            const resolvedPhone =
              idbPhone ||
              pnWidStr ||
              (authorId.includes('@c.us') ? authorId : '');
            const cleanPhone = resolvedPhone
              ? resolvedPhone.split('@')[0]
              : authorId.split('@')[0];

            let savedName = '';
            if (contact) {
              if (ContactGetters?.getName) {
                try { savedName = ContactGetters.getName(contact) || ''; } catch (_) {}
              }
              if (!savedName) {
                const candidate =
                  (typeof contact.get === 'function'
                    ? contact.get('name') || contact.get('shortName') || contact.get('displayName')
                    : '') ||
                  contact.name ||
                  contact.shortName ||
                  contact.displayName ||
                  contact.attributes?.name ||
                  contact.attributes?.shortName ||
                  contact.attributes?.displayName ||
                  '';
                if (candidate && !String(candidate).trim().startsWith('+')) {
                  savedName = candidate;
                }
              }
              if (!savedName && (contact.isBusiness || contact.isEnterprise)) {
                savedName =
                  contact.verifiedName ||
                  contact.attributes?.verifiedName ||
                  (ContactGetters?.getVerifiedName ? ContactGetters.getVerifiedName(contact) : '') ||
                  '';
              }
            }

            if (!savedName && idbItem) {
              savedName = idbItem.name || idbItem.displayName || idbItem.formattedTitle || '';
            }

            const cleanSaved = savedName ? savedName.replace(/^~/, '').trim() : '';

            const digitsOnlySaved = cleanSaved.replace(/\D/g, '');
            const digitsOnlyPhone = cleanPhone.replace(/\D/g, '');
            const isPhoneEquivalent =
              cleanSaved.startsWith('+') ||
              (digitsOnlySaved.length >= 8 && digitsOnlySaved === digitsOnlyPhone) ||
              cleanSaved === authorId ||
              cleanSaved === cleanPhone;

            const isRealSavedName = Boolean(
              cleanSaved &&
              !isPhoneEquivalent &&
              (
                contact?.isAddressBookContact ||
                contact?.isMyContact ||
                contact?.name ||
                idbItem?.name ||
                (contact && cleanSaved !== contact.pushname && cleanSaved !== contact.notifyName)
              )
            );

            let pushname = '';
            if (contact) {
              if (ContactGetters?.getPushname) {
                try { pushname = ContactGetters.getPushname(contact) || ''; } catch (_) {}
              }
              if (!pushname) {
                pushname =
                  (typeof contact.get === 'function'
                    ? contact.get('pushname') || contact.get('notifyName')
                    : '') ||
                  contact.pushname ||
                  contact.notifyName ||
                  contact.attributes?.pushname ||
                  contact.attributes?.notifyName ||
                  '';
              }
            }
            if (!pushname && idbItem) {
              pushname = idbItem.pushname || idbItem.notifyName || '';
            }
            if (!pushname && notifyName) {
              pushname = notifyName;
            }
            const cleanPushname = pushname ? pushname.replace(/^~/, '').trim() : '';

            if (isRealSavedName) {
              return {
                senderName: cleanSaved,
                isSavedContact: true,
                savedName: cleanSaved,
                pushname: cleanPushname,
                contact,
                phoneNumber: resolvedPhone,
                cleanPhone,
              };
            }

            if (cleanPushname) {
              return {
                senderName: `~${cleanPushname}`,
                isSavedContact: false,
                savedName: '',
                pushname: cleanPushname,
                contact,
                phoneNumber: resolvedPhone,
                cleanPhone,
              };
            }

            const formattedPhone = formatPhone(cleanPhone);
            return {
              senderName: formattedPhone || cleanPhone || 'Membro',
              isSavedContact: false,
              savedName: '',
              pushname: '',
              contact,
              phoneNumber: resolvedPhone,
              cleanPhone,
            };
          };

          const myIds = new Set<string>();
          try {
            const mePrefs = (typeof w.require === 'function' ? w.require('WAWebUserPrefsMeUser') : null) || {};
            const connMod = (typeof w.require === 'function' ? w.require('WAWebConnModel') : null) || {};
            const addMe = (val: any) => {
              if (!val) return;
              const sid = serializeId(val);
              if (sid) {
                myIds.add(sid);
                const u = sid.split('@')[0];
                if (u) myIds.add(u);
              }
            };
            addMe(mePrefs.getMaybeMePnUser?.());
            addMe(mePrefs.getMaybeMeLidUser?.());
            addMe(mePrefs.getMeUser?.());
            addMe(connMod.Conn?.wid);
          } catch (_) {}

          const formatMentionsInText = (
            rawText: string,
            rawMsg?: any
          ): { text: string; mentions: string[] } => {
            if (!rawText || typeof rawText !== 'string' || !rawText.includes('@')) {
              return { text: rawText || '', mentions: [] };
            }

            let formatted = rawText;
            const collectedMentions: string[] = [];

            const mentionedJids: any[] = Array.isArray(rawMsg?.mentionedJidList)
              ? rawMsg.mentionedJidList
              : [];

            for (const item of mentionedJids) {
              if (!item) continue;
              const sid = serializeId(item);
              const user = sid ? sid.split('@')[0] : (typeof item === 'string' ? item : item.user);
              if (!user) continue;

              let displayName = '';
              if (myIds.has(user) || myIds.has(sid)) {
                displayName = 'Você';
              } else {
                const senderInfo = resolveSender(item);
                const name =
                  senderInfo.savedName ||
                  senderInfo.pushname ||
                  senderInfo.senderName;
                displayName = name ? name.replace(/^~/, '').trim() : '';
              }

              if (displayName) {
                if (!collectedMentions.includes(displayName)) {
                  collectedMentions.push(displayName);
                }
                const escapedUser = user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const regWithServer = new RegExp(`@${escapedUser}@(lid|c\\.us)(?=[^a-zA-Z0-9_]|$)`, 'g');
                const regUserOnly = new RegExp(`@${escapedUser}(?=[^a-zA-Z0-9_]|$)`, 'g');
                formatted = formatted.replace(regWithServer, `@${displayName}`);
                formatted = formatted.replace(regUserOnly, `@${displayName}`);
              }
            }

            const groupMentions: any[] = Array.isArray(rawMsg?.groupMentions) ? rawMsg.groupMentions : [];
            for (const gm of groupMentions) {
              if (!gm) continue;
              const gJid = serializeId(gm.groupJid);
              const gUser = gJid ? gJid.split('@')[0] : '';
              const subject = gm.groupSubject || '';
              if (gUser && subject) {
                if (!collectedMentions.includes(subject)) {
                  collectedMentions.push(subject);
                }
                const escaped = gUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const reg = new RegExp(`@${escaped}(?=[^a-zA-Z0-9_]|$)`, 'g');
                formatted = formatted.replace(reg, `@${subject}`);
              }
            }

            formatted = formatted.replace(/@(\d{7,20})(?=[^a-zA-Z0-9_]|$)/g, (match, digits) => {
              if (myIds.has(digits)) {
                if (!collectedMentions.includes('Você')) {
                  collectedMentions.push('Você');
                }
                return '@Você';
              }

              const contact = contactIndex.get(digits) || idbMap.get(digits);
              if (contact) {
                const senderInfo = resolveSender(contact);
                const name = senderInfo.savedName || senderInfo.pushname || senderInfo.senderName;
                if (name) {
                  const cleanName = name.replace(/^~/, '').trim();
                  if (cleanName && cleanName !== digits && !cleanName.startsWith('+')) {
                    if (!collectedMentions.includes(cleanName)) {
                      collectedMentions.push(cleanName);
                    }
                    return `@${cleanName}`;
                  }
                }
              }

              try {
                if (widFactory?.createWid) {
                  const widLid = widFactory.createWid(`${digits}@lid`);
                  const senderLid = resolveSender(widLid);
                  const nameLid = senderLid.savedName || senderLid.pushname || senderLid.senderName;
                  if (nameLid) {
                    const clean = nameLid.replace(/^~/, '').trim();
                    if (clean && clean !== digits && !clean.startsWith('+')) {
                      if (!collectedMentions.includes(clean)) {
                        collectedMentions.push(clean);
                      }
                      return `@${clean}`;
                    }
                  }

                  const widPn = widFactory.createWid(`${digits}@c.us`);
                  const senderPn = resolveSender(widPn);
                  const namePn = senderPn.savedName || senderPn.pushname || senderPn.senderName;
                  if (namePn) {
                    const clean = namePn.replace(/^~/, '').trim();
                    if (clean && clean !== digits && !clean.startsWith('+')) {
                      if (!collectedMentions.includes(clean)) {
                        collectedMentions.push(clean);
                      }
                      return `@${clean}`;
                    }
                  }
                }
              } catch {}

              const formattedDigits = formatPhone(digits);
              if (formattedDigits && formattedDigits !== digits) {
                return `@${formattedDigits}`;
              }

              return match;
            });

            return { text: formatted, mentions: collectedMentions };
          };
          const chat =
            ChatCol.get(targetChatId) ||
            ChatCol.getModelsArray().find((c: any) => serializeId(c.id) === targetChatId);
          if (!chat) return [];

          const isValidMsg = (m: any) =>
            !m.isNotification &&
            m.type !== 'e2e_notification' &&
            m.type !== 'gp2' &&
            m.type !== 'notification_template' &&
            m.type !== 'call_log' &&
            m.type !== 'poll_update' &&
            m.type !== 'reaction';

          // Garante que todas as mensagens não lidas (+ margem de contexto acima da barra) sejam carregadas,
          // além de respeitar qualquer limite maior solicitado ao rolar para o topo
          const effectiveLimit = Math.min(
            500,
            Math.max(maxLimit || 100, (chat.unreadCount || 0) + 20)
          );
          const maxLoadPasses = Math.min(15, Math.ceil(effectiveLimit / 18) + 2);

          try {
            const loadMsgs = w.require('WAWebChatLoadMessages');
            for (let i = 0; i < maxLoadPasses; i++) {
              const currentValid = (chat.msgs?.getModelsArray?.() || []).filter(isValidMsg);
              if (currentValid.length >= effectiveLimit) break;
              const loaded = await Promise.race([
                loadMsgs.loadEarlierMsgs({ chat }),
                new Promise((r) => setTimeout(() => r(null), 1500)),
              ]);
              if (!loaded || !loaded.length) break;
            }
          } catch {
            // Continue with already cached messages in chat.msgs
          }

          const isGroup = Boolean(
            chat.groupMetadata || chat.id?.server === 'g.us' || targetChatId.endsWith('@g.us')
          );

          const allRawModels: any[] = chat.msgs?.getModelsArray?.() || [];
          const msgs: any[] = allRawModels
            .filter(isValidMsg)
            .slice(-effectiveLimit);

          const authorAvatarMap: Record<string, string> = {};
          if (isGroup) {
            const uniqueAuthors = new Map<string, any>();
            for (const m of msgs) {
              if (!m.id?.fromMe && m.author) {
                const aid = serializeId(m.author);
                if (aid && !uniqueAuthors.has(aid)) {
                  uniqueAuthors.set(aid, m.author);
                }
              }
            }
            await Promise.all(
              Array.from(uniqueAuthors.entries()).map(async ([aid, rawAuthor]) => {
                try {
                  const c = ContactCol?.get(aid);
                  const pic =
                    ProfilePicThumb?.get(aid) ||
                    ProfilePicThumb?.get(rawAuthor) ||
                    c?.profilePicThumb;
                  let url = pic?.eurl || pic?.img || pic?.imgFull || '';
                  if (!url && ProfilePicThumb?.find) {
                    const found: any = await Promise.race([
                      ProfilePicThumb.find(rawAuthor),
                      new Promise((r) => setTimeout(() => r(null), 180)),
                    ]);
                    url = found?.eurl || found?.img || found?.imgFull || '';
                  }
                  if (url) {
                    authorAvatarMap[aid] = url;
                  }
                } catch {
                  // Ignore individual member avatar error
                }
              })
            );
          } else if (targetChatId) {
            try {
              const c = ContactCol?.get?.(targetChatId);
              const pic =
                ProfilePicThumb?.get?.(targetChatId) ||
                c?.profilePicThumb;
              let url = pic?.eurl || pic?.img || pic?.imgFull || '';
              if (!url && ProfilePicThumb?.find) {
                const found: any = await Promise.race([
                  ProfilePicThumb.find(targetChatId),
                  new Promise((r) => setTimeout(() => r(null), 180)),
                ]);
                url = found?.eurl || found?.img || found?.imgFull || '';
              }
              if (url) {
                authorAvatarMap[targetChatId] = url;
              }
            } catch (_) {}
          }

          const ReactionsCol = w.require?.('WAWebCollections')?.Reactions;

          const extractReactions = (rm: any): any[] => {
            if (!rm) return [];
            let rawList: any[] = [];
            if (typeof rm.reactions?.serialize === 'function') {
              try { rawList = rm.reactions.serialize(); } catch (_) {}
            }
            if ((!rawList || rawList.length === 0) && typeof rm.reactions?.getModelsArray === 'function') {
              try { rawList = rm.reactions.getModelsArray(); } catch (_) {}
            }
            if ((!rawList || rawList.length === 0) && Array.isArray(rm.reactions)) {
              rawList = rm.reactions;
            }
            if ((!rawList || rawList.length === 0) && Array.isArray(rm.reactions?.models)) {
              rawList = rm.reactions.models;
            }
            if ((!rawList || rawList.length === 0) && typeof rm.serialize === 'function') {
              try { rawList = rm.serialize(); } catch (_) {}
            }
            if ((!rawList || rawList.length === 0) && typeof rm.getModelsArray === 'function') {
              try { rawList = rm.getModelsArray(); } catch (_) {}
            }
            if ((!rawList || rawList.length === 0) && Array.isArray(rm)) {
              rawList = rm;
            }
            if (!Array.isArray(rawList) || rawList.length === 0) return [];

            const parsed: any[] = [];
            for (const r of rawList) {
              const emoji = String(r.aggregateEmoji || r.reactionText || r.emoji || r.id || r.text || '').trim();
              if (!emoji) continue;

              let sendersRaw: any[] = [];
              if (typeof r.senders?.serialize === 'function') {
                try { sendersRaw = r.senders.serialize(); } catch (_) {}
              }
              if ((!sendersRaw || sendersRaw.length === 0) && typeof r.senders?.getModelsArray === 'function') {
                try { sendersRaw = r.senders.getModelsArray(); } catch (_) {}
              }
              if ((!sendersRaw || sendersRaw.length === 0) && Array.isArray(r.senders)) {
                sendersRaw = r.senders;
              }
              if ((!sendersRaw || sendersRaw.length === 0) && Array.isArray(r.senders?.models)) {
                sendersRaw = r.senders.models;
              }

              const senders = (sendersRaw || []).map((s: any) => {
                const sId =
                  serializeId(s.senderUserJid) ||
                  serializeId(s.author) ||
                  serializeId(s.from) ||
                  serializeId(s.id) ||
                  '';
                const sFromMe = Boolean(s.fromMe ?? s.msgKey?.fromMe ?? s.id?.fromMe ?? false);
                const contactObj = sId ? ContactCol?.get?.(sId) : null;
                const sName = sFromMe
                  ? 'Você'
                  : contactObj?.formattedTitle || contactObj?.name || contactObj?.pushname || (sId ? sId : undefined);
                const sAvatar = sFromMe ? undefined : authorAvatarMap[sId];
                return {
                  id: sId,
                  name: sName,
                  avatar: sAvatar,
                  fromMe: sFromMe,
                  timestamp: Number(s.timestamp || s.reactionTimestamp || s.t || 0),
                };
              });

              const fromMe = Boolean(r.hasReactionByMe || senders.some((s: any) => s.fromMe));
              const count = Math.max(senders.length, Number(r.count || 1));
              parsed.push({
                emoji,
                count,
                fromMe,
                senders: senders.length > 0 ? senders : undefined,
              });
            }
            return parsed;
          };

          const reactionsByMsgId = new Map<string, any[]>();

          // 1. Carrega todos os modelos de reações atualmente na memória do WhatsApp Web
          if (ReactionsCol) {
            try {
              const allReactionModels =
                (typeof ReactionsCol.getModelsArray === 'function' ? ReactionsCol.getModelsArray() : null) ||
                (Array.isArray(ReactionsCol.models) ? ReactionsCol.models : []);
              for (const rm of allReactionModels) {
                const pId = serializeId(rm.id) || serializeId(rm.msgId) || serializeId(rm.parentMsgKey);
                if (pId) {
                  const extracted = extractReactions(rm);
                  if (extracted.length > 0) {
                    reactionsByMsgId.set(pId, extracted);
                  }
                }
              }
            } catch (_) {}
          }

          // 2. Para cada mensagem em msgs, tenta obter do cache síncrono e busca mensagens com hasReaction
          if (ReactionsCol) {
            for (const m of msgs) {
              const mId = serializeId(m.id);
              if (mId && !reactionsByMsgId.has(mId)) {
                try {
                  const cached = ReactionsCol.get?.(mId);
                  if (cached) {
                    const extracted = extractReactions(cached);
                    if (extracted.length > 0) {
                      reactionsByMsgId.set(mId, extracted);
                    }
                  }
                } catch (_) {}
              }
            }

            const pendingMsgs = msgs.filter((m: any) => {
              const mId = serializeId(m.id);
              return mId && (Boolean(m.hasReaction) || Boolean(m.reactions)) && !reactionsByMsgId.has(mId);
            });

            if (pendingMsgs.length > 0 && typeof ReactionsCol.find === 'function') {
              await Promise.all(
                pendingMsgs.map(async (m: any) => {
                  const mId = serializeId(m.id);
                  try {
                    const found = await Promise.race([
                      ReactionsCol.find(mId),
                      new Promise((resolve) => setTimeout(() => resolve(null), 800)),
                    ]);
                    if (found) {
                      const extracted = extractReactions(found);
                      if (extracted.length > 0) {
                        reactionsByMsgId.set(mId, extracted);
                      }
                    }
                  } catch (_) {}
                })
              );
            }
          }

          const isPollMsg = (m: any): boolean => {
            if (!m) return false;
            const rt = String(getProp(m, 'type') || '');
            if (rt === 'poll_creation' || rt === 'pollCreation') return true;
            if (getProp(m, 'pollName')) return true;
            const opts = getProp(m, 'pollOptions') || m.pollOptions || m._data?.pollOptions;
            if (Array.isArray(opts) && opts.length > 0) return true;
            if (opts && typeof opts.getModelsArray === 'function' && opts.getModelsArray().length > 0) {
              return true;
            }
            return false;
          };

          const pollDataByMsgId = new Map<string, any>();
          const pollMsgs = msgs.filter((m: any) => isPollMsg(m));

          if (pollMsgs.length > 0) {
            let pollVotesTable: any = null;
            try {
              const schemaMod = w.require?.('WAWebPollsVotesSchema');
              if (schemaMod && typeof schemaMod.getTable === 'function') {
                pollVotesTable = schemaMod.getTable();
              }
            } catch (_) {}

            const PollVotesCol =
              collections?.PollVotes ||
              collections?.PollVote ||
              w.require?.('WAWebPollVoteCollection')?.PollVoteCollection ||
              null;

            await Promise.all(
              pollMsgs.map(async (m: any) => {
                const mId = serializeId(m.id);
                if (!mId) return;

                const rawPollName = String(
                  getProp(m, 'pollName') ||
                    m.pollName ||
                    m._data?.pollName ||
                    getProp(m, 'body') ||
                    ''
                ).trim();
                const { text: formattedQuestion } = formatMentionsInText(rawPollName, m);

                const rawOptsSource =
                  getProp(m, 'pollOptions') || m.pollOptions || m._data?.pollOptions;
                const rawOptsList: any[] = Array.isArray(rawOptsSource)
                  ? rawOptsSource
                  : typeof rawOptsSource?.serialize === 'function'
                  ? rawOptsSource.serialize()
                  : typeof rawOptsSource?.getModelsArray === 'function'
                  ? rawOptsSource.getModelsArray()
                  : Array.isArray(rawOptsSource?.models)
                  ? rawOptsSource.models
                  : [];

                const rawSelectable = Number(
                  getProp(m, 'pollSelectableOptionsCount') ??
                    getProp(m, 'selectableOptionsCount') ??
                    m.pollSelectableOptionsCount ??
                    m._data?.pollSelectableOptionsCount ??
                    0
                );
                const allowMultipleAnswers = rawSelectable !== 1;

                const rawVoteRows: any[] = [];

                if (pollVotesTable && typeof pollVotesTable.equals === 'function') {
                  try {
                    const idbVotes: any = await Promise.race([
                      pollVotesTable.equals(['parentMsgKey'], mId),
                      new Promise((r) => setTimeout(() => r([]), 600)),
                    ]);
                    if (Array.isArray(idbVotes)) {
                      rawVoteRows.push(...idbVotes);
                    }
                  } catch (_) {}
                }

                if (PollVotesCol) {
                  try {
                    const colArr =
                      typeof PollVotesCol.getModelsArray === 'function'
                        ? PollVotesCol.getModelsArray()
                        : Array.isArray(PollVotesCol.models)
                        ? PollVotesCol.models
                        : [];
                    for (const vm of colArr) {
                      const pKey = serializeId(getProp(vm, 'parentMsgKey') || vm.parentMsgKey);
                      if (pKey === mId || pKey.endsWith(`_${mId}`) || mId.endsWith(`_${pKey}`)) {
                        rawVoteRows.push(vm);
                      }
                    }
                  } catch (_) {}
                }

                const msgVotesSource = getProp(m, 'pollVotes') || m.pollVotes || m.votes;
                if (msgVotesSource) {
                  const mvArr = Array.isArray(msgVotesSource)
                    ? msgVotesSource
                    : typeof msgVotesSource.getModelsArray === 'function'
                    ? msgVotesSource.getModelsArray()
                    : Array.isArray(msgVotesSource.models)
                    ? msgVotesSource.models
                    : [];
                  rawVoteRows.push(...mvArr);
                }

                const voterMap = new Map<
                  string,
                  {
                    id: string;
                    name: string;
                    avatar?: string;
                    fromMe: boolean;
                    timestamp: number;
                    selectedLocalIds: number[];
                  }
                >();

                for (const v of rawVoteRows) {
                  if (!v) continue;
                  const rawSender =
                    getProp(v, 'sender') ||
                    v.sender ||
                    getProp(v, 'senderUserJid') ||
                    v.senderUserJid ||
                    getProp(v, 'author') ||
                    v.author;
                  const senderId = serializeId(rawSender);
                  const senderUser = senderId ? senderId.split('@')[0] : '';
                  const vFromMe = Boolean(
                    getProp(v, 'fromMe') ||
                      v.fromMe ||
                      v.msgKey?.fromMe ||
                      (senderId && (myIds.has(senderId) || (senderUser && myIds.has(senderUser))))
                  );
                  const voterKey = vFromMe ? 'me' : senderUser || senderId || 'unknown';
                  const ts = Number(
                    getProp(v, 'senderTimestampMs') ||
                      v.senderTimestampMs ||
                      getProp(v, 't') ||
                      v.t ||
                      0
                  );

                  const existing = voterMap.get(voterKey);
                  if (existing && existing.timestamp > ts) {
                    continue;
                  }

                  let selectedLocalIds: number[] = [];
                  const rawSel =
                    getProp(v, 'selectedOptionLocalIds') ?? v.selectedOptionLocalIds;
                  if (Array.isArray(rawSel)) {
                    selectedLocalIds = rawSel
                      .map((x: any) => Number(x))
                      .filter((n: number) => !Number.isNaN(n));
                  } else if (
                    rawSel &&
                    typeof rawSel === 'object' &&
                    typeof rawSel.length === 'number'
                  ) {
                    selectedLocalIds = Array.from(rawSel as ArrayLike<number>)
                      .map((x: any) => Number(x))
                      .filter((n: number) => !Number.isNaN(n));
                  } else if (rawSel instanceof Set) {
                    selectedLocalIds = Array.from(rawSel)
                      .map((x: any) => Number(x))
                      .filter((n: number) => !Number.isNaN(n));
                  }

                  let vName = 'Você';
                  let vAvatar: string | undefined;
                  if (!vFromMe) {
                    const sInfo = resolveSender(rawSender || senderId);
                    vName =
                      (sInfo.savedName || sInfo.pushname || sInfo.senderName || 'Contato')
                        .replace(/^~/, '')
                        .trim() || 'Contato';
                    vAvatar =
                      (senderId ? authorAvatarMap[senderId] : undefined) ||
                      (() => {
                        try {
                          const pic = ProfilePicThumb?.get?.(rawSender || senderId);
                          return pic?.eurl || pic?.img || pic?.imgFull || undefined;
                        } catch {
                          return undefined;
                        }
                      })();
                  }

                  voterMap.set(voterKey, {
                    id: senderId || voterKey,
                    name: vName,
                    avatar: vAvatar,
                    fromMe: vFromMe,
                    timestamp: ts,
                    selectedLocalIds,
                  });
                }

                const allVoters = Array.from(voterMap.values());
                const parsedOptions = rawOptsList.map((opt: any, idx: number) => {
                  const localId = Number(getProp(opt, 'localId') ?? opt?.localId ?? idx);
                  const rawOptName = String(getProp(opt, 'name') ?? opt?.name ?? '');
                  const { text: cleanOptName } = formatMentionsInText(rawOptName, m);
                  const optVoters = allVoters
                    .filter((vt) => vt.selectedLocalIds.includes(localId))
                    .map((vt) => ({
                      id: vt.id,
                      name: vt.name,
                      avatar: vt.avatar,
                      fromMe: vt.fromMe,
                      timestamp: vt.timestamp,
                    }));

                  return {
                    localId,
                    name: cleanOptName || rawOptName || `Opção ${idx + 1}`,
                    count: optVoters.length,
                    selectedByMe: optVoters.some((vt) => vt.fromMe),
                    voters: optVoters,
                  };
                });

                const totalVotes = parsedOptions.reduce((sum, o) => sum + o.count, 0);

                pollDataByMsgId.set(mId, {
                  question: formattedQuestion || rawPollName || 'Enquete',
                  options: parsedOptions,
                  allowMultipleAnswers,
                  selectableOptionsCount: rawSelectable,
                  totalVotes,
                });
              })
            );
          }

          return msgs.map((m: any) => {
            const id = serializeId(m.id) || `${m.t}-${Math.random()}`;
            const fromMe = Boolean(m.id?.fromMe);
            let rawType = String(getProp(m, 'type') || 'chat');
            if (isPollMsg(m)) {
              rawType = 'poll_creation';
            }
            const isViewOnce = checkIsViewOnce(m);

            if (isViewOnce && (rawType === 'view_once' || rawType === 'chat')) {
              const mime = String(getProp(m, 'mimetype') || getProp(m?.mediaData, 'mimetype') || '');
              rawType = mime.startsWith('video/') ? 'video' : 'image';
            }

            let senderName = '';
            let authorId = '';
            let senderAvatar = '';
            if (!fromMe && isGroup) {
              authorId = serializeId(m.author);
              const info = resolveSender(m.author, m.notifyName);
              senderName = info.senderName;
              senderAvatar = authorId ? authorAvatarMap[authorId] || '' : '';
            } else if (!fromMe && !isGroup) {
              const info = resolveSender(targetChatId, m.notifyName);
              const chatContact = ContactCol?.get(targetChatId) || chat.contact;
              senderName =
                info.savedName ||
                chatContact?.name ||
                info.pushname ||
                m.notifyName ||
                chatContact?.pushname ||
                chat.name ||
                chat.formattedTitle ||
                '';
            }

            let quoted: { id: string; author: string; text: string; fromMe?: boolean } | null = null;
            if (m.quotedMsg) {
              let qAuthor = 'Contato';
              let isQuotedFromMe = Boolean(m.quotedMsg.id?.fromMe || m.quotedMsg.fromMe);
              if (!isQuotedFromMe && m.quotedParticipant) {
                const qPartSid = serializeId(m.quotedParticipant);
                const qPartUser = qPartSid ? qPartSid.split('@')[0] : (typeof m.quotedParticipant === 'string' ? m.quotedParticipant : m.quotedParticipant?.user || '');
                if (qPartUser && (myIds.has(qPartUser) || myIds.has(qPartSid))) {
                  isQuotedFromMe = true;
                }
              }

              if (isQuotedFromMe) {
                qAuthor = 'Você';
              } else {
                const qInfo = resolveSender(m.quotedParticipant, m.quotedMsg.notifyName);
                qAuthor = qInfo.senderName || chat.formattedTitle || 'Contato';
              }
              const qType = String(m.quotedMsg.type || 'chat');
              const qText =
                qType === 'chat'
                  ? String(m.quotedMsg.body || '')
                  : qType === 'poll_creation' || Boolean(m.quotedMsg.pollName)
                  ? `📊 ${String(m.quotedMsg.pollName || m.quotedMsg.body || 'Enquete')}`
                  : qType === 'ptt' || qType === 'audio'
                  ? '🎤 Mensagem de voz'
                  : qType === 'sticker'
                  ? '💟 Figurinha'
                  : qType === 'document'
                  ? `📄 ${String(m.quotedMsg.filename || m.quotedMsg.caption || 'Documento')}`
                  : String(m.quotedMsg.caption || '📷 Foto');
              const qFormatted = formatMentionsInText(qText, m.quotedMsg);

              const qId =
                (m.quotedMsg.id
                  ? serializeId(m.quotedMsg.id) || m.quotedMsg.id._serialized || m.quotedMsg.id.id
                  : null) ||
                m.quotedStanzaID ||
                (typeof m.quotedMsg === 'string' ? m.quotedMsg : '') ||
                '';

              quoted = {
                id: String(qId),
                author: qAuthor,
                text: qFormatted.text,
                fromMe: isQuotedFromMe,
              };
            }

            // Extrai preview imediato de m.mediaData.preview ou m.preview (exceto para visualização única)
            let thumbBase64 = '';
            if (
              !isViewOnce &&
              (rawType === 'image' ||
                rawType === 'video' ||
                rawType === 'ptv' ||
                rawType === 'gif' ||
                rawType === 'sticker' ||
                rawType === 'document')
            ) {
              const mData = getProp(m, 'mediaData') || m.mediaData || m.__x_mediaData;
              const previewObj = getProp(mData, 'preview');
              let candidate = '';
              if (previewObj) {
                if (typeof previewObj === 'string') {
                  candidate = previewObj;
                } else if (typeof previewObj._b64 === 'string') {
                  candidate = previewObj._b64;
                }
              }

              if (!candidate) {
                const p = getProp(m, 'preview');
                if (typeof p === 'string') candidate = p;
              }

              // Só aceita de m.body se for realmente uma string base64 de imagem (começando com /9j/ ou data:image/), NUNCA texto de legenda com espaços!
              if (!candidate) {
                const b = String(getProp(m, 'body') || '').trim();
                if (
                  b.length >= 50 &&
                  !/\s/.test(b) &&
                  (b.startsWith('/9j/') ||
                    b.startsWith('data:image/') ||
                    b.startsWith('iVBORw0KGgo') ||
                    b.startsWith('UklGR'))
                ) {
                  candidate = b;
                }
              }

              if (candidate) {
                if (candidate.startsWith('data:image/') || candidate.startsWith('data:video/')) {
                  thumbBase64 = candidate;
                } else if (!/\s/.test(candidate) && /^[A-Za-z0-9+/=]+$/.test(candidate)) {
                  const mime = rawType === 'sticker' ? 'image/webp' : 'image/jpeg';
                  thumbBase64 = `data:${mime};base64,${candidate}`;
                }
              }
            }

            let parsedReactions = reactionsByMsgId.get(id);
            if (!parsedReactions || parsedReactions.length === 0) {
              for (const [k, v] of reactionsByMsgId.entries()) {
                if (k.endsWith(`_${id}`) || id.endsWith(`_${k}`)) {
                  parsedReactions = v;
                  break;
                }
              }
            }
            if ((!parsedReactions || parsedReactions.length === 0) && (m.reactions || m.hasReaction)) {
              parsedReactions = extractReactions(m);
            }
            const reactions = parsedReactions && parsedReactions.length > 0 ? parsedReactions : undefined;
            const reaction = reactions?.[0]?.emoji || undefined;

            const pollData = pollDataByMsgId.get(id);

            const isChat = rawType === 'chat';
            let rawBodyText = '';
            if (isViewOnce) {
              const c = String(getProp(m, 'caption') || '');
              rawBodyText = isRawMediaBase64OrKey(c) ? '' : c;
            } else if (rawType === 'poll_creation') {
              rawBodyText = String(
                pollData?.question || getProp(m, 'pollName') || getProp(m, 'body') || ''
              );
            } else if (isChat) {
              const b = String(getProp(m, 'body') || '');
              rawBodyText = isRawMediaBase64OrKey(b) ? '' : b;
            } else if (rawType === 'revoked') {
              rawBodyText = '🚫 Mensagem apagada';
            } else {
              // Para imagens, vídeos, figurinhas, etc., o texto deve vir EXCLUSIVAMENTE do caption (legenda)
              const c = String(getProp(m, 'caption') || '');
              rawBodyText = isRawMediaBase64OrKey(c) ? '' : c;
            }

            const mDataObj = getProp(m, 'mediaData') || m.mediaData || m.__x_mediaData;
            const filename = String(
              getProp(m, 'filename') ||
                getProp(mDataObj, 'filename') ||
                getProp(m, 'title') ||
                ''
            ).trim();
            const mimetype = String(
              getProp(m, 'mimetype') ||
                getProp(mDataObj, 'mimetype') ||
                ''
            ).trim();
            const filesize = Number(
              getProp(m, 'size') ||
                getProp(m, 'filesize') ||
                getProp(mDataObj, 'size') ||
                getProp(mDataObj, 'filesize') ||
                0
            );
            const pageCount = Number(
              getProp(m, 'pageCount') ||
                getProp(mDataObj, 'pageCount') ||
                0
            );

            const { text, mentions } = formatMentionsInText(rawBodyText, m);
            let finalText = isRawMediaBase64OrKey(text) ? '' : text;
            if (rawType === 'document' && finalText && filename && finalText.trim() === filename) {
              finalText = '';
            }

            const rawStickerAudio =
              rawType === 'sticker'
                ? getProp(m, 'stickerAudio') || m.stickerAudio || m.__x_stickerAudio || null
                : null;
            const stickerAudio =
              rawStickerAudio && typeof rawStickerAudio === 'object'
                ? {
                    directPath: rawStickerAudio.directPath || null,
                    deprecatedMms3Url: rawStickerAudio.deprecatedMms3Url || null,
                    mediaKey: rawStickerAudio.mediaKey || null,
                    mediaKeyTimestamp:
                      typeof rawStickerAudio.mediaKeyTimestamp === 'number'
                        ? rawStickerAudio.mediaKeyTimestamp
                        : undefined,
                    filehash: rawStickerAudio.filehash || undefined,
                    encFilehash: rawStickerAudio.encFilehash || undefined,
                    size:
                      typeof rawStickerAudio.size === 'number' ? rawStickerAudio.size : undefined,
                    mimetype: rawStickerAudio.mimetype || 'audio/ogg; codecs=opus',
                    durationSeconds:
                      typeof rawStickerAudio.duration === 'number' && rawStickerAudio.duration > 0
                        ? rawStickerAudio.duration
                        : undefined,
                  }
                : undefined;

            return {
              id,
              rawType,
              isViewOnce,
              text: finalText,
              mentions,
              t: Number(m.t || 0),
              fromMe,
              isGroup,
              authorId,
              senderAvatar,
              ack: Number(m.ack || 3),
              duration: Number(m.duration || 0),
              senderName,
              quoted,
              thumbBase64,
              reaction,
              reactions,
              filename,
              mimetype,
              filesize,
              pageCount,
              pollData,
              stickerAudio,
            };
          });
        },
        chatId,
        limit
      );

      // Pré-decripta em alta definição (HD) as mídias recentes de imagem/figurinha que ainda não estão em cache (ignora visualização única)
      const uncachedMediaIds = rawMsgs
        .filter(
          (m: any) =>
            !m.isViewOnce &&
            (m.rawType === 'image' || m.rawType === 'sticker') &&
            m.id &&
            !this.mediaCache.has(m.id)
        )
        .slice(-6)
        .map((m) => m.id);

      if (uncachedMediaIds.length > 0) {
        await Promise.all(
          uncachedMediaIds.map((id) => this.downloadMedia(id).catch(() => null))
        );
      }

      let lastDateLabel = '';

      return rawMsgs.map((m) => {
        let type: 'text' | 'audio' | 'image' | 'video' | 'sticker' | 'document' | 'poll' = 'text';
        if (m.rawType === 'poll_creation' || Boolean((m as any).pollData)) {
          type = 'poll';
        } else if (m.rawType === 'ptt' || m.rawType === 'audio') {
          type = 'audio';
        } else if (m.rawType === 'document') {
          type = 'document';
        } else if (m.rawType === 'image') {
          type = 'image';
        } else if (
          m.rawType === 'video' ||
          m.rawType === 'ptv' ||
          m.rawType === 'gif'
        ) {
          type = 'video';
        } else if (m.rawType === 'sticker') {
          type = 'sticker';
        }

        const currentLabel = formatDateLabel(m.t);
        const dateLabel = currentLabel !== lastDateLabel ? currentLabel : undefined;
        lastDateLabel = currentLabel;

        const cachedMedia = this.mediaCache.get(m.id);

        let resolvedSenderAvatar: string | undefined;
        if (!m.fromMe && m.isGroup) {
          if (m.senderAvatar && m.authorId) {
            this.avatarCache.set(m.authorId, m.senderAvatar);
          }
          const cleanName = (m.senderName || 'Membro').replace(/^~/, '').trim();
          resolvedSenderAvatar =
            m.senderAvatar ||
            (m.authorId ? this.avatarCache.get(m.authorId) : undefined) ||
            createInitialsAvatarDataUrl(cleanName || 'M');
        }

        let audioData: FormattedChatMessage['audioData'];
        if (type === 'audio') {
          const durSec = Math.max(1, m.duration || 15);
          audioData = {
            duration: formatDuration(durSec),
            durationSeconds: durSec,
            audioUrl: cachedMedia || undefined,
            senderAvatar: m.fromMe
              ? this.myAvatarUrl
              : resolvedSenderAvatar || chatAvatar,
            waveform: generateDeterministicWaveform(m.id),
            filename: (m as any).filename || undefined,
          };
        }

        let documentData: FormattedChatMessage['documentData'];
        if (type === 'document') {
          const mime = (m as any).mimetype || 'application/octet-stream';
          const fallbackName = mime.toLowerCase().includes('pdf') ? 'Documento.pdf' : 'Documento';
          documentData = {
            filename: (m as any).filename || fallbackName,
            mimetype: mime,
            filesize: (m as any).filesize > 0 ? (m as any).filesize : undefined,
            pageCount: (m as any).pageCount > 0 ? (m as any).pageCount : undefined,
          };
        }

        let stickerAudio: FormattedChatMessage['stickerAudio'];
        if (type === 'sticker' && (m as any).stickerAudio) {
          const sa = (m as any).stickerAudio;
          const durSec =
            typeof sa.durationSeconds === 'number' && sa.durationSeconds > 0
              ? Math.round(sa.durationSeconds)
              : undefined;
          stickerAudio = {
            ...sa,
            durationSeconds: durSec,
            duration: durSec ? formatDuration(durSec) : undefined,
            audioUrl: this.stickerAudioCache.get(m.id) || undefined,
          };
        } else if (type === 'sticker' && this.stickerAudioCache.has(m.id)) {
          stickerAudio = {
            audioUrl: this.stickerAudioCache.get(m.id),
            mimetype: 'audio/ogg; codecs=opus',
          };
        }

        return {
          id: m.id,
          chatId,
          text: m.text,
          mentions: m.mentions,
          timestamp: formatTime(m.t),
          dateLabel,
          fromMe: m.fromMe,
          type,
          isViewOnce: Boolean((m as any).isViewOnce),
          senderName: m.senderName || undefined,
          senderColor: m.senderName ? pickSenderColor(m.senderName) : undefined,
          senderAvatar: resolvedSenderAvatar,
          imageUrl:
            type === 'video' || type === 'document'
              ? m.thumbBase64 || undefined
              : cachedMedia || m.thumbBase64 || undefined,
          videoUrl: type === 'video' ? cachedMedia || undefined : undefined,
          mediaDuration:
            type === 'video' && m.duration > 0
              ? formatDuration(m.duration)
              : undefined,
          isHdLoaded: Boolean(cachedMedia),
          ack: mapAck(m.ack),
          quotedMessage: m.quoted
            ? {
                id: m.quoted.id,
                author: m.quoted.author,
                authorColor: pickSenderColor(m.quoted.author),
                text: m.quoted.text,
              }
            : undefined,
          audioData,
          stickerAudio,
          documentData,
          pollData: (m as any).pollData || undefined,
          reaction: (m as any).reaction || undefined,
          reactions: (m as any).reactions || undefined,
        };
      });
    } catch (err) {
      console.error('[WhatsAppService] Error in getMessages for', chatId, err);
      return [];
    }
  }

  public async downloadMedia(msgId: string): Promise<string | null> {
    if (this.mediaCache.has(msgId)) {
      return this.mediaCache.get(msgId)!;
    }
    if (!this.client?.pupPage || this.status !== 'ready') {
      return null;
    }

    try {
      const result = await this.client.pupPage.evaluate(async (targetMsgId: string) => {
        const w = window as unknown as {
          require: (mod: string) => Record<string, any>;
          WWebJS?: {
            arrayBufferToBase64Async?: (buf: ArrayBuffer) => Promise<string>;
          };
        };

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        const getProp = (obj: any, key: string): any => {
          if (!obj) return undefined;
          if (typeof obj.get === 'function') {
            try {
              const v = obj.get(key);
              if (v !== undefined) return v;
            } catch (_) {}
          }
          return obj[key] ?? obj.attributes?.[key] ?? obj.__x?.[key] ?? obj._data?.[key];
        };

        const isRawMediaBase64OrKey = (str: any): boolean => {
          if (!str || typeof str !== 'string') return false;
          const trimmed = str.trim();
          if (/\s/.test(trimmed)) return false;

          if (
            trimmed.startsWith('data:image/') ||
            trimmed.startsWith('data:video/') ||
            trimmed.startsWith('/9j/') ||
            trimmed.startsWith('iVBORw0KGgo') ||
            trimmed.startsWith('R0lGODlh') ||
            trimmed.startsWith('UklGR')
          ) {
            return true;
          }

          if (trimmed.length < 32) return false;
          if (/^[A-Za-zÀ-ÿ]+$/.test(trimmed)) return false;

          const uniqueChars = new Set(trimmed);
          if (uniqueChars.size <= 5) return false;

          if (/^[A-Za-z0-9+/=]{40,70}$/.test(trimmed) && trimmed.endsWith('=') && /[0-9]/.test(trimmed)) {
            return true;
          }

          if (trimmed.length >= 100 && /^[A-Za-z0-9+/=]+$/.test(trimmed)) {
            const hasSymbols = /[+/=]/.test(trimmed);
            const hasDigits = /[0-9]/.test(trimmed);
            const hasUpper = /[A-Z]/.test(trimmed);
            const hasLower = /[a-z]/.test(trimmed);
            if (hasDigits && (hasSymbols || (hasUpper && hasLower))) {
              return true;
            }
          }

          return false;
        };

        const checkIsViewOnce = (m: any): boolean => {
          if (!m) return false;

          const rawTypeEarly = String(getProp(m, 'type') || '');
          if (
            rawTypeEarly === 'poll_creation' ||
            rawTypeEarly === 'pollCreation' ||
            rawTypeEarly === 'poll_update' ||
            rawTypeEarly === 'event_creation' ||
            rawTypeEarly === 'scheduled_event_creation' ||
            rawTypeEarly === 'vcard' ||
            rawTypeEarly === 'multi_vcard' ||
            rawTypeEarly === 'location' ||
            rawTypeEarly === 'live_location' ||
            Boolean(getProp(m, 'pollName')) ||
            (Array.isArray(getProp(m, 'pollOptions')) && getProp(m, 'pollOptions').length > 0)
          ) {
            return false;
          }

          const mediaData = getProp(m, 'mediaData') || m.mediaData || m.__x_mediaData;
          const dataObj = m._data || {};

          if (
            getProp(m, 'isViewOnce') ||
            getProp(m, 'viewOnce') ||
            getProp(m, 'isViewOnceOpened') ||
            getProp(m, 'viewOnceOpened') ||
            getProp(m, 'isViewOnceV2') ||
            getProp(m, 'viewOnceV2') ||
            getProp(m, 'isViewOnceV1') ||
            getProp(m, 'viewOnceMessage') ||
            getProp(m, 'viewOnceMessageV2') ||
            getProp(m, 'viewOnceMessageV2Extension') ||
            getProp(m, 'type') === 'view_once' ||
            getProp(m, 'subtype') === 'view_once' ||
            m.isViewOnce === true ||
            m.viewOnce === true ||
            m.isViewOnceOpened === true ||
            m.viewOnceOpened === true ||
            m.__x_isViewOnce === true ||
            m.__x_isViewOnceOpened === true ||
            m.__x_viewOnce === true ||
            m.__x_viewOnceOpened === true ||
            (typeof m.isViewOnce === 'function' && m.isViewOnce()) ||
            (typeof m.isViewOnceOpened === 'function' && m.isViewOnceOpened()) ||
            (mediaData && (
              getProp(mediaData, 'isViewOnce') ||
              getProp(mediaData, 'viewOnce') ||
              getProp(mediaData, 'isViewOnceOpened') ||
              getProp(mediaData, 'viewOnceOpened') ||
              getProp(mediaData, 'isViewOnceV2') ||
              mediaData.isViewOnce === true ||
              mediaData.viewOnce === true ||
              mediaData.isViewOnceOpened === true ||
              mediaData.viewOnceOpened === true
            )) ||
            (dataObj && (
              dataObj.isViewOnce === true ||
              dataObj.viewOnce === true ||
              dataObj.isViewOnceOpened === true ||
              dataObj.viewOnceOpened === true ||
              dataObj.type === 'view_once' ||
              dataObj.subtype === 'view_once' ||
              dataObj.viewOnceMessage ||
              dataObj.viewOnceMessageV2
            ))
          ) {
            return true;
          }

          if (typeof m.serialize === 'function') {
            try {
              const s = m.serialize();
              if (
                s?.isViewOnce ||
                s?.viewOnce ||
                s?.isViewOnceOpened ||
                s?.viewOnceOpened ||
                s?.type === 'view_once' ||
                s?.subtype === 'view_once' ||
                s?.viewOnceMessage ||
                s?.viewOnceMessageV2 ||
                s?.mediaData?.isViewOnce ||
                s?.mediaData?.isViewOnceOpened
              ) {
                return true;
              }
            } catch (_) {}
          }

          const fromMe = Boolean(m.id?.fromMe || m.fromMe);
          const rawType = String(getProp(m, 'type') || '');
          const directPath = getProp(m, 'directPath') || (mediaData && getProp(mediaData, 'directPath'));
          const renderableUrl = getProp(mediaData, 'renderableUrl');
          const body = String(getProp(m, 'body') || '').trim();
          const caption = String(getProp(m, 'caption') || '').trim();

          // 2. Se o body for uma mediaKey pura em base64 (como 'MLFJqi4g1bZ/UbmrH/S/PBh146yzj/jPL+RvuwYUwsUiqLiH/2Q==')
          // Nenhum texto humano real é uma chave base64 pura de 40 a 70 caracteres terminada em '='
          const isMediaKey = /^[A-Za-z0-9+/=]{40,70}$/.test(body) && body.endsWith('=') && !/\s/.test(body);
          if (isMediaKey) {
            return true;
          }

          // 3. Se for mídia sem directPath e sem renderableUrl:
          // Se for enviada por nós (fromMe) sem legenda e sem corpo, é uma visualização única enviada pelo celular
          if ((rawType === 'image' || rawType === 'video' || rawType === 'view_once') && !directPath && !renderableUrl) {
            if (!fromMe || (!caption && !body)) {
              return true;
            }
          }

          // 4. Se for mensagem sem texto, sem legenda, sem directPath e sem renderableUrl
          if (
            !body &&
            !caption &&
            !directPath &&
            !renderableUrl &&
            rawType !== 'chat' &&
            rawType !== 'ptt' &&
            rawType !== 'audio' &&
            rawType !== 'sticker' &&
            rawType !== 'document' &&
            rawType !== 'revoked' &&
            rawType !== 'reaction'
          ) {
            return true;
          }

          return false;
        };

        const MsgCol = w.require('WAWebCollections').Msg;
        const msg =
          MsgCol.get(targetMsgId) ||
          MsgCol.getModelsArray().find((m: any) => serializeId(m.id) === targetMsgId) ||
          (await MsgCol.getMessagesById?.([targetMsgId]))?.messages?.[0];

        if (!msg) return null;

        const isViewOnce = checkIsViewOnce(msg);
        if (isViewOnce) {
          // Mídias de visualização única são protegidas pelo WhatsApp e não devem ser baixadas na versão Web
          return null;
        }

        const rawType = getProp(msg, 'type');
        const declaredMime =
          getProp(msg, 'mimetype') ||
          getProp(msg.mediaData, 'mimetype') ||
          (rawType === 'sticker'
            ? 'image/webp'
            : rawType === 'ptt' || rawType === 'audio'
            ? 'audio/ogg; codecs=opus'
            : rawType === 'video' || rawType === 'ptv' || rawType === 'gif'
            ? 'video/mp4'
            : rawType === 'document'
            ? 'application/pdf'
            : 'image/jpeg');

        let directPath = getProp(msg, 'directPath') || getProp(msg.mediaData, 'directPath');
        let encFilehash = getProp(msg, 'encFilehash') || getProp(msg.mediaData, 'encFilehash');
        let filehash = getProp(msg, 'filehash') || getProp(msg.mediaData, 'filehash');
        let mediaKey = getProp(msg, 'mediaKey') || getProp(msg.mediaData, 'mediaKey');
        let mediaKeyTimestamp = getProp(msg, 'mediaKeyTimestamp') || getProp(msg.mediaData, 'mediaKeyTimestamp');
        const targetType =
          rawType === 'view_once'
            ? (declaredMime.startsWith('video') ? 'video' : 'image')
            : (rawType || (declaredMime.startsWith('video') ? 'video' : 'image'));

        const readRenderableOrBlob = async (): Promise<string | null> => {
          const rUrl = getProp(msg.mediaData, 'renderableUrl');
          if (typeof rUrl === 'string' && rUrl) {
            if (rUrl.startsWith('data:')) {
              return rUrl;
            }
            if (rUrl.startsWith('blob:')) {
              try {
                const res = await fetch(rUrl);
                const blob = await res.blob();
                const b64 = await new Promise<string>((resolve) => {
                  const reader = new FileReader();
                  reader.onloadend = () => resolve(reader.result as string);
                  reader.onerror = () => resolve('');
                  reader.readAsDataURL(blob);
                });
                if (b64 && b64.startsWith('data:')) {
                  return b64;
                }
              } catch (_) {}
            }
          }
          const mBlob = getProp(msg.mediaData, 'mediaBlob') || msg.mediaData?.mediaBlob;
          const actualBlob: Blob | null =
            mBlob instanceof Blob
              ? mBlob
              : mBlob?.blob instanceof Blob
              ? mBlob.blob
              : null;
          if (actualBlob) {
            try {
              const b64 = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = () => resolve('');
                reader.readAsDataURL(actualBlob);
              });
              if (b64 && b64.startsWith('data:')) {
                return b64;
              }
            } catch (_) {}
          }
          return null;
        };

        const immediateDataUrl = await readRenderableOrBlob();
        if (immediateDataUrl) {
          return immediateDataUrl;
        }

        const mockQpl = {
          addAnnotations() {
            return this;
          },
          addPoint() {
            return this;
          },
        };

        let decryptedMedia: ArrayBuffer | null = null;
        if (directPath && mediaKey) {
          try {
            decryptedMedia = await w
              .require('WAWebDownloadManager')
              .downloadManager.downloadAndMaybeDecrypt({
                directPath,
                encFilehash,
                filehash,
                mediaKey,
                mediaKeyTimestamp,
                type: targetType,
                mimetype: declaredMime,
                signal: new AbortController().signal,
                downloadQpl: mockQpl,
              });
          } catch (downloadErr) {
            console.warn('[WhatsApp Web] downloadAndMaybeDecrypt failed:', downloadErr);
          }
        }

        if ((!decryptedMedia || decryptedMedia.byteLength === 0) && typeof msg.downloadMedia === 'function') {
          try {
            await msg.downloadMedia({
              downloadEvenIfExpensive: true,
              rmrReason: 1,
            });
          } catch (_) {}

          const afterResolveUrl = await readRenderableOrBlob();
          if (afterResolveUrl) {
            return afterResolveUrl;
          }

          directPath = getProp(msg, 'directPath') || getProp(msg.mediaData, 'directPath');
          encFilehash = getProp(msg, 'encFilehash') || getProp(msg.mediaData, 'encFilehash');
          filehash = getProp(msg, 'filehash') || getProp(msg.mediaData, 'filehash');
          mediaKey = getProp(msg, 'mediaKey') || getProp(msg.mediaData, 'mediaKey');
          mediaKeyTimestamp = getProp(msg, 'mediaKeyTimestamp') || getProp(msg.mediaData, 'mediaKeyTimestamp');

          if (directPath && mediaKey) {
            try {
              decryptedMedia = await w
                .require('WAWebDownloadManager')
                .downloadManager.downloadAndMaybeDecrypt({
                  directPath,
                  encFilehash,
                  filehash,
                  mediaKey,
                  mediaKeyTimestamp,
                  type: targetType,
                  mimetype: declaredMime,
                  signal: new AbortController().signal,
                  downloadQpl: mockQpl,
                });
            } catch (_) {}
          }
        }

        if (decryptedMedia && decryptedMedia.byteLength > 0) {
          let base64 = '';
          if (w.WWebJS?.arrayBufferToBase64Async) {
            base64 = await w.WWebJS.arrayBufferToBase64Async(decryptedMedia);
          } else {
            const bytes = new Uint8Array(decryptedMedia);
            let binary = '';
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            base64 = btoa(binary);
          }
          if (base64) {
            const cleanMime = declaredMime.split(';')[0].trim();
            return `data:${cleanMime};base64,${base64}`;
          }
        }

        // Se o download direto falhar, tenta recuperar preview/thumbnail base64 caso esteja disponível (apenas para imagem/figurinha)
        if (rawType === 'image' || rawType === 'sticker') {
          const fallbackPreview =
            (typeof getProp(msg, 'body') === 'string' && (getProp(msg, 'body') as string).length > 20 ? (getProp(msg, 'body') as string) : '') ||
            (typeof getProp(msg?.mediaData, 'preview')?._b64 === 'string' ? getProp(msg?.mediaData, 'preview')._b64 : '') ||
            (typeof getProp(msg?.mediaData, 'preview') === 'string' ? getProp(msg?.mediaData, 'preview') : '');
          if (fallbackPreview) {
            if (fallbackPreview.startsWith('data:')) return fallbackPreview;
            return `data:${declaredMime.split(';')[0].trim()};base64,${fallbackPreview}`;
          }
        }

        return null;
      }, msgId);

      if (result) {
        this.mediaCache.set(msgId, result);
        return result;
      }
      return null;
    } catch (err) {
      console.error('[WhatsAppService] Error downloading media for', msgId, err);
      return null;
    }
  }

  public async sendMessage(payload: {
    chatId: string;
    text: string;
    quotedMessageId?: string;
    mentions?: string[];
  }): Promise<FormattedChatMessage | null> {
    if (!this.client || this.status !== 'ready') {
      return null;
    }
    try {
      await this.patchWWebJSGetChatModel();
      const options: { quotedMessageId?: string; mentions?: string[] } = {};
      if (payload.quotedMessageId) {
        options.quotedMessageId = payload.quotedMessageId;
      }
      if (payload.mentions && payload.mentions.length > 0) {
        options.mentions = payload.mentions
          .map((m) => {
            if (typeof m === 'string' && !m.includes('@')) {
              return `${m.replace(/\D/g, '')}@c.us`;
            }
            return m;
          })
          .filter(Boolean);
      }
      try {
        await this.client.sendMessage(payload.chatId, payload.text, options);
      } catch (sendErr) {
        console.error('[WhatsAppService] Falha ao enviar mensagem com opções:', sendErr);
        if (options.mentions) {
          delete options.mentions;
          await this.client.sendMessage(payload.chatId, payload.text, options);
        } else {
          throw sendErr;
        }
      }
      const recent = await this.getMessages(payload.chatId, 5);
      return recent[recent.length - 1] || null;
    } catch (err) {
      console.error('[WhatsAppService] Error sending message:', err);
      return null;
    }
  }

  public async getGroupParticipants(
    chatId: string,
    query: string = '',
    limit: number = 1000
  ): Promise<
    Array<{
      id: string;
      rawId?: string;
      user?: string;
      name: string;
      pushname?: string;
      avatar?: string;
      isAdmin?: boolean;
    }>
  > {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return [];
    }
    try {
      const raw = await this.client.pupPage.evaluate(
        async (targetChatId: string, queryStr: string, maxLimit: number) => {
          try {
            const w = window as any;
            if (typeof w.require !== 'function') return [];
            const collections = w.require('WAWebCollections');
            if (!collections) return [];
            const ChatCol = collections.Chat;
            const ContactCol = collections.Contact;
            const ProfilePicThumb = collections.ProfilePicThumb;

            const serializeId = (val: any): string => {
              if (!val) return '';
              if (typeof val === 'string') return val;
              if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
              return '';
            };

            const chat =
              ChatCol?.get?.(targetChatId) ||
              ChatCol?.getModelsArray?.()?.find?.((c: any) => serializeId(c.id) === targetChatId);

            if (!chat) return [];

            let groupMetadata =
              chat.groupMetadata || (chat.id?.server === 'g.us' ? chat.groupMetadata : null);

            if (!groupMetadata) {
              const GroupMetadataCol =
                collections.GroupMetadata || collections.WAWebGroupMetadataCollection;
              groupMetadata = GroupMetadataCol?.get?.(targetChatId);
            }

            const getParticipantsList = (meta: any) => {
              if (!meta) return [];
              if (typeof meta.participants?.getModelsArray === 'function') {
                return meta.participants.getModelsArray();
              }
              if (Array.isArray(meta.participants)) {
                return meta.participants;
              }
              if (typeof meta.getModelsArray === 'function') {
                return meta.getModelsArray();
              }
              return [];
            };

            let rawList: any[] = getParticipantsList(groupMetadata);

            if (rawList.length === 0) {
              try {
                const widFactory = w.require('WAWebWidFactory');
                const chatWid = widFactory?.createWid?.(targetChatId);
                const GroupMetadataCol =
                  collections.GroupMetadata || collections.WAWebGroupMetadataCollection;
                if (GroupMetadataCol?.update && chatWid) {
                  await GroupMetadataCol.update(chatWid);
                  groupMetadata =
                    chat.groupMetadata || GroupMetadataCol.get?.(targetChatId) || groupMetadata;
                  rawList = getParticipantsList(groupMetadata);
                }
              } catch (_) {}
            }

            if (rawList.length === 0) return [];

            const normalize = (str: any) =>
              typeof str === 'string'
                ? str
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .toLowerCase()
                    .trim()
                : '';

            const q = normalize(queryStr);
            const safeLimit = Math.max(1, Math.min(Number(maxLimit) || 10, 1000));

            type Candidate = {
              id: string;
              rawId: string;
              user: string;
              name: string;
              pushname: string;
              isAdmin: boolean;
              score: number;
              contact: any;
            };

            const candidates: Candidate[] = [];

            // Carrega os contatos salvos no IndexedDB do WhatsApp Web (contém pushname e telefone de todos os membros)
            const idbMap: Map<string, any> = await new Promise((resolve) => {
              const timer = setTimeout(() => resolve(new Map()), 1500);
              try {
                const req = window.indexedDB.open('model-storage');
                req.onerror = () => {
                  clearTimeout(timer);
                  resolve(new Map());
                };
                req.onsuccess = (e: any) => {
                  try {
                    const db = e.target.result;
                    let storeName = '';
                    if (db.objectStoreNames.contains('contact')) {
                      storeName = 'contact';
                    } else if (db.objectStoreNames.contains('contacts')) {
                      storeName = 'contacts';
                    }

                    if (!storeName) {
                      clearTimeout(timer);
                      resolve(new Map());
                      return;
                    }

                    const tx = db.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    const getAllReq = store.getAll();
                    getAllReq.onsuccess = (ev: any) => {
                      clearTimeout(timer);
                      const list = ev.target.result || [];
                      const map = new Map<string, any>();
                      for (const item of list) {
                        if (item && item.id) {
                          const strId =
                            typeof item.id === 'string'
                              ? item.id
                              : item.id._serialized || '';
                          if (strId) map.set(strId, item);
                          if (item.phoneNumber) {
                            map.set(item.phoneNumber, item);
                          }
                        }
                      }
                      resolve(map);
                    };
                    getAllReq.onerror = () => {
                      clearTimeout(timer);
                      resolve(new Map());
                    };
                  } catch (_) {
                    clearTimeout(timer);
                    resolve(new Map());
                  }
                };
              } catch (_) {
                clearTimeout(timer);
                resolve(new Map());
              }
            });

            const widFactory = w.require('WAWebWidFactory');
            const ContactGetters = w.require('WAWebContactGetters');
            const lidUtils = w.require('WAWebLidMigrationUtils');

            const contactIndex = new Map<string, any>();
            try {
              if (ContactCol?.getModelsArray) {
                const arr = ContactCol.getModelsArray();
                for (const cm of arr) {
                  if (!cm) continue;
                  const sid = serializeId(cm.id);
                  if (sid) {
                    contactIndex.set(sid, cm);
                    const user = sid.split('@')[0];
                    if (user) contactIndex.set(user, cm);
                  }
                  if (cm.lid) {
                    const lidSid = serializeId(cm.lid);
                    if (lidSid) {
                      contactIndex.set(lidSid, cm);
                      const lidUser = lidSid.split('@')[0];
                      if (lidUser) contactIndex.set(lidUser, cm);
                    }
                  }
                  if (cm.phoneNumber) {
                    const pnSid = serializeId(cm.phoneNumber);
                    if (pnSid) {
                      contactIndex.set(pnSid, cm);
                      const pnUser = pnSid.split('@')[0];
                      if (pnUser) contactIndex.set(pnUser, cm);
                    }
                  }
                }
              }
            } catch (_) {}

            const formatPhone = (num: string) => {
              if (!num) return '';
              const digits = num.replace(/\D/g, '');
              if (digits.length === 13 && digits.startsWith('55')) {
                return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
              }
              if (digits.length === 12 && digits.startsWith('55')) {
                return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
              }
              return digits ? `+${digits}` : num;
            };

            const resolveSender = (rawAuthor: any, notifyName?: string) => {
              const authorId = serializeId(rawAuthor);
              if (!authorId && !rawAuthor) {
                const cleanNotify = (notifyName || '').replace(/^~/, '').trim();
                return {
                  senderName: cleanNotify ? `~${cleanNotify}` : '',
                  isSavedContact: false,
                  savedName: '',
                  pushname: cleanNotify,
                  contact: null,
                  cleanPhone: '',
                  phoneNumber: '',
                };
              }

              let contact: any = null;
              if (rawAuthor && typeof rawAuthor === 'object') {
                try { contact = ContactCol?.get(rawAuthor); } catch (_) {}
              }
              if (!contact && authorId) {
                try { contact = ContactCol?.get(authorId); } catch (_) {}
                if (!contact) contact = contactIndex.get(authorId);
              }

              let pnWidStr = '';
              if (lidUtils?.toPn) {
                try {
                  let targetWid = rawAuthor;
                  if ((!targetWid || typeof targetWid !== 'object') && authorId && widFactory?.createWid) {
                    targetWid = widFactory.createWid(authorId);
                  }
                  if (targetWid) {
                    const pnWid = lidUtils.toPn(targetWid);
                    if (pnWid) {
                      pnWidStr = serializeId(pnWid);
                      if (!contact) {
                        contact = ContactCol?.get(pnWid) || contactIndex.get(pnWidStr);
                      }
                    }
                  }
                } catch (_) {}
              }

              const idbItem =
                (authorId && idbMap.get(authorId)) ||
                (pnWidStr && idbMap.get(pnWidStr)) ||
                null;

              const idbPhone = idbItem?.phoneNumber
                ? serializeId(idbItem.phoneNumber) || String(idbItem.phoneNumber)
                : '';

              if (!contact && idbPhone) {
                contact =
                  ContactCol?.get(idbPhone) ||
                  contactIndex.get(idbPhone) ||
                  contactIndex.get(idbPhone.split('@')[0]);
              }

              if (!contact && authorId) {
                const rawUser = authorId.split('@')[0];
                if (rawUser) {
                  contact = contactIndex.get(rawUser);
                }
              }

              const resolvedPhone =
                idbPhone ||
                pnWidStr ||
                (authorId.includes('@c.us') ? authorId : '');
              const cleanPhone = resolvedPhone
                ? resolvedPhone.split('@')[0]
                : authorId.split('@')[0];

              let savedName = '';
              if (contact) {
                if (ContactGetters?.getName) {
                  try { savedName = ContactGetters.getName(contact) || ''; } catch (_) {}
                }
                if (!savedName) {
                  const candidate =
                    (typeof contact.get === 'function'
                      ? contact.get('name') || contact.get('shortName') || contact.get('displayName')
                      : '') ||
                    contact.name ||
                    contact.shortName ||
                    contact.displayName ||
                    contact.attributes?.name ||
                    contact.attributes?.shortName ||
                    contact.attributes?.displayName ||
                    '';
                  if (candidate && !String(candidate).trim().startsWith('+')) {
                    savedName = candidate;
                  }
                }
                if (!savedName && (contact.isBusiness || contact.isEnterprise)) {
                  savedName =
                    contact.verifiedName ||
                    contact.attributes?.verifiedName ||
                    (ContactGetters?.getVerifiedName ? ContactGetters.getVerifiedName(contact) : '') ||
                    '';
                }
              }

              if (!savedName && idbItem) {
                savedName = idbItem.name || idbItem.displayName || idbItem.formattedTitle || '';
              }

              const cleanSaved = savedName ? savedName.replace(/^~/, '').trim() : '';

              const digitsOnlySaved = cleanSaved.replace(/\D/g, '');
              const digitsOnlyPhone = cleanPhone.replace(/\D/g, '');
              const isPhoneEquivalent =
                cleanSaved.startsWith('+') ||
                (digitsOnlySaved.length >= 8 && digitsOnlySaved === digitsOnlyPhone) ||
                cleanSaved === authorId ||
                cleanSaved === cleanPhone;

              const isRealSavedName = Boolean(
                cleanSaved &&
                !isPhoneEquivalent &&
                (
                  contact?.isAddressBookContact ||
                  contact?.isMyContact ||
                  contact?.name ||
                  idbItem?.name ||
                  (contact && cleanSaved !== contact.pushname && cleanSaved !== contact.notifyName)
                )
              );

              let pushname = '';
              if (contact) {
                if (ContactGetters?.getPushname) {
                  try { pushname = ContactGetters.getPushname(contact) || ''; } catch (_) {}
                }
                if (!pushname) {
                  pushname =
                    (typeof contact.get === 'function'
                      ? contact.get('pushname') || contact.get('notifyName')
                      : '') ||
                    contact.pushname ||
                    contact.notifyName ||
                    contact.attributes?.pushname ||
                    contact.attributes?.notifyName ||
                    '';
                }
              }
              if (!pushname && idbItem) {
                pushname = idbItem.pushname || idbItem.notifyName || '';
              }
              if (!pushname && notifyName) {
                pushname = notifyName;
              }
              const cleanPushname = pushname ? pushname.replace(/^~/, '').trim() : '';

              if (isRealSavedName) {
                return {
                  senderName: cleanSaved,
                  isSavedContact: true,
                  savedName: cleanSaved,
                  pushname: cleanPushname,
                  contact,
                  phoneNumber: resolvedPhone,
                  cleanPhone,
                };
              }

              if (cleanPushname) {
                return {
                  senderName: `~${cleanPushname}`,
                  isSavedContact: false,
                  savedName: '',
                  pushname: cleanPushname,
                  contact,
                  phoneNumber: resolvedPhone,
                  cleanPhone,
                };
              }

              const formattedPhone = formatPhone(cleanPhone);
              return {
                senderName: formattedPhone || cleanPhone || 'Membro',
                isSavedContact: false,
                savedName: '',
                pushname: '',
                contact,
                phoneNumber: resolvedPhone,
                cleanPhone,
              };
            };

            for (const p of rawList) {
              const rawId = serializeId(p.id || p);
              if (!rawId) continue;

              const info = resolveSender(p.id || p, p.pushname || p.notifyName);
              const canonicalId = info.phoneNumber || rawId;
              let validCanonical = canonicalId;
              if (validCanonical && !validCanonical.includes('@')) {
                validCanonical = `${validCanonical.replace(/\D/g, '')}@c.us`;
              }
              const userTag = (rawId || validCanonical).split('@')[0];
              const formattedPhone = formatPhone(info.cleanPhone);

              let displayName = '';
              let displayPushname = '';

              if (info.isSavedContact && info.savedName) {
                displayName = info.savedName;
                displayPushname = info.pushname && info.pushname !== info.savedName ? info.pushname : '';
              } else {
                displayName = info.pushname || formattedPhone || 'Membro';
                displayPushname = info.pushname ? formattedPhone : '';
              }

              const isAdmin = Boolean(
                p.isAdmin || p.isSuperAdmin || p.admin === 'admin' || p.admin === 'superadmin'
              );

              if (!q) {
                candidates.push({
                  id: validCanonical,
                  rawId,
                  user: userTag,
                  name: displayName,
                  pushname: displayPushname,
                  isAdmin,
                  score: isAdmin ? 10 : 0,
                  contact: null,
                });
                if (candidates.length >= safeLimit) {
                  break;
                }
                continue;
              }

              const normDisplay = normalize(displayName);
              const normPush = normalize(info.pushname || displayPushname);
              const normSaved = normalize(info.savedName);
              const cleanPhone = info.cleanPhone;
              const cleanId = canonicalId.toLowerCase();

              let score = 0;
              if (
                normDisplay.startsWith(q) ||
                normPush.startsWith(q) ||
                normSaved.startsWith(q)
              ) {
                score = 100;
              } else if (
                normDisplay.includes(' ' + q) ||
                normPush.includes(' ' + q) ||
                normSaved.includes(' ' + q)
              ) {
                score = 80;
              } else if (
                normDisplay.includes(q) ||
                normPush.includes(q) ||
                normSaved.includes(q)
              ) {
                score = 60;
              } else if (cleanPhone.startsWith(q)) {
                score = 30;
              } else if (cleanId.includes(q) || cleanPhone.includes(q)) {
                score = 20;
              }

              if (score > 0) {
                if (isAdmin) score += 5;
                candidates.push({
                  id: validCanonical,
                  rawId,
                  user: userTag,
                  name: displayName,
                  pushname: displayPushname,
                  isAdmin,
                  score,
                  contact: null,
                });
              }
            }

            if (q) {
              candidates.sort((a, b) => b.score - a.score);
            }

            const topSelected = candidates.slice(0, safeLimit);

            const results: any[] = [];
            for (const item of topSelected) {
              let avatar = '';
              try {
                let pic =
                  ProfilePicThumb?.get?.(item.id) ||
                  ProfilePicThumb?.get?.(item.rawId);
                if (!pic && widFactory?.createWid) {
                  if (item.id) pic = ProfilePicThumb?.get?.(widFactory.createWid(item.id));
                  if (!pic && item.rawId) pic = ProfilePicThumb?.get?.(widFactory.createWid(item.rawId));
                }
                avatar = pic?.eurl || (pic?.img && pic.img.length < 32768 ? pic.img : '') || '';
              } catch (_) {
                avatar = '';
              }

              results.push({
                id: item.id,
                name: item.name,
                pushname: item.pushname,
                avatar,
                isAdmin: item.isAdmin,
              });
            }

            return results;
          } catch (err) {
            console.error('[WhatsAppService] evaluate getGroupParticipants error:', err);
            return [];
          }
        },
        chatId,
        query || '',
        limit || 10
      );

      return (raw || []).map((p: any) => {
        try {
          const rawName = p.name || p.pushname || p.user || 'Membro';
          const cleanName = String(rawName).replace(/^~/, '').trim() || 'Membro';
          let avatar = p.avatar || this.avatarCache.get(p.id);
          if (!avatar) {
            try {
              avatar = createInitialsAvatarDataUrl(cleanName);
            } catch {
              avatar = createInitialsAvatarDataUrl('Membro');
            }
          }
          if (p.avatar) {
            this.avatarCache.set(p.id, p.avatar);
          }
          return {
            id: p.id,
            rawId: p.rawId || p.id,
            user: p.user || (p.rawId || p.id).split('@')[0],
            name: cleanName,
            pushname: p.pushname || undefined,
            avatar,
            isAdmin: Boolean(p.isAdmin),
          };
        } catch (itemErr) {
          console.warn('[WhatsAppService] Error mapping participant, using fallback:', itemErr);
          const safeId = p?.id || 'unknown';
          return {
            id: safeId,
            rawId: p?.rawId || safeId,
            user: p?.user || safeId.split('@')[0],
            name: 'Membro',
            pushname: undefined,
            avatar: createInitialsAvatarDataUrl('Membro'),
            isAdmin: Boolean(p?.isAdmin),
          };
        }
      });
    } catch (err) {
      console.error('[WhatsAppService] Error getting group participants:', err);
      return [];
    }
  }

  public async getGroupMetadata(
    chatId: string
  ): Promise<{
    description?: string;
    descOwner?: string;
    descTime?: number;
    createdAt?: number;
    owner?: string;
  } | null> {
    if (!chatId) return null;
    let description = '';
    let descOwner = '';
    let descTime: number | undefined;
    let createdAt: number | undefined;
    let owner = '';

    if (this.client?.pupPage && this.status === 'ready') {
      try {
        const res = await this.client.pupPage.evaluate(async (targetChatId: string) => {
          try {
            const w = window as any;
            if (typeof w.require !== 'function') return null;
            const collections = w.require('WAWebCollections');
            if (!collections) return null;
            const ChatCol = collections.Chat;

            const serializeId = (val: any): string => {
              if (!val) return '';
              if (typeof val === 'string') return val;
              if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
              return '';
            };

            const chat =
              ChatCol?.get?.(targetChatId) ||
              ChatCol?.getModelsArray?.()?.find?.((c: any) => serializeId(c.id) === targetChatId);

            const GroupMetadataCol =
              collections.GroupMetadata || collections.WAWebGroupMetadataCollection;
            let groupMetadata =
              chat?.groupMetadata || (chat?.id?.server === 'g.us' ? chat.groupMetadata : null);

            if (!groupMetadata && GroupMetadataCol) {
              groupMetadata = GroupMetadataCol.get?.(targetChatId);
            }

            if (!groupMetadata || groupMetadata.desc === undefined) {
              try {
                const widFactory = w.require('WAWebWidFactory');
                const chatWid = widFactory?.createWid?.(targetChatId);
                if (GroupMetadataCol?.update && chatWid) {
                  await GroupMetadataCol.update(chatWid);
                  groupMetadata =
                    chat?.groupMetadata || GroupMetadataCol.get?.(targetChatId) || groupMetadata;
                }
              } catch (_) {}
            }

            if (!groupMetadata) return null;

            let descText = '';
            if (typeof groupMetadata.desc === 'string') {
              descText = groupMetadata.desc;
            } else if (groupMetadata.desc && typeof groupMetadata.desc.desc === 'string') {
              descText = groupMetadata.desc.desc;
            } else if (typeof groupMetadata.description === 'string') {
              descText = groupMetadata.description;
            }

            const serializeOwner = (o: any) => {
              if (!o) return '';
              if (typeof o === 'string') return o;
              if (o._serialized) return o._serialized;
              if (o.user) return o.user;
              return '';
            };

            return {
              description: descText,
              descOwner: serializeOwner(groupMetadata.descOwner),
              descTime: groupMetadata.descTime,
              createdAt: groupMetadata.creation,
              owner: serializeOwner(groupMetadata.owner),
            };
          } catch (err) {
            return null;
          }
        }, chatId);

        if (res) {
          description = res.description || '';
          descOwner = res.descOwner || '';
          descTime = res.descTime;
          createdAt = res.createdAt;
          owner = res.owner || '';
        }
      } catch (err) {
        console.warn('[WhatsAppService] Error getting group metadata via evaluate:', err);
      }
    }

    if (!description && this.client) {
      try {
        const chat = await this.client.getChatById(chatId).catch(() => null);
        if (chat && typeof (chat as any).description === 'string') {
          description = (chat as any).description;
        }
      } catch (_) {}
    }

    return {
      description,
      descOwner,
      descTime,
      createdAt,
      owner,
    };
  }

  public async getSavedContacts(query: string = ''): Promise<
    Array<{
      id: string;
      name: string;
      pushname?: string;
      phoneNumber?: string;
      avatar?: string;
      isMyContact?: boolean;
    }>
  > {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return [];
    }

    try {
      const rawList = await this.client.pupPage.evaluate(async (queryStr: string) => {
        const w = window as any;
        if (typeof w.require !== 'function') return [];
        const collections = w.require('WAWebCollections');
        if (!collections) return [];
        const ContactCol = collections.Contact;
        const ProfilePicThumb = collections.ProfilePicThumb;
        const ContactGetters = w.require('WAWebContactGetters');
        const widFactory = w.require('WAWebWidFactory');
        const lidUtils = w.require('WAWebLidMigrationUtils');

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          return '';
        };

        const loadIdbContactData = async (): Promise<{ map: Map<string, any>; list: any[] }> => {
          return new Promise((resolve) => {
            const timer = setTimeout(() => resolve({ map: new Map(), list: [] }), 800);
            try {
              const req = window.indexedDB.open('model-storage');
              req.onerror = () => {
                clearTimeout(timer);
                resolve({ map: new Map(), list: [] });
              };
              req.onsuccess = (e: any) => {
                try {
                  const db = e.target.result;
                  let storeName = '';
                  if (db.objectStoreNames.contains('contact')) {
                    storeName = 'contact';
                  } else if (db.objectStoreNames.contains('contacts')) {
                    storeName = 'contacts';
                  }
                  if (!storeName) {
                    clearTimeout(timer);
                    resolve({ map: new Map(), list: [] });
                    return;
                  }
                  const tx = db.transaction(storeName, 'readonly');
                  const store = tx.objectStore(storeName);
                  const getAllReq = store.getAll();
                  getAllReq.onsuccess = (ev: any) => {
                    clearTimeout(timer);
                    const list = ev.target.result || [];
                    const map = new Map<string, any>();
                    for (const item of list) {
                      if (item && item.id) {
                        const strId = serializeId(item.id);
                        if (strId) map.set(strId, item);
                        if (item.phoneNumber) {
                          const pn = serializeId(item.phoneNumber);
                          if (pn) {
                            map.set(pn, item);
                            const clean = pn.split('@')[0];
                            if (clean) map.set(clean, item);
                          }
                        }
                      }
                    }
                    resolve({ map, list });
                  };
                  getAllReq.onerror = () => {
                    clearTimeout(timer);
                    resolve({ map: new Map(), list: [] });
                  };
                } catch (_) {
                  clearTimeout(timer);
                  resolve({ map: new Map(), list: [] });
                }
              };
            } catch (_) {
              clearTimeout(timer);
              resolve({ map: new Map(), list: [] });
            }
          });
        };

        const { map: idbMap, list: idbList } = await loadIdbContactData();
        const allModels = ContactCol?.getModelsArray ? ContactCol.getModelsArray() : [];

        const formatPhone = (num: string) => {
          if (!num) return '';
          const digits = num.replace(/\D/g, '');
          if (digits.length === 13 && digits.startsWith('55')) {
            return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
          }
          if (digits.length === 12 && digits.startsWith('55')) {
            return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
          }
          return digits ? `+${digits}` : num;
        };

        const normalize = (str: any) =>
          typeof str === 'string'
            ? str
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .trim()
            : '';

        const q = normalize(queryStr);
        const resultMap = new Map<string, any>();

        // Combina instâncias do ContactCol e itens do IndexedDB
        const candidateItems: any[] = [...allModels, ...idbList];

        for (const item of candidateItems) {
          if (!item) continue;
          const rawId = serializeId(item.id);
          if (!rawId) continue;

          const isGroup = Boolean(
            item.isGroup ||
            item.groupMetadata ||
            rawId.endsWith('@g.us') ||
            item.id?.server === 'g.us'
          );
          const isBroadcast = Boolean(
            item.isBroadcast ||
            rawId.endsWith('@broadcast') ||
            item.id?.server === 'broadcast'
          );
          const isNewsletter = Boolean(
            item.isNewsletter ||
            rawId.endsWith('@newsletter') ||
            item.id?.server === 'newsletter'
          );
          const isMe = Boolean(item.isMe);

          if (isGroup || isBroadcast || isNewsletter || isMe) continue;

          let targetChatId = rawId;
          let phoneDigits = '';

          // Se for conta @lid, resolve o número de telefone real
          if (rawId.endsWith('@lid')) {
            if (item.phoneNumber) {
              const pn = serializeId(item.phoneNumber);
              if (pn) {
                targetChatId = pn;
                phoneDigits = pn.split('@')[0].replace(/\D/g, '');
              }
            }
            if (!phoneDigits && lidUtils?.toPn && widFactory?.createWid) {
              try {
                const widLid = widFactory.createWid(rawId);
                const pnWid = lidUtils.toPn(widLid);
                const pnSid = serializeId(pnWid);
                if (pnSid) {
                  targetChatId = pnSid;
                  phoneDigits = pnSid.split('@')[0].replace(/\D/g, '');
                }
              } catch (_) {}
            }
            if (!phoneDigits) {
              const idbMatch = idbMap.get(rawId);
              if (idbMatch?.phoneNumber) {
                const pn = serializeId(idbMatch.phoneNumber);
                if (pn) {
                  targetChatId = pn;
                  phoneDigits = pn.split('@')[0].replace(/\D/g, '');
                }
              }
            }
          }

          if (!phoneDigits) {
            phoneDigits = targetChatId.split('@')[0].replace(/\D/g, '');
          }

          // Padroniza targetChatId para formato canônico @c.us quando há dígitos
          if (phoneDigits && phoneDigits.length >= 8) {
            targetChatId = `${phoneDigits}@c.us`;
          }

          // Chave de deduplicação normalizada (unifica números com ou sem 9º dígito no Brasil)
          let dedupKey = phoneDigits;
          if (phoneDigits.startsWith('55') && (phoneDigits.length === 12 || phoneDigits.length === 13)) {
            const ddd = phoneDigits.slice(2, 4);
            const last8 = phoneDigits.slice(-8);
            dedupKey = `55${ddd}${last8}`;
          }
          if (!dedupKey) {
            dedupKey = targetChatId;
          }

          const isPhoneOnly = (val: any): boolean => {
            if (!val || typeof val !== 'string') return true;
            const t = val.replace(/^~/, '').trim();
            if (!t || t.startsWith('+')) return true;
            const d = t.replace(/\D/g, '');
            const l = t.replace(/[^a-zA-Z\u00C0-\u00FF]/g, '');
            return d.length >= 8 && l.length === 0;
          };

          let savedName = '';
          if (ContactGetters?.getName) {
            try {
              const gn = ContactGetters.getName(item) || '';
              if (gn && !isPhoneOnly(gn)) savedName = gn;
            } catch (_) {}
          }
          if (!savedName) {
            const cand =
              (typeof item.get === 'function'
                ? item.get('name') || item.get('shortName') || item.get('displayName')
                : '') ||
              item.name ||
              item.shortName ||
              item.displayName ||
              item.attributes?.name ||
              item.attributes?.shortName ||
              item.attributes?.displayName ||
              item._data?.name ||
              '';
            if (cand && !isPhoneOnly(cand)) {
              savedName = cand;
            }
          }
          if (!savedName && (item.isBusiness || item.isEnterprise)) {
            const vn =
              item.verifiedName ||
              item.attributes?.verifiedName ||
              (ContactGetters?.getVerifiedName ? ContactGetters.getVerifiedName(item) : '') ||
              '';
            if (vn && !isPhoneOnly(vn)) {
              savedName = vn;
            }
          }

          const idbItem = idbMap.get(rawId) || idbMap.get(targetChatId) || idbMap.get(phoneDigits);
          if (!savedName && idbItem) {
            const idbCand = idbItem.name || idbItem.shortName || idbItem.displayName || '';
            if (idbCand && !isPhoneOnly(idbCand)) {
              savedName = idbCand;
            }
          }
          if (!savedName) {
            const ft =
              (typeof item.get === 'function' ? item.get('formattedTitle') : '') ||
              item.formattedTitle ||
              item.attributes?.formattedTitle ||
              idbItem?.formattedTitle ||
              '';
            if (ft && !isPhoneOnly(ft)) {
              savedName = ft;
            }
          }

          const cleanSaved = (savedName || '').replace(/^~/, '').trim();
          const pushname = (item.pushname || item.notifyName || idbItem?.pushname || '').replace(/^~/, '').trim();

          const formattedPhone = formatPhone(phoneDigits);

          const isSavedContact = Boolean(
            item.isMyContact ||
            item.isAddressBookContact ||
            idbItem?.isMyContact ||
            idbItem?.isAddressBookContact ||
            (cleanSaved && !isPhoneOnly(cleanSaved) && cleanSaved !== pushname)
          );

          if (!q && !isSavedContact) continue;

          const displayName =
            (cleanSaved && !isPhoneOnly(cleanSaved) ? cleanSaved : '') ||
            (pushname && !isPhoneOnly(pushname) ? pushname : '') ||
            formattedPhone ||
            phoneDigits;
          if (!displayName) continue;

          if (q) {
            const normName = normalize(displayName);
            const normPush = normalize(pushname);
            const normPhone = normalize(formattedPhone);
            const normDigits = phoneDigits;
            if (
              !normName.includes(q) &&
              !normPush.includes(q) &&
              !normPhone.includes(q) &&
              !normDigits.includes(q)
            ) {
              continue;
            }
          }

          // Se já existe um registro para esse mesmo número, faz merge inteligente preservando o melhor nome/modelo/avatar
          if (resultMap.has(dedupKey)) {
            const existing = resultMap.get(dedupKey);
            const isFromContactCol = Boolean(item.attributes || typeof item.get === 'function');
            if (isFromContactCol) {
              existing.rawModel = item;
            }
            const existingIsPhone = isPhoneOnly(existing.name);
            const newHasRealSaved = Boolean(cleanSaved && !isPhoneOnly(cleanSaved));
            const newHasRealDisplay = !isPhoneOnly(displayName);

            if (
              (!existing.isMyContact && isSavedContact) ||
              (existingIsPhone && newHasRealDisplay) ||
              (newHasRealSaved && existing.name === existing.pushname)
            ) {
              existing.name = displayName;
            }
            if (isSavedContact) {
              existing.isMyContact = true;
            }
            if (!existing.pushname && pushname) {
              existing.pushname = pushname;
            }
            if (targetChatId.endsWith('@c.us')) {
              existing.id = targetChatId;
            }
            continue;
          }

          resultMap.set(dedupKey, {
            id: targetChatId,
            name: displayName,
            pushname,
            phoneNumber: formattedPhone,
            isMyContact: isSavedContact,
            rawModel: item,
          });
        }

        const list = Array.from(resultMap.values());

        await Promise.all(
          list.slice(0, 150).map(async (c: any) => {
            try {
              const pic =
                ProfilePicThumb?.get?.(c.id) ||
                ProfilePicThumb?.get?.(c.rawModel?.id) ||
                c.rawModel?.profilePicThumb;
              let url = pic?.eurl || pic?.img || pic?.imgFull || '';
              if (!url && ProfilePicThumb?.find) {
                const found: any = await Promise.race([
                  ProfilePicThumb.find(c.rawModel?.id || c.id),
                  new Promise((r) => setTimeout(() => r(null), 120)),
                ]);
                url = found?.eurl || found?.img || found?.imgFull || '';
              }
              c.avatar = url || '';
            } catch (_) {
              c.avatar = '';
            }
            delete c.rawModel;
          })
        );

        for (const c of list) {
          delete c.rawModel;
        }

        list.sort((a, b) =>
          (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' })
        );

        return list;
      }, query);

      return (rawList || []).map((c: any) => {
        try {
          const rawName = c.name || c.pushname || c.phoneNumber || 'Contato';
          const cleanName = String(rawName).replace(/^~/, '').trim() || 'Contato';
          let avatar = c.avatar || this.avatarCache.get(c.id);
          if (!avatar) {
            try {
              avatar = createInitialsAvatarDataUrl(cleanName);
            } catch {
              avatar = createInitialsAvatarDataUrl('Contato');
            }
          }
          if (c.avatar) {
            this.avatarCache.set(c.id, c.avatar);
          }
          return {
            id: c.id,
            name: cleanName,
            pushname: c.pushname || undefined,
            phoneNumber: c.phoneNumber || undefined,
            avatar,
            isMyContact: Boolean(c.isMyContact),
          };
        } catch (itemErr) {
          console.warn('[WhatsAppService] Error mapping contact, using fallback:', itemErr);
          return {
            id: c?.id || 'unknown',
            name: 'Contato',
            pushname: undefined,
            phoneNumber: undefined,
            avatar: createInitialsAvatarDataUrl('Contato'),
            isMyContact: Boolean(c?.isMyContact),
          };
        }
      });
    } catch (err) {
      console.error('[WhatsAppService] Error getting saved contacts:', err);
      return [];
    }
  }

  public async downloadStickerAudio(msgId: string): Promise<string | null> {
    if (this.stickerAudioCache.has(msgId)) {
      return this.stickerAudioCache.get(msgId)!;
    }
    if (!this.client?.pupPage || this.status !== 'ready') {
      return null;
    }

    try {
      const dataUrl = await this.client.pupPage.evaluate(async (targetMsgId: string) => {
        const w = window as unknown as {
          require: (mod: string) => Record<string, any>;
          WWebJS?: {
            arrayBufferToBase64Async?: (buf: ArrayBuffer) => Promise<string>;
          };
        };

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        const getProp = (obj: any, key: string): any => {
          if (!obj) return undefined;
          if (typeof obj.get === 'function') {
            try {
              const v = obj.get(key);
              if (v !== undefined) return v;
            } catch {}
          }
          return obj[key] ?? obj.attributes?.[key] ?? obj.__x?.[key] ?? obj._data?.[key];
        };

        const collections = w.require('WAWebCollections');
        const MsgCol = collections?.Msg;
        let msg = MsgCol?.get?.(targetMsgId);
        if (!msg && MsgCol?.getModelsArray) {
          msg = MsgCol.getModelsArray().find((m: any) => serializeId(m.id) === targetMsgId);
        }
        if (!msg && collections?.Chat?.getModelsArray) {
          for (const chat of collections.Chat.getModelsArray()) {
            const found = chat?.msgs?.getModelsArray?.()?.find?.((m: any) => serializeId(m.id) === targetMsgId);
            if (found) {
              msg = found;
              break;
            }
          }
        }
        if (!msg) return null;

        const sa = getProp(msg, 'stickerAudio') || msg.stickerAudio || msg.__x_stickerAudio;
        if (!sa || (!sa.directPath && !sa.deprecatedMms3Url)) return null;

        const mimetype = sa.mimetype || 'audio/ogg; codecs=opus';
        const mockQpl = {
          addAnnotations() {
            return this;
          },
          addPoint() {
            return this;
          },
        };

        const downloadManager = w.require('WAWebDownloadManager')?.downloadManager;
        if (!downloadManager?.downloadAndMaybeDecrypt) return null;

        const decryptedMedia: ArrayBuffer | null = await downloadManager
          .downloadAndMaybeDecrypt({
            directPath: sa.directPath || undefined,
            deprecatedMms3Url: sa.deprecatedMms3Url || undefined,
            encFilehash: sa.encFilehash,
            filehash: sa.filehash,
            mediaKey: sa.mediaKey,
            mediaKeyTimestamp: sa.mediaKeyTimestamp,
            type: 'audio',
            mimetype,
            signal: new AbortController().signal,
            downloadQpl: mockQpl,
          })
          .catch(() => null);

        if (!decryptedMedia || decryptedMedia.byteLength === 0) return null;

        let base64 = '';
        if (w.WWebJS?.arrayBufferToBase64Async) {
          base64 = await w.WWebJS.arrayBufferToBase64Async(decryptedMedia);
        } else {
          const bytes = new Uint8Array(decryptedMedia);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          base64 = btoa(binary);
        }
        if (!base64) return null;

        return `data:${mimetype};base64,${base64}`;
      }, msgId);

      if (dataUrl) {
        this.stickerAudioCache.set(msgId, dataUrl);
      }
      return dataUrl || null;
    } catch (err) {
      console.error('[WhatsAppService] Error in downloadStickerAudio:', err);
      return null;
    }
  }

  public async sendSticker(payload: {
    chatId: string;
    stickerDataUrl: string;
    quotedMessageId?: string;
    stickerAudioDataUrl?: string;
    stickerAudioDuration?: number;
    stickerAudioMeta?: StickerAudioDescriptor;
  }): Promise<FormattedChatMessage | null> {
    if (!this.client || this.status !== 'ready') {
      return null;
    }
    try {
      const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(
        payload.stickerDataUrl
      );
      if (!match) {
        return null;
      }
      const mimetype = match[1];
      const base64Data = match[2];
      const media = new MessageMedia(mimetype, base64Data, 'sticker.webp');

      await this.patchWWebJSGetChatModel();

      // Prepara stickerAudio nativo (se houver áudio embutido na figurinha)
      let resolvedStickerAudio: Record<string, unknown> | undefined;
      let localAudioDataUrlForCache: string | undefined =
        payload.stickerAudioDataUrl || payload.stickerAudioMeta?.audioUrl;

      const meta = payload.stickerAudioMeta;
      const hasCompleteNativeMeta = Boolean(
        meta &&
          meta.mediaKey &&
          (meta.directPath || meta.deprecatedMms3Url) &&
          meta.filehash &&
          meta.encFilehash &&
          typeof meta.size === 'number' &&
          meta.size > 0
      );

      if (hasCompleteNativeMeta && meta) {
        resolvedStickerAudio = {
          directPath: meta.directPath || null,
          deprecatedMms3Url: meta.deprecatedMms3Url || null,
          mediaKey: meta.mediaKey,
          mediaKeyTimestamp: meta.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
          filehash: meta.filehash,
          encFilehash: meta.encFilehash,
          size: meta.size,
          mimetype: meta.mimetype || 'audio/ogg; codecs=opus',
          duration: meta.durationSeconds || undefined,
        };
      } else if (payload.stickerAudioDataUrl && this.client.pupPage) {
        try {
          const commaIdx = payload.stickerAudioDataUrl.indexOf(',');
          const rawHeader =
            commaIdx !== -1 ? payload.stickerAudioDataUrl.slice(0, commaIdx) : 'data:audio/webm;base64';
          const rawAudioB64 =
            commaIdx !== -1
              ? payload.stickerAudioDataUrl.slice(commaIdx + 1).replace(/[\r\n\s]/g, '')
              : payload.stickerAudioDataUrl.replace(/[\r\n\s]/g, '');

          let ext = '.webm';
          if (rawHeader.includes('mpeg') || rawHeader.includes('mp3')) ext = '.mp3';
          else if (rawHeader.includes('wav')) ext = '.wav';
          else if (rawHeader.includes('ogg') || rawHeader.includes('opus')) ext = '.ogg';
          else if (rawHeader.includes('mp4') || rawHeader.includes('m4a')) ext = '.m4a';

          const rawBuf = Buffer.from(rawAudioB64, 'base64');
          const { buffer: oggBuf, isOgg } = await convertAudioToStickerAudioOgg(rawBuf, ext);
          const finalAudioMime = isOgg ? 'audio/ogg; codecs=opus' : 'audio/mp4';
          const finalAudioB64 = oggBuf.toString('base64');
          localAudioDataUrlForCache = `data:${finalAudioMime};base64,${finalAudioB64}`;

          const uploadedAudio = await this.client.pupPage.evaluate(
            async ({ audioB64, audioMime, durationSec }) => {
              const w = window as any;
              if (!w.WWebJS || typeof w.require !== 'function') return null;

              const binStr = atob(audioB64);
              const bytes = new Uint8Array(binStr.length);
              for (let i = 0; i < binStr.length; i++) {
                bytes[i] = binStr.charCodeAt(i);
              }
              const blob = new Blob([bytes], { type: audioMime });
              const file = new File([blob], 'sticker-audio.ogg', { type: audioMime });

              const filehash = await w.WWebJS.getFileHash(file);
              const mediaKey = await w.WWebJS.generateHash(32);
              const uploadManager = w.require('WAWebUploadManager');
              if (!uploadManager?.encryptAndUpload) return null;

              const uploadQpl = w.require('WAWebStartMediaUploadQpl')?.startMediaUploadQpl?.({
                entryPoint: 'MediaUpload',
              });

              const uploaded = await uploadManager.encryptAndUpload({
                blob: file,
                type: 'audio',
                signal: new AbortController().signal,
                mediaKey,
                uploadQpl,
              });

              if (!uploaded?.directPath && !uploaded?.url) return null;

              return {
                directPath: uploaded.directPath || null,
                deprecatedMms3Url: uploaded.url || null,
                mediaKey: uploaded.mediaKey || mediaKey,
                mediaKeyTimestamp: uploaded.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
                filehash,
                encFilehash: uploaded.encFilehash,
                size: file.size,
                mimetype: audioMime,
                duration: durationSec ? Math.min(10, Math.max(1, Math.round(durationSec))) : undefined,
              };
            },
            {
              audioB64: finalAudioB64,
              audioMime: finalAudioMime,
              durationSec: payload.stickerAudioDuration || meta?.durationSeconds || undefined,
            }
          );

          if (uploadedAudio) {
            resolvedStickerAudio = uploadedAudio;
          }
        } catch (audioUploadErr) {
          console.warn(
            '[WhatsAppService] Falha ao anexar áudio na figurinha (enviando figurinha padrão):',
            audioUploadErr
          );
        }
      }

      const options: {
        sendMediaAsSticker: boolean;
        stickerName: string;
        stickerAuthor: string;
        quotedMessageId?: string;
        extra?: Record<string, unknown>;
      } = {
        sendMediaAsSticker: true,
        stickerName: 'WhatsApp Bubbles',
        stickerAuthor: 'Minha Biblioteca',
      };
      if (payload.quotedMessageId) {
        options.quotedMessageId = payload.quotedMessageId;
      }
      if (resolvedStickerAudio) {
        options.extra = { stickerAudio: resolvedStickerAudio };
      }

      let sent: any;
      try {
        sent = await this.client.sendMessage(payload.chatId, media, options);
      } catch (sendErr) {
        if (options.extra) {
          console.warn('[WhatsAppService] Fallback enviando figurinha sem stickerAudio:', sendErr);
          delete options.extra;
          sent = await this.client.sendMessage(payload.chatId, media, options);
        } else {
          throw sendErr;
        }
      }

      const sentId = (sent as unknown as { id?: { _serialized?: string } })?.id?._serialized;
      if (sentId) {
        this.mediaCache.set(sentId, payload.stickerDataUrl);
        if (localAudioDataUrlForCache && resolvedStickerAudio) {
          this.stickerAudioCache.set(sentId, localAudioDataUrlForCache);
        }
      }

      const recent = await this.getMessages(payload.chatId, 5);
      const latest = recent[recent.length - 1] || null;
      if (latest && latest.type === 'sticker') {
        if (!latest.imageUrl) {
          latest.imageUrl = payload.stickerDataUrl;
          latest.isHdLoaded = true;
        }
        if (resolvedStickerAudio && localAudioDataUrlForCache) {
          const durSec =
            typeof resolvedStickerAudio.duration === 'number'
              ? resolvedStickerAudio.duration
              : payload.stickerAudioDuration;
          latest.stickerAudio = {
            ...(latest.stickerAudio || {}),
            ...(resolvedStickerAudio as StickerAudioDescriptor),
            audioUrl: localAudioDataUrlForCache,
            durationSeconds: durSec,
            duration: durSec ? formatDuration(durSec) : latest.stickerAudio?.duration,
          };
        }
      }
      return latest;
    } catch (err) {
      console.error('[WhatsAppService] Error sending sticker:', err);
      return null;
    }
  }

  public async sendMedia(payload: {
    chatId: string;
    mediaDataUrl: string;
    caption?: string;
    filename?: string;
    quotedMessageId?: string;
    mentions?: string[];
    sendAudioAsVoice?: boolean;
  }): Promise<FormattedChatMessage | null> {
    if (!this.client || this.status !== 'ready') {
      const msg = `[WhatsAppService] sendMedia abortado: cliente não está pronto (status: ${this.status})`;
      console.warn(msg);
      logMediaDebug(msg);
      return null;
    }
    try {
      let mimetype = 'image/jpeg';
      let base64Data = payload.mediaDataUrl;

      if (payload.mediaDataUrl.startsWith('data:')) {
        const commaIdx = payload.mediaDataUrl.indexOf(',');
        if (commaIdx !== -1) {
          const header = payload.mediaDataUrl.slice(0, commaIdx);
          base64Data = payload.mediaDataUrl.slice(commaIdx + 1);
          const fullMatch = /^data:([^;,]+(?:;\s*codecs=[^;,]+)?)/i.exec(header);
          if (fullMatch) {
            mimetype = fullMatch[1].trim();
          } else {
            const mimeMatch = /^data:([^;]+)/i.exec(header);
            if (mimeMatch) {
              mimetype = mimeMatch[1].trim();
            }
          }
        }
      } else if (fs.existsSync(payload.mediaDataUrl)) {
        const ext = (path.extname(payload.mediaDataUrl) || '').toLowerCase();
        if (ext === '.png') mimetype = 'image/png';
        else if (ext === '.webp') mimetype = 'image/webp';
        else if (ext === '.gif') mimetype = 'image/gif';
        else if (ext === '.mp4') mimetype = 'video/mp4';
        else if (ext === '.mov') mimetype = 'video/quicktime';
        else if (ext === '.ogg' || ext === '.opus') mimetype = 'audio/ogg; codecs=opus';
        else if (ext === '.mp3') mimetype = 'audio/mp3';
        else mimetype = 'image/jpeg';
        const buf = fs.readFileSync(payload.mediaDataUrl);
        base64Data = buf.toString('base64');
      }
      base64Data = base64Data.replace(/[\r\n\s]/g, '');

      if (!base64Data) {
        const msg = '[WhatsAppService] sendMedia: base64Data está vazio após extração';
        console.error(msg);
        logMediaDebug(msg);
        return null;
      }

      if (payload.sendAudioAsVoice) {
        try {
          const inputBuf = Buffer.from(base64Data, 'base64');
          const { buffer: oggBuf, isOgg } = await convertAudioToWhatsAppVoiceOgg(inputBuf);
          if (isOgg) {
            base64Data = oggBuf.toString('base64');
            mimetype = 'audio/ogg; codecs=opus';
          }
        } catch (convErr) {
          console.warn('[WhatsAppService] Falha na conversão para OGG, mantendo original:', convErr);
        }
      }

      const defaultFilename = payload.sendAudioAsVoice
        ? 'voice.ogg'
        : mimetype.startsWith('video/')
        ? 'video.mp4'
        : mimetype.startsWith('audio/')
        ? 'audio.mp3'
        : mimetype.includes('png')
        ? 'image.png'
        : mimetype.includes('webp')
        ? 'image.webp'
        : 'image.jpg';
      const filename = payload.filename || defaultFilename;
      const media = new MessageMedia(mimetype, base64Data, filename);

      const options: {
        caption?: string;
        quotedMessageId?: string;
        mentions?: string[];
        sendAudioAsVoice?: boolean;
      } = {};
      if (payload.caption) {
        options.caption = payload.caption;
      }
      if (payload.quotedMessageId) {
        options.quotedMessageId = payload.quotedMessageId;
      }
      if (payload.sendAudioAsVoice) {
        options.sendAudioAsVoice = true;
      }
      if (payload.mentions && payload.mentions.length > 0) {
        options.mentions = payload.mentions
          .map((m) => {
            if (typeof m === 'string' && !m.includes('@')) {
              return `${m.replace(/\D/g, '')}@c.us`;
            }
            return m;
          })
          .filter(Boolean);
      }

      const infoMsg = `Iniciando envio de mídia (${mimetype}, ${filename}, ${base64Data.length} chars) para ${payload.chatId} (sendAudioAsVoice: ${Boolean(payload.sendAudioAsVoice)})`;
      console.log(`[WhatsAppService] ${infoMsg}`);
      logMediaDebug(infoMsg);

      await this.patchWWebJSGetChatModel();

      let sent: any;
      try {
        sent = await this.client.sendMessage(payload.chatId, media, options);
      } catch (sendErr) {
        console.error('[WhatsAppService] Falha ao enviar mídia com opções:', sendErr);
        logMediaDebug(`Falha sendMessage com opções: ${String(sendErr)}`);
        if (options.quotedMessageId) {
          console.log('[WhatsAppService] Tentando reenviar sem quotedMessageId...');
          logMediaDebug('Tentando reenviar sem quotedMessageId...');
          delete options.quotedMessageId;
          sent = await this.client.sendMessage(payload.chatId, media, options);
        } else if (options.sendAudioAsVoice) {
          console.log('[WhatsAppService] Tentando reenviar áudio sem flag sendAudioAsVoice...');
          logMediaDebug('Tentando reenviar áudio sem flag sendAudioAsVoice...');
          delete options.sendAudioAsVoice;
          sent = await this.client.sendMessage(payload.chatId, media, options);
        } else {
          throw sendErr;
        }
      }

      console.log('[WhatsAppService] Mídia enviada com sucesso no WhatsApp!');
      logMediaDebug('Mídia enviada com sucesso no WhatsApp!');
      const sentId = (sent as unknown as { id?: { _serialized?: string } })?.id?._serialized;
      if (sentId) {
        this.mediaCache.set(sentId, payload.mediaDataUrl);
      }

      const recent = await this.getMessages(payload.chatId, 5);
      const latest = recent[recent.length - 1] || null;
      if (latest && (latest.type === 'image' || latest.type === 'video' || latest.type === 'audio')) {
        if (latest.id) {
          this.mediaCache.set(latest.id, payload.mediaDataUrl);
        }
        if (latest.type === 'image') {
          latest.imageUrl = payload.mediaDataUrl;
          latest.isHdLoaded = true;
        } else if (latest.type === 'video') {
          latest.videoUrl = payload.mediaDataUrl;
          latest.isHdLoaded = true;
        } else if (latest.type === 'audio') {
          if (!latest.audioData) {
            latest.audioData = {
              duration: '0:05',
              durationSeconds: 5,
              senderAvatar: this.myAvatarUrl,
              waveform: [],
            };
          }
          if (latest.audioData) {
            latest.audioData.audioUrl = payload.mediaDataUrl;
          }
        }
      }
      return latest;
    } catch (err: any) {
      const errDetail = err?.stack || String(err);
      console.error('[WhatsAppService] Error sending media:', errDetail);
      logMediaDebug(`Error sending media: ${errDetail}`);
      return null;
    }
  }

  public async getWhatsAppStickers(): Promise<
    Array<{ id: string; dataUrl: string; source: 'whatsapp'; stickerAudio?: StickerAudioDescriptor }>
  > {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return [];
    }

    try {
      const candidates = await this.client.pupPage.evaluate(async () => {
        const w = window as unknown as {
          require: (mod: string) => Record<string, any>;
        };
        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        const collections = w.require('WAWebCollections');
        const seenHashes = new Set<string>();
        const found: Array<{
          id: string;
          filehash: string;
          thumb: string;
          stickerAudio?: any;
        }> = [];

        // 1. Verifica mensagens de figurinha nas conversas carregadas (mais recentes primeiro)
        const MsgCol = collections?.Msg;
        const allMsgs: any[] = (MsgCol?.getModelsArray?.() || [])
          .filter((m: any) => m?.type === 'sticker')
          .sort((a: any, b: any) => (b.t || 0) - (a.t || 0));

        for (const m of allMsgs) {
          const msgId = serializeId(m.id);
          if (!msgId) continue;
          const hash = String(m.filehash || m.encFilehash || msgId);
          if (seenHashes.has(hash)) continue;
          seenHashes.add(hash);

          let thumb = '';
          const rawPreview =
            (typeof m.body === 'string' && m.body.length > 20 ? m.body : '') ||
            (typeof m.mediaData?.preview?._b64 === 'string' ? m.mediaData.preview._b64 : '');
          if (rawPreview) {
            thumb = rawPreview.startsWith('data:')
              ? rawPreview
              : `data:image/webp;base64,${rawPreview}`;
          }

          const sa = m.stickerAudio || m.__x_stickerAudio || null;
          const stickerAudio =
            sa && typeof sa === 'object'
              ? {
                  directPath: sa.directPath || null,
                  deprecatedMms3Url: sa.deprecatedMms3Url || null,
                  mediaKey: sa.mediaKey || null,
                  mediaKeyTimestamp:
                    typeof sa.mediaKeyTimestamp === 'number' ? sa.mediaKeyTimestamp : undefined,
                  filehash: sa.filehash || undefined,
                  encFilehash: sa.encFilehash || undefined,
                  size: typeof sa.size === 'number' ? sa.size : undefined,
                  mimetype: sa.mimetype || 'audio/ogg; codecs=opus',
                  durationSeconds:
                    typeof sa.duration === 'number' && sa.duration > 0 ? sa.duration : undefined,
                }
              : undefined;

          found.push({ id: msgId, filehash: hash, thumb, stickerAudio });
          if (found.length >= 28) break;
        }

        return found;
      });

      const resolved: Array<{
        id: string;
        dataUrl: string;
        source: 'whatsapp';
        stickerAudio?: StickerAudioDescriptor;
      }> = [];

      // Decripta as figurinhas encontradas (em paralelo limitado)
      await Promise.all(
        candidates.map(async (item) => {
          try {
            const hdDataUrl =
              this.mediaCache.get(item.id) || (await this.downloadMedia(item.id));
            const finalUrl = hdDataUrl || item.thumb;
            if (finalUrl) {
              let enrichedAudio: StickerAudioDescriptor | undefined = item.stickerAudio;
              if (enrichedAudio) {
                const cachedAudio =
                  this.stickerAudioCache.get(item.id) ||
                  (await this.downloadStickerAudio(item.id).catch(() => null));
                const durSec = enrichedAudio.durationSeconds;
                enrichedAudio = {
                  ...enrichedAudio,
                  audioUrl: cachedAudio || undefined,
                  duration: durSec ? formatDuration(durSec) : undefined,
                };
              }
              resolved.push({
                id: `wa-${item.filehash.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || item.id}`,
                dataUrl: finalUrl,
                source: 'whatsapp',
                ...(enrichedAudio ? { stickerAudio: enrichedAudio } : {}),
              });
            }
          } catch {
            if (item.thumb) {
              resolved.push({
                id: `wa-${item.id}`,
                dataUrl: item.thumb,
                source: 'whatsapp',
                ...(item.stickerAudio ? { stickerAudio: item.stickerAudio } : {}),
              });
            }
          }
        })
      );

      return resolved;
    } catch (err) {
      console.error('[WhatsAppService] Error in getWhatsAppStickers:', err);
      return [];
    }
  }

  public async markAsRead(chatId: string): Promise<void> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return;
    }
    try {
      await this.client.pupPage.evaluate(async (targetChatId: string) => {
        const w = window as unknown as {
          require: (mod: string) => Record<string, any>;
          WWebJS?: {
            getChat?: (id: string, opts?: { getAsModel?: boolean }) => Promise<any>;
            sendSeen?: (id: string) => Promise<boolean>;
          };
        };

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        try {
          const Stream = w.require('WAWebStreamModel')?.Stream;
          Stream?.markAvailable?.();

          const ChatCol = w.require('WAWebCollections').Chat;
          let chat =
            (await w.WWebJS?.getChat?.(targetChatId, { getAsModel: false })) ||
            ChatCol.get(targetChatId) ||
            ChatCol.getModelsArray().find((c: any) => serializeId(c.id) === targetChatId);

          if (!chat) {
            const wid = w.require('WAWebWidFactory')?.createWid?.(targetChatId);
            if (wid) {
              chat = ChatCol.get(wid);
            }
          }

          if (!chat) return;

          // Se estava marcado como não lido manualmente, limpa através do Cmd.markChatUnread(chat, false)
          const Cmd = w.require?.('WAWebCmd')?.Cmd;
          if (Cmd?.markChatUnread && (chat.unreadCount === -1 || chat.markedAsUnread)) {
            try {
              await Cmd.markChatUnread(chat, false);
            } catch (_) {}
          }

          // Importante: NÃO zerar chat.unreadCount antes de chamar sendSeen,
          // pois o WhatsApp Web verifica se chat.unreadCount > 0 para enviar o pacote
          // de confirmação de leitura (read receipt / app state sync) para o servidor e celular!
          const seenMod = w.require('WAWebUpdateUnreadChatAction');
          if (seenMod?.sendSeen) {
            await seenMod.sendSeen({
              chat,
              threadId: undefined,
            });
          } else if (w.WWebJS?.sendSeen) {
            await w.WWebJS.sendSeen(targetChatId);
          }

          // Garante atualização local após o envio da confirmação ao servidor
          chat.unreadCount = 0;
          try {
            chat.unreadMentionCount = 0;
            chat.hasUnreadMention = false;
            chat.markedAsUnread = false;
          } catch (_) {}
        } catch (err) {
          console.error('[WhatsApp Web] sendSeen internal error:', err);
        }
      }, chatId);
    } catch (err) {
      console.error('[WhatsAppService] Error in markAsRead:', err);
    }
  }

  public async markAsUnread(chatId: string): Promise<void> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return;
    }
    try {
      if (typeof (this.client as any).markChatUnread === 'function') {
        try {
          await (this.client as any).markChatUnread(chatId);
          console.log('[WhatsAppService] markAsUnread called via client.markChatUnread for:', chatId);
          return;
        } catch (clientErr) {
          console.warn('[WhatsAppService] this.client.markChatUnread failed, using pupPage evaluate fallback:', clientErr);
        }
      }

      await this.client.pupPage.evaluate(async (targetChatId: string) => {
        const w = window as any;

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        try {
          const Stream = w.require?.('WAWebStreamModel')?.Stream;
          Stream?.markAvailable?.();

          const ChatCol = w.require?.('WAWebCollections')?.Chat;
          let chat =
            (await w.WWebJS?.getChat?.(targetChatId, { getAsModel: false })) ||
            ChatCol?.get?.(targetChatId) ||
            ChatCol?.getModelsArray?.().find((c: any) => serializeId(c.id) === targetChatId);

          if (!chat && ChatCol) {
            const wid = w.require?.('WAWebWidFactory')?.createWid?.(targetChatId);
            if (wid) {
              chat = ChatCol.get(wid);
            }
          }

          if (!chat) return;

          const Cmd = w.require?.('WAWebCmd')?.Cmd;
          if (Cmd?.markChatUnread) {
            await Cmd.markChatUnread(chat, true);
          } else {
            const actionMod = w.require?.('WAWebUpdateUnreadChatAction');
            if (actionMod?.markChatUnread) {
              await actionMod.markChatUnread(chat, true);
            }
          }

          chat.unreadCount = -1;
        } catch (err) {
          console.error('[WhatsApp Web] markChatUnread internal error:', err);
        }
      }, chatId);
    } catch (err) {
      console.error('[WhatsAppService] Error in markAsUnread:', err);
    }
  }

  public async sendReaction(chatId: string, messageId: string, reaction: string): Promise<boolean> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return false;
    }
    try {
      const success = await this.client.pupPage.evaluate(
        async ({ chatId, messageId, reaction }: { chatId: string; messageId: string; reaction: string }) => {
          const w = window as any;
          if (typeof w.require !== 'function') return false;

          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            return val._serialized || val.id || '';
          };

          try {
            const collections = w.require('WAWebCollections');
            let msg = collections.Msg?.get?.(messageId);
            if (!msg && collections.Msg?.getMessagesById) {
              const res = await collections.Msg.getMessagesById([messageId]);
              msg = res?.messages?.[0];
            }
            if (!msg && chatId) {
              const chat =
                collections.Chat?.get?.(chatId) ||
                collections.Chat?.getModelsArray?.().find((c: any) => serializeId(c.id) === chatId);
              const models = chat?.msgs?.getModelsArray?.() || [];
              msg = models.find((m: any) => {
                const id = serializeId(m.id);
                return id === messageId;
              });
            }
            if (!msg) {
              console.warn('[WhatsAppService] Could not find message to react:', messageId);
              return false;
            }

            const sendReactionAction = w.require('WAWebSendReactionMsgAction');
            if (sendReactionAction?.sendReactionToMsg) {
              await sendReactionAction.sendReactionToMsg(msg, reaction || '');
              return true;
            }
            return false;
          } catch (innerErr) {
            console.error('[WhatsAppService] sendReaction evaluate error:', innerErr);
            return false;
          }
        },
        { chatId, messageId, reaction }
      );
      return Boolean(success);
    } catch (err) {
      console.error('[WhatsAppService] Error in sendReaction:', err);
      return false;
    }
  }

  public async forwardMessages(payload: {
    targetChatId: string;
    messageIds: string[];
  }): Promise<{ success: boolean; forwardedCount: number }> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return { success: false, forwardedCount: 0 };
    }

    try {
      const res = await this.client.pupPage.evaluate(
        async ({ targetChatId, messageIds }: { targetChatId: string; messageIds: string[] }) => {
          const w = window as any;
          if (typeof w.require !== 'function') return { success: false, forwardedCount: 0 };

          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            return val._serialized || val.id || '';
          };

          const collections = w.require('WAWebCollections');
          const MsgCollection = collections?.Msg;

          // Obtém o chat de destino
          let targetChat: any = null;
          if (w.WWebJS?.getChat) {
            try {
              targetChat = await w.WWebJS.getChat(targetChatId, { getAsModel: false });
            } catch (err) {
              console.warn('[forwardMessages] WWebJS.getChat error:', err);
            }
          }
          if (!targetChat) {
            targetChat =
              collections.Chat?.get?.(targetChatId) ||
              collections.Chat?.getModelsArray?.().find((c: any) => serializeId(c.id) === targetChatId);
          }
          if (!targetChat && collections.Chat?.find) {
            try {
              targetChat = await collections.Chat.find(targetChatId);
            } catch (_) {}
          }
          if (!targetChat) {
            console.error('[forwardMessages] Destino não encontrado:', targetChatId);
            return { success: false, forwardedCount: 0 };
          }

          let forwardedCount = 0;
          for (const msgId of messageIds) {
            try {
              let msg = MsgCollection?.get?.(msgId);
              if (!msg && MsgCollection?.getMessagesById) {
                const fetched = await MsgCollection.getMessagesById([msgId]);
                msg = fetched?.messages?.[0];
              }

              if (!msg) {
                const allChats = collections.Chat?.getModelsArray?.() || [];
                for (const c of allChats) {
                  const mList = c?.msgs?.getModelsArray?.() || [];
                  const found = mList.find((m: any) => serializeId(m.id) === msgId);
                  if (found) {
                    msg = found;
                    break;
                  }
                }
              }

              if (msg) {
                const forwardAction = w.require('WAWebChatForwardMessage');
                if (forwardAction?.forwardMessages) {
                  await forwardAction.forwardMessages({
                    chat: targetChat,
                    msgs: [msg],
                    multicast: true,
                    includeCaption: true,
                    appendedText: undefined,
                  });
                  forwardedCount++;
                } else if (w.WWebJS?.forwardMessage) {
                  await w.WWebJS.forwardMessage(targetChatId, msgId);
                  forwardedCount++;
                }
              } else {
                console.warn('[forwardMessages] Mensagem não encontrada para forward:', msgId);
              }
            } catch (itemErr) {
              console.error('[forwardMessages] Erro ao encaminhar mensagem:', msgId, itemErr);
            }
          }

          return { success: forwardedCount > 0, forwardedCount };
        },
        payload
      );

      return res;
    } catch (err) {
      console.error('[WhatsAppService] Error in forwardMessages:', err);
      return { success: false, forwardedCount: 0 };
    }
  }

  public async deleteMessages(payload: {
    chatId: string;
    messageIds: string[];
    everyone?: boolean;
  }): Promise<{ success: boolean; deletedCount: number; error?: string }> {
    const dir = app.isPackaged ? app.getPath('userData') : process.cwd();
    const logPath = path.join(dir, 'delete_debug.log');
    const writeLog = (msg: string) => {
      const line = `[${new Date().toISOString()}] ${msg}\n`;
      try {
        fs.appendFileSync(logPath, line);
      } catch (_) {}
      console.log(`[WhatsAppService:deleteMessages] ${msg}`);
    };

    writeLog(`Iniciando deleteMessages: chatId=${payload.chatId}, count=${payload.messageIds?.length}, everyone=${payload.everyone}`);

    if (!this.client?.pupPage || this.status !== 'ready') {
      writeLog('Abortado: WhatsApp não está conectado ou pupPage indisponível');
      return { success: false, deletedCount: 0, error: 'WhatsApp não está conectado' };
    }

    try {
      const res = await this.client.pupPage.evaluate(
        async ({
          chatId,
          messageIds,
          everyone,
        }: {
          chatId: string;
          messageIds: string[];
          everyone?: boolean;
        }) => {
          const evalLogs: string[] = [];
          const log = (m: string) => evalLogs.push(m);

          const w = window as any;
          if (typeof w.require !== 'function') {
            log('Erro: w.require não é função');
            return { success: false, deletedCount: 0, error: 'WhatsApp Web require não disponível', evalLogs };
          }

          const safeRequire = (modName: string) => {
            try {
              return typeof w.require === 'function' ? w.require(modName) : null;
            } catch (err: any) {
              log(`safeRequire(${modName}) falhou: ${err?.message || String(err)}`);
              return null;
            }
          };

          const withTimeout = <T>(promise: Promise<T>, ms: number, label = 'op'): Promise<T> => {
            return Promise.race([
              Promise.resolve(promise),
              new Promise<T>((_, reject) =>
                setTimeout(() => reject(new Error(`Timeout (${ms}ms) em ${label}`)), ms)
              ),
            ]);
          };

          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
            if (typeof val.toString === 'function') {
              const str = val.toString();
              if (str && str !== '[object Object]') return str;
            }
            return val.id || '';
          };

          const matchId = (msgIdA: string, msgIdB: string): boolean => {
            if (!msgIdA || !msgIdB) return false;
            if (msgIdA === msgIdB) return true;
            if (msgIdA.endsWith(`_${msgIdB}`) || msgIdB.endsWith(`_${msgIdA}`)) return true;
            const partA = msgIdA.includes('_') ? msgIdA.split('_').slice(2).join('_') : msgIdA;
            const partB = msgIdB.includes('_') ? msgIdB.split('_').slice(2).join('_') : msgIdB;
            return Boolean(partA && partB && partA === partB);
          };

          const collections = safeRequire('WAWebCollections');
          const ChatCol = collections?.Chat;
          const MsgCollection = collections?.Msg;
          const MsgKey = safeRequire('WAWebMsgKey');

          log(`Collections: ChatCol=${Boolean(ChatCol)}, MsgCol=${Boolean(MsgCollection)}, MsgKey=${Boolean(MsgKey)}`);

          // 1. Localiza o Chat (com timeout para nunca travar o evaluate)
          let chat: any = null;
          if (ChatCol) {
            try {
              chat =
                ChatCol.get?.(chatId) ||
                ChatCol.getModelsArray?.().find((c: any) => serializeId(c.id) === chatId);
              log(`Chat via ChatCol: ${Boolean(chat)}`);
            } catch (_) {}
          }
          if (!chat && w.WWebJS?.getChat) {
            try {
              chat = await withTimeout(w.WWebJS.getChat(chatId, { getAsModel: false }), 3000, 'WWebJS.getChat');
              log(`Chat via WWebJS.getChat: ${Boolean(chat)}`);
            } catch (e: any) {
              log(`WWebJS.getChat erro: ${e?.message}`);
            }
          }
          if (!chat && ChatCol?.find) {
            try {
              chat = await withTimeout(ChatCol.find(chatId), 3000, 'ChatCol.find');
              log(`Chat via ChatCol.find: ${Boolean(chat)}`);
            } catch (_) {}
          }
          if (!chat) {
            const widFactory = safeRequire('WAWebWidFactory');
            const wid = widFactory?.createWid?.(chatId);
            if (wid && ChatCol) {
              try {
                chat = ChatCol.get?.(wid) || (await withTimeout(ChatCol.find?.(wid), 3000, 'ChatCol.find(wid)'));
                log(`Chat via WidFactory: ${Boolean(chat)}`);
              } catch (_) {}
            }
          }

          // 2. Localiza cada mensagem (tratando sufixo _out)
          const foundMsgs: any[] = [];
          for (const rawMsgId of messageIds) {
            const cleanId = String(rawMsgId || '').replace(/_out$/, '');
            const altId = cleanId.endsWith('_out') ? cleanId : `${cleanId}_out`;
            let msg: any = null;

            if (MsgCollection?.get) {
              try {
                msg = MsgCollection.get(cleanId) || MsgCollection.get(altId) || MsgCollection.get(rawMsgId);
              } catch (_) {}
            }

            if (!msg && MsgKey?.fromString && MsgCollection?.get) {
              try {
                const keyObj = MsgKey.fromString(cleanId) || MsgKey.fromString(rawMsgId);
                if (keyObj) msg = MsgCollection.get(keyObj);
              } catch (_) {}
            }

            if (!msg && MsgCollection?.getMessagesById) {
              try {
                const fetched: any = await withTimeout(
                  MsgCollection.getMessagesById([cleanId, altId, rawMsgId]),
                  3000,
                  'getMessagesById'
                );
                msg = fetched?.messages?.[0];
              } catch (_) {}
            }

            if (!msg && chat?.msgs) {
              try {
                const mList = chat.msgs.getModelsArray?.() || [];
                msg = mList.find((m: any) => matchId(serializeId(m.id), cleanId) || matchId(serializeId(m.id), rawMsgId));
              } catch (_) {}
            }

            if (!msg && ChatCol?.getModelsArray) {
              try {
                const allChats = ChatCol.getModelsArray() || [];
                for (const c of allChats) {
                  const mList = c?.msgs?.getModelsArray?.() || [];
                  const found = mList.find((m: any) => matchId(serializeId(m.id), cleanId) || matchId(serializeId(m.id), rawMsgId));
                  if (found) {
                    msg = found;
                    break;
                  }
                }
              } catch (_) {}
            }

            if (msg) {
              foundMsgs.push(msg);
              log(`Msg localizada: ${serializeId(msg.id)}`);
            } else {
              log(`Msg NÃO localizada: ${rawMsgId}`);
            }
          }

          log(`Total localizadas: ${foundMsgs.length} de ${messageIds.length}`);

          if (foundMsgs.length === 0) {
            return {
              success: false,
              deletedCount: 0,
              error: 'Mensagens não localizadas na página do WhatsApp',
              evalLogs,
            };
          }

          if (!chat) {
            for (const m of foundMsgs) {
              if (m.chat) {
                chat = m.chat;
                break;
              }
              if (m.id?.remote && ChatCol) {
                try {
                  chat =
                    ChatCol.get?.(m.id.remote) ||
                    (await withTimeout(ChatCol.find?.(m.id.remote), 3000, 'ChatCol.find(remote)'));
                  if (chat) break;
                } catch (_) {}
              }
            }
          }

          if (!chat) {
            log('Erro: Conversa não encontrada');
            return { success: false, deletedCount: 0, error: 'Conversa não encontrada', evalLogs };
          }

          const waWebCmdMod = safeRequire('WAWebCmd');
          const revokeAction = safeRequire('WAWebRevokeMsgAction');
          const dbMsgDelete = safeRequire('WAWebDBMessageDelete');
          const lastAddOnPreviewAction = safeRequire('WAWebUpdateLastAddOnPreviewChatAction');
          const reqDelAddOns = safeRequire('WAWebRequestDeleteAddOns');
          const lidMigrationUtils = safeRequire('WAWebLidMigrationUtils');
          const stateUtils = safeRequire('WAWebStateUtils');
          const sendMsgResultMod = safeRequire('WAWebSendMsgResult');
          const SendMsgResultOK = sendMsgResultMod?.SendMsgResult?.OK || 'OK';

          log(
            `Módulos: RevokeMsgAction=${Boolean(revokeAction)}, DBMessageDelete=${Boolean(dbMsgDelete)}, Cmd=${Boolean(waWebCmdMod)}`
          );

          // Função de verificação real: confirma se a mensagem de fato mudou para 'revoked'/'deleted'
          const verifyMessageState = async (
            mModel: any,
            mChat: any,
            origKeyStr: string
          ): Promise<'revoked' | 'deleted' | 'alive'> => {
            for (let checkAttempt = 0; checkAttempt < 5; checkAttempt++) {
              if (
                mModel.type === 'revoked' ||
                mModel.__x_type === 'revoked' ||
                mModel.isOverwrittenByRevoke ||
                mModel.isRevoked
              ) {
                return 'revoked';
              }
              if (mModel.isDeleted) return 'deleted';
              const currentM =
                (origKeyStr && MsgCollection?.get?.(origKeyStr)) ||
                MsgCollection?.get?.(mModel.id) ||
                mChat?.msgs?.get?.(mModel.id);
              if (!currentM) return 'deleted';
              if (
                currentM.type === 'revoked' ||
                currentM.__x_type === 'revoked' ||
                currentM.isOverwrittenByRevoke ||
                currentM.isRevoked
              ) {
                return 'revoked';
              }
              if (currentM.isDeleted) return 'deleted';
              await new Promise((r) => setTimeout(r, 60));
            }
            return 'alive';
          };

          let deletedCount = 0;

          for (const rawMsg of foundMsgs) {
            const msg = stateUtils?.unproxy ? stateUtils.unproxy(rawMsg) : rawMsg;
            const origKeyStr = serializeId(msg.id);

            let targetChat =
              msg.chat ||
              (msg.id?.remote && ChatCol?.get?.(msg.id.remote)) ||
              chat;
            if (!targetChat && msg.id?.remote && ChatCol?.find) {
              try {
                targetChat = await withTimeout(ChatCol.find(msg.id.remote), 2000, 'ChatCol.find(target)');
              } catch (_) {}
            }
            if (targetChat && stateUtils?.unproxy) {
              targetChat = stateUtils.unproxy(targetChat);
            }

            const isFromMe = Boolean(msg.id?.fromMe);
            const msgCap = safeRequire('WAWebMsgActionCapability');
            let canSender = false;
            let canAdmin = false;
            try {
              canSender = msgCap?.canSenderRevokeMsg ? Boolean(msgCap.canSenderRevokeMsg(msg)) : isFromMe;
            } catch (capErr: any) {
              log(`canSenderRevokeMsg erro: ${capErr?.message}`);
              canSender = isFromMe;
            }
            try {
              canAdmin = msgCap?.canAdminRevokeMsg ? Boolean(msgCap.canAdminRevokeMsg(msg)) : false;
            } catch (capErr: any) {
              log(`canAdminRevokeMsg erro: ${capErr?.message}`);
            }
            const canRevoke = canSender || canAdmin;

            log(
              `Msg ${origKeyStr}: fromMe=${isFromMe}, canSender=${canSender}, canAdmin=${canAdmin}, canRevoke=${canRevoke}, targetChat=${serializeId(targetChat?.id)}`
            );

            let msgHandled = false;

            // 1. Tenta Revoke para todos via WAWebRevokeMsgAction se solicitado e elegível
            if (everyone && canRevoke && revokeAction) {
              const revokeType = isFromMe
                ? waWebCmdMod?.Revoke?.Sender || 'Sender'
                : waWebCmdMod?.Revoke?.Admin || 'Admin';

              log(`Iniciando WAWebRevokeMsgAction (type=${revokeType}) na msg ${origKeyStr}...`);

              // 1.1: sendAssociatedChildMsgRevoke (pipeline moderno do WhatsApp Web que trata álbuns/mídias e chama sendRevoke)
              if (!msgHandled && typeof revokeAction.sendAssociatedChildMsgRevoke === 'function') {
                try {
                  const revRes: any = await withTimeout(
                    revokeAction.sendAssociatedChildMsgRevoke(msg, revokeType, true),
                    8000,
                    'sendAssociatedChildMsgRevoke'
                  );
                  const state = await verifyMessageState(msg, targetChat, origKeyStr);
                  log(
                    `sendAssociatedChildMsgRevoke resultado=${JSON.stringify(revRes)}, state=${state}, msgType=${msg.type}, overwritten=${Boolean(msg.isOverwrittenByRevoke)}`
                  );
                  if (
                    state !== 'alive' ||
                    revRes?.messageSendResult === SendMsgResultOK ||
                    msg.type === 'revoked' ||
                    msg.isOverwrittenByRevoke
                  ) {
                    msgHandled = true;
                    log(`Revoke via sendAssociatedChildMsgRevoke CONFIRMADO!`);
                  }
                } catch (e: any) {
                  log(`sendAssociatedChildMsgRevoke erro: ${e?.message || String(e)}`);
                }
              }

              // 1.2: sendRevoke({ type: 'message', data: msg }, revokeType, true)
              if (!msgHandled && typeof revokeAction.sendRevoke === 'function') {
                try {
                  const revRes: any = await withTimeout(
                    revokeAction.sendRevoke({ type: 'message', data: msg }, revokeType, true),
                    8000,
                    'sendRevoke(data)'
                  );
                  const state = await verifyMessageState(msg, targetChat, origKeyStr);
                  log(
                    `sendRevoke(data) resultado=${JSON.stringify(revRes)}, state=${state}, msgType=${msg.type}`
                  );
                  if (
                    state !== 'alive' ||
                    revRes?.messageSendResult === SendMsgResultOK ||
                    msg.type === 'revoked' ||
                    msg.isOverwrittenByRevoke
                  ) {
                    msgHandled = true;
                    log(`Revoke via sendRevoke(data) CONFIRMADO!`);
                  }
                } catch (e: any) {
                  log(`sendRevoke(data) erro: ${e?.message || String(e)}`);
                }
              }

              // 1.3: revoke(msg, targetChat) legado
              if (!msgHandled && typeof revokeAction.revoke === 'function') {
                try {
                  await withTimeout(revokeAction.revoke(msg, targetChat), 8000, 'revokeAction.revoke');
                  const state = await verifyMessageState(msg, targetChat, origKeyStr);
                  if (state !== 'alive' || msg.type === 'revoked' || msg.isOverwrittenByRevoke) {
                    msgHandled = true;
                    log(`Revoke via revokeAction.revoke CONFIRMADO!`);
                  }
                } catch (e: any) {
                  log(`revokeAction.revoke erro: ${e?.message || String(e)}`);
                }
              }
            }

            // 2. Se for "Apagar para mim" (everyone=false) ou se o Revoke não for permitido (ex: conversa consigo mesmo / >60h) ou falhou:
            // Executa a exclusão completa no IndexedDB (WAWebDBMessageDelete) e nas coleções em memória (targetChat.deleteMessages + msg.delete)
            if (!msgHandled) {
              if (everyone && !canRevoke) {
                log(
                  `Revoke não aplicável para ${origKeyStr} (ex: conversa consigo mesmo ou tempo expirado). Executando exclusão definitiva (Delete para mim).`
                );
              } else if (everyone) {
                log(`Revoke falhou para ${origKeyStr}. Executando exclusão definitiva (Delete para mim).`);
              } else {
                log(`Iniciando exclusão definitiva (Delete para mim) para ${origKeyStr}...`);
              }

              const keysToDeleteSet = new Set<string>();
              if (origKeyStr) keysToDeleteSet.add(origKeyStr);
              if (msg.id?.toString) {
                const strKey = msg.id.toString();
                if (strKey && strKey !== '[object Object]') keysToDeleteSet.add(strKey);
              }
              try {
                const altKey = lidMigrationUtils?.getAlternateMsgKey?.(msg.id);
                if (altKey) {
                  const altKeyStr = serializeId(altKey);
                  if (altKeyStr) keysToDeleteSet.add(altKeyStr);
                }
              } catch (_) {}

              const keysToDelete = Array.from(keysToDeleteSet);
              log(`Chaves para remoção do histórico/memória: ${keysToDelete.join(', ')}`);

              // 2.1: Remove do IndexedDB (persistência — impede que a mensagem volte ao atualizar)
              if (typeof dbMsgDelete?.removeMessagesFromHistory === 'function' && keysToDelete.length > 0) {
                try {
                  await withTimeout(
                    dbMsgDelete.removeMessagesFromHistory(keysToDelete, { deleteAssociatedMsgs: true }),
                    5000,
                    'removeMessagesFromHistory'
                  );
                  log(`WAWebDBMessageDelete.removeMessagesFromHistory executado com sucesso`);
                } catch (dbErr: any) {
                  log(`removeMessagesFromHistory erro: ${dbErr?.message || String(dbErr)}`);
                }
              }

              // 2.2: Limpa previews de add-ons / reações associadas
              try {
                lastAddOnPreviewAction?.deleteModelsForLastAddOnPreview?.(keysToDelete);
              } catch (_) {}
              if (typeof reqDelAddOns?.requestDeleteAddOns === 'function' && targetChat?.id) {
                try {
                  await withTimeout(
                    reqDelAddOns.requestDeleteAddOns(serializeId(targetChat.id), keysToDelete),
                    3000,
                    'requestDeleteAddOns'
                  );
                } catch (_) {}
              }

              // 2.3: Remove da coleção de mensagens do Chat e atualiza lastReceivedKey
              if (typeof targetChat?.deleteMessages === 'function' && keysToDelete.length > 0) {
                try {
                  targetChat.deleteMessages(keysToDelete);
                  log(`targetChat.deleteMessages executado`);
                } catch (chatDelErr: any) {
                  log(`targetChat.deleteMessages erro: ${chatDelErr?.message}`);
                }
              } else if (targetChat?.msgs?.remove) {
                try {
                  targetChat.msgs.remove(msg);
                } catch (_) {}
              }

              // 2.4: Remove o modelo da MsgCollection global e limpa o cache de getters
              if (typeof msg?.delete === 'function') {
                try {
                  msg.delete();
                  log(`msg.delete() executado`);
                } catch (msgDelErr: any) {
                  log(`msg.delete() erro: ${msgDelErr?.message}`);
                }
              } else if (MsgCollection?.remove) {
                try {
                  MsgCollection.remove(msg);
                } catch (_) {}
              }

              const afterState = await verifyMessageState(msg, targetChat, origKeyStr);
              log(`Estado após Delete para mim: ${afterState}`);
              msgHandled = true;
            }

            if (msgHandled) {
              deletedCount++;
            }
          }

          log(`Finalizado evaluate: deletedCount=${deletedCount}`);
          return { success: deletedCount > 0, deletedCount, evalLogs };
        },
        payload
      );

      if (res?.evalLogs && Array.isArray(res.evalLogs)) {
        for (const line of res.evalLogs) {
          writeLog(`[evaluate] ${line}`);
        }
      }

      writeLog(`Resultado evaluate: success=${res?.success}, deletedCount=${res?.deletedCount}`);

      // Limpa o cache de mídia em memória para as mensagens excluídas
      if (res?.success && Array.isArray(payload.messageIds)) {
        for (const rawId of payload.messageIds) {
          const cleanId = String(rawId || '').replace(/_out$/, '');
          this.mediaCache.delete(rawId);
          this.mediaCache.delete(cleanId);
        }
      }

      return res || { success: false, deletedCount: 0 };
    } catch (err: any) {
      writeLog(`Exceção fatal em deleteMessages: ${err?.message || String(err)}\n${err?.stack || ''}`);
      return { success: false, deletedCount: 0, error: err?.message || String(err) };
    }
  }

    public async getHighResProfilePic(chatId: string): Promise<string | null> {
    if (!this.client || this.status !== 'ready') return null;
    try {
      if (typeof (this.client as any).getProfilePicUrl === 'function') {
        const url = await (this.client as any).getProfilePicUrl(chatId).catch(() => null);
        if (url && typeof url === 'string') return url;
      }
      if (this.client.pupPage) {
        const hdUrl = await this.client.pupPage.evaluate(async (targetChatId: string) => {
          const w = window as any;
          try {
            const ProfilePicThumb = w.require?.('WAWebCollections')?.ProfilePicThumb;
            const pic = ProfilePicThumb?.get?.(targetChatId);
            if (pic?.imgFull) return pic.imgFull;
            if (pic?.eurl) return pic.eurl;
            if (ProfilePicThumb?.find) {
              const found = await ProfilePicThumb.find(targetChatId).catch(() => null);
              if (found?.imgFull) return found.imgFull;
              if (found?.eurl) return found.eurl;
            }
            return pic?.img || null;
          } catch (_) {
            return null;
          }
        }, chatId);
        if (hdUrl && typeof hdUrl === 'string') return hdUrl;
      }
    } catch (err) {
      console.warn('[WhatsAppService] Error fetching high res profile pic:', err);
    }
    return null;
  }

  public async toggleMute(chatId: string, mute?: boolean): Promise<boolean> {
    if (!this.client?.pupPage || this.status !== 'ready') {
      return false;
    }
    try {
      const chat = await this.client.getChatById(chatId).catch(() => null);
      if (chat) {
        const shouldMute = mute !== undefined ? mute : !chat.isMuted;
        if (shouldMute) {
          const unmuteDate = new Date();
          unmuteDate.setFullYear(unmuteDate.getFullYear() + 1);
          await chat.mute(unmuteDate).catch(() => null);
        } else {
          await chat.unmute().catch(() => null);
        }
        return true;
      }
    } catch (err) {
      console.warn('[WhatsAppService] Error in toggleMute via getChatById, using page fallback:', err);
    }

    try {
      await this.client.pupPage.evaluate(
        async ({ targetChatId, shouldMute }: { targetChatId: string; shouldMute?: boolean }) => {
          const w = window as any;
          try {
            const ChatCol = w.require?.('WAWebCollections')?.Chat;
            const chat = ChatCol?.get?.(targetChatId);
            if (chat) {
              const isCurrentlyMuted = Boolean(chat.mute?.expiration && chat.mute.expiration !== 0);
              const doMute = shouldMute !== undefined ? shouldMute : !isCurrentlyMuted;
              const Cmd = w.require?.('WAWebCmd')?.Cmd;
              if (Cmd?.muteChat) {
                await Cmd.muteChat(chat, doMute ? -1 : 0);
              } else if (doMute && typeof chat.mute === 'function') {
                await chat.mute({ expiration: -1 });
              } else if (!doMute && typeof chat.unmute === 'function') {
                await chat.unmute();
              }
            }
          } catch (_) {}
        },
        { targetChatId: chatId, shouldMute: mute }
      );
      return true;
    } catch (evalErr) {
      console.error('[WhatsAppService] Error in toggleMute evaluate:', evalErr);
      return false;
    }
  }

  public async refresh(): Promise<FormattedChatSummary[]> {
    console.log('[WhatsAppService] Manual refresh requested...');
    this.mediaCache.clear();
    this.stickerAudioCache.clear();
    this.avatarCache.clear();

    if (!this.client || this.status !== 'ready') {
      console.log('[WhatsAppService] Client not ready, forcing clean reconnect...');
      this.reconnect().catch(() => null);
      return [];
    }

    try {
      await this.setupPresenceObserver().catch(() => {});
      await this.setupUnreadSyncObserver().catch(() => {});
      const chats = await this.getRecentChats();
      if (chats.length > 0) {
        this.hasEmittedInitialChats = true;
        this.stopStartupMonitor();
        this.emitToRenderer('wa:chats-loaded', chats);
        this.subscribePresence(chats.slice(0, 25).map((c) => c.id)).catch(() => {});
      }
      return chats;
    } catch (err) {
      console.error('[WhatsAppService] Error during refresh:', err);
      return [];
    }
  }

  /**
   * Aguarda a entrega de mensagens offline e a aplicação de confirmações de leitura (read-self / AppStateSync)
   * vindas de outros dispositivos (ex: celular) antes de emitir a primeira lista de conversas.
   * Evita que o app abra bolhas com contadores inflados/desatualizados de mensagens já lidas no celular.
   */
  private async waitForInitialReadSyncToSettle(gen: number): Promise<void> {
    const startTime = Date.now();
    const MAX_TOTAL_WAIT_MS = 18000;
    const MAX_OFFLINE_WAIT_MS = 14000;
    const MAX_POST_OFFLINE_WAIT_MS = 6000;
    const POLL_INTERVAL_MS = 400;

    let lastSignature: string | null = null;
    let stableChecks = 0;
    let postOfflineStartedAt: number | null = null;

    while (Date.now() - startTime < MAX_TOTAL_WAIT_MS) {
      if (gen !== this.initGeneration) return;
      const page = this.client?.pupPage;
      if (!page || page.isClosed()) return;

      const probePromise = page
        .evaluate(() => {
          const w = window as any;
          const safeReq = (name: string) => {
            try {
              return typeof w.require === 'function' ? w.require(name) : null;
            } catch {
              return null;
            }
          };

          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
            if (typeof val.toString === 'function') {
              const s = val.toString();
              if (s && s !== '[object Object]') return s;
            }
            return '';
          };

          const getProp = (obj: any, key: string): any => {
            if (!obj) return undefined;
            if (typeof obj.get === 'function') {
              try {
                const v = obj.get(key);
                if (v !== undefined) return v;
              } catch {}
            }
            if (obj[key] !== undefined) return obj[key];
            if (obj.__x && obj.__x[key] !== undefined) return obj.__x[key];
            if (obj[`__x_${key}`] !== undefined) return obj[`__x_${key}`];
            return undefined;
          };

          let offlineProgress: number | null = null;
          let isResumeComplete: boolean | null = null;
          let isOfflineComplete: boolean | null = null;
          let isResumeInProgress: boolean | null = null;

          try {
            const handler =
              safeReq('WAWebOfflineHandler')?.OfflineMessageHandler ||
              w.AuthStore?.OfflineMessageHandler;
            if (handler) {
              if (typeof handler.getOfflineDeliveryProgress === 'function') {
                const p = Number(handler.getOfflineDeliveryProgress());
                if (!Number.isNaN(p) && p >= 0 && p <= 100) {
                  offlineProgress = Math.round(p);
                }
              }
              if (typeof handler.isResumeFromRestartComplete === 'function') {
                isResumeComplete = Boolean(handler.isResumeFromRestartComplete());
              }
              if (typeof handler.isOfflineDeliveryComplete === 'function') {
                isOfflineComplete = Boolean(handler.isOfflineDeliveryComplete());
              }
              if (typeof handler.isResumeOnSocketDisconnectInProgress === 'function') {
                isResumeInProgress = Boolean(handler.isResumeOnSocketDisconnectInProgress());
              }
            }
          } catch {}

          let chatsCount = 0;
          const unreadTokens: string[] = [];

          try {
            const ChatCol = safeReq('WAWebCollections')?.Chat;
            const models: any[] = ChatCol?.getModelsArray?.() || [];
            for (const c of models) {
              if (!c || c.archive) continue;
              const cid = serializeId(c.id);
              if (!cid || cid === 'status@broadcast' || cid.endsWith('@newsletter')) continue;
              chatsCount++;

              const rawUnreadVal = Number(getProp(c, 'unreadCount') ?? c.unreadCount ?? 0);
              const rawUnread = Number.isFinite(rawUnreadVal) ? rawUnreadVal : 0;
              if (rawUnread !== 0) {
                unreadTokens.push(`${cid}:${rawUnread}`);
              }
            }
          } catch {}

          unreadTokens.sort();

          return {
            offlineProgress,
            isResumeComplete,
            isOfflineComplete,
            isResumeInProgress,
            chatsCount,
            unreadChatsCount: unreadTokens.length,
            unreadSignature: unreadTokens.join('|'),
          };
        })
        .catch(() => null);

      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000));
      const snap = await Promise.race([probePromise, timeoutPromise]);

      if (gen !== this.initGeneration) return;
      if (!snap) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        continue;
      }

      const now = Date.now();
      const elapsed = now - startTime;
      const offlineInProgress =
        (snap.offlineProgress !== null && snap.offlineProgress < 100) ||
        snap.isResumeComplete === false ||
        snap.isOfflineComplete === false ||
        snap.isResumeInProgress === true;

      if (offlineInProgress && elapsed < MAX_OFFLINE_WAIT_MS) {
        stableChecks = 0;
        lastSignature = null;
        postOfflineStartedAt = null;
        const pctLabel = snap.offlineProgress !== null ? ` (${snap.offlineProgress}%)` : '';
        this.updateConnectionDetails({
          stage: 'syncing_messages',
          title: 'Validando mensagens lidas...',
          detail: `Sincronizando mensagens e confirmações de leitura de outros dispositivos${pctLabel}`,
          isConnected: true,
          hasSavedSession: true,
          canRetry: true,
          needsQrCode: false,
          progressPercent: snap.offlineProgress,
          chatsLoadedCount: snap.chatsCount,
          waWebState: 'CONNECTED',
          reason: null,
        });
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        continue;
      }

      if (postOfflineStartedAt === null) {
        postOfflineStartedAt = now;
      }

      if (snap.chatsCount > 0) {
        if (lastSignature !== null && snap.unreadSignature === lastSignature) {
          stableChecks++;
        } else {
          lastSignature = snap.unreadSignature;
          stableChecks = 1;
        }

        // Se há conversas marcadas como não lidas, exige ~1.6s (4 checagens) sem alterações
        // para garantir que recibos read-self / syncd do celular tenham sido aplicados.
        const requiredStableChecks = snap.unreadChatsCount === 0 ? 3 : 4;
        if (stableChecks >= requiredStableChecks) {
          return;
        }
      }

      if (now - postOfflineStartedAt >= MAX_POST_OFFLINE_WAIT_MS) {
        return;
      }

      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  }

  /**
   * Consulta ultrarrápida do estado real de não lidas de uma conversa específica no WhatsApp Web,
   * incluindo validação cruzada contra mensagens enviadas (fromMe).
   */
  private async getLiveChatUnreadState(
    chatId: string
  ): Promise<{ unreadCount: number; isMarkedUnread: boolean } | null> {
    if (!this.client?.pupPage || this.client.pupPage.isClosed()) return null;
    try {
      return await this.client.pupPage.evaluate((targetChatId: string) => {
        const w = window as any;
        const ChatCol = w.require?.('WAWebCollections')?.Chat;
        if (!ChatCol) return null;

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        const getProp = (obj: any, key: string): any => {
          if (!obj) return undefined;
          if (typeof obj.get === 'function') {
            try {
              const v = obj.get(key);
              if (v !== undefined) return v;
            } catch {}
          }
          if (obj[key] !== undefined) return obj[key];
          if (obj.__x && obj.__x[key] !== undefined) return obj.__x[key];
          if (obj[`__x_${key}`] !== undefined) return obj[`__x_${key}`];
          return undefined;
        };

        const c =
          ChatCol.get(targetChatId) ||
          ChatCol.getModelsArray?.().find((item: any) => serializeId(item?.id) === targetChatId);
        if (!c) return null;

        const rawUnreadVal = Number(getProp(c, 'unreadCount') ?? c.unreadCount ?? 0);
        const rawUnread = Number.isFinite(rawUnreadVal) ? rawUnreadVal : 0;
        const isMarkedUnread = rawUnread < 0;
        let validatedUnread = isMarkedUnread ? -1 : (rawUnread > 0 ? rawUnread : 0);

        if (!isMarkedUnread && validatedUnread > 0) {
          const msgs: any[] = (c.msgs?.getModelsArray?.() || []).filter(
            (m: any) =>
              !m.isNotification &&
              m.type !== 'e2e_notification' &&
              m.type !== 'gp2' &&
              m.type !== 'notification_template' &&
              m.type !== 'poll_update' &&
              m.type !== 'reaction'
          );
          let lastFromMeIdx = -1;
          for (let mi = msgs.length - 1; mi >= 0; mi--) {
            if (msgs[mi]?.id?.fromMe) {
              lastFromMeIdx = mi;
              break;
            }
          }
          if (lastFromMeIdx !== -1) {
            let incomingAfterMyLastMsg = 0;
            for (let mi = lastFromMeIdx + 1; mi < msgs.length; mi++) {
              if (!msgs[mi]?.id?.fromMe) incomingAfterMyLastMsg++;
            }
            if (incomingAfterMyLastMsg < validatedUnread) {
              validatedUnread = incomingAfterMyLastMsg;
            }
          }
        }

        return {
          unreadCount: validatedUnread,
          isMarkedUnread,
        };
      }, chatId);
    } catch {
      return null;
    }
  }

  /**
   * Observa em tempo real mudanças de unreadCount / markedUnread na coleção de chats do WhatsApp Web
   * (por exemplo, quando o usuário lê uma conversa no celular) e também detecta retomadas de
   * entrega offline (após suspensão do PC ou reconexão de rede).
   */
  public async setupUnreadSyncObserver(): Promise<void> {
    if (!this.client?.pupPage || this.client.pupPage.isClosed()) return;

    try {
      await this.client.pupPage.exposeFunction(
        'onWaChatUnreadUpdate',
        (
          updates: Array<{
            chatId: string;
            unreadCount: number;
            isMarkedUnread: boolean;
            hasMention?: boolean;
          }>
        ) => {
          if (
            !this.hasEmittedInitialChats ||
            this.isStabilizingInitialSync ||
            this.status !== 'ready' ||
            !Array.isArray(updates) ||
            updates.length === 0
          ) {
            return;
          }

          this.emitToRenderer('wa:unread-sync', updates);

          // Se alguma conversa ficou com não lidas (ou marcada como não lida em outro dispositivo),
          // agenda uma atualização leve da lista para garantir preview/avatar/bolha completos.
          const hasAnyUnread = updates.some((u) => u.unreadCount > 0 || u.isMarkedUnread);
          if (hasAnyUnread) {
            const gen = this.initGeneration;
            if (this.unreadRefreshTimer) clearTimeout(this.unreadRefreshTimer);
            this.unreadRefreshTimer = setTimeout(async () => {
              this.unreadRefreshTimer = null;
              if (gen !== this.initGeneration || this.status !== 'ready' || this.isOfflineDeliveryActive) {
                return;
              }
              const freshChats = await this.getRecentChats();
              if (freshChats.length > 0 && gen === this.initGeneration) {
                this.emitToRenderer('wa:chats-loaded', freshChats);
              }
            }, 500);
          }
        }
      );
    } catch {
      // Function already exposed on page
    }

    try {
      await this.client.pupPage.exposeFunction(
        'onWaOfflineDeliveryProgress',
        (info: { progress: number | null; inProgress: boolean }) => {
          if (!this.hasEmittedInitialChats || this.isStabilizingInitialSync || this.status !== 'ready') {
            return;
          }

          const gen = this.initGeneration;
          if (info?.inProgress) {
            this.isOfflineDeliveryActive = true;
            if (this.offlineSettleTimer) clearTimeout(this.offlineSettleTimer);
            // Failsafe: nunca deixa isOfflineDeliveryActive travado indefinidamente
            this.offlineSettleTimer = setTimeout(async () => {
              this.offlineSettleTimer = null;
              this.isOfflineDeliveryActive = false;
              if (gen === this.initGeneration && this.status === 'ready') {
                const freshChats = await this.getRecentChats();
                if (freshChats.length > 0 && gen === this.initGeneration) {
                  this.emitToRenderer('wa:chats-loaded', freshChats);
                }
              }
            }, 8000);
          } else if (this.isOfflineDeliveryActive) {
            if (this.offlineSettleTimer) clearTimeout(this.offlineSettleTimer);
            // Aguarda 1.8s após término da fila offline para os recibos de leitura do celular estabilizarem
            this.offlineSettleTimer = setTimeout(async () => {
              this.offlineSettleTimer = null;
              this.isOfflineDeliveryActive = false;
              if (gen === this.initGeneration && this.status === 'ready') {
                const freshChats = await this.getRecentChats();
                if (freshChats.length > 0 && gen === this.initGeneration) {
                  this.emitToRenderer('wa:chats-loaded', freshChats);
                }
              }
            }, 1800);
          }
        }
      );
    } catch {
      // Function already exposed on page
    }

    try {
      await this.client.pupPage.evaluate(() => {
        const w = window as any;
        if (typeof w.__waUnreadObserverCleanup === 'function') {
          try {
            w.__waUnreadObserverCleanup();
          } catch {}
        }

        const safeReq = (name: string) => {
          try {
            return typeof w.require === 'function' ? w.require(name) : null;
          } catch {
            return null;
          }
        };

        const ChatCol = safeReq('WAWebCollections')?.Chat;
        const Cmd = safeReq('WAWebCmd')?.Cmd;
        const Socket = safeReq('WAWebSocketModel')?.Socket;
        if (!ChatCol) return;

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return val;
          if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return s;
          }
          return '';
        };

        const getProp = (obj: any, key: string): any => {
          if (!obj) return undefined;
          if (typeof obj.get === 'function') {
            try {
              const v = obj.get(key);
              if (v !== undefined) return v;
            } catch {}
          }
          if (obj[key] !== undefined) return obj[key];
          if (obj.__x && obj.__x[key] !== undefined) return obj.__x[key];
          if (obj[`__x_${key}`] !== undefined) return obj[`__x_${key}`];
          return undefined;
        };

        const pendingUpdates = new Map<
          string,
          { chatId: string; unreadCount: number; isMarkedUnread: boolean; hasMention: boolean }
        >();
        let flushTimer: any = null;

        const flushUpdates = () => {
          flushTimer = null;
          if (pendingUpdates.size === 0) return;
          const batch = Array.from(pendingUpdates.values());
          pendingUpdates.clear();
          try {
            if (typeof w.onWaChatUnreadUpdate === 'function') {
              w.onWaChatUnreadUpdate(batch);
            }
          } catch {}
        };

        const onChatUnreadChange = (chat: any) => {
          try {
            if (!chat || chat.archive) return;
            const chatId = serializeId(chat.id);
            if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@newsletter')) return;

            const rawUnreadVal = Number(getProp(chat, 'unreadCount') ?? chat.unreadCount ?? 0);
            const rawUnread = Number.isFinite(rawUnreadVal) ? rawUnreadVal : 0;
            if (rawUnread === 0 && chat.markedAsUnread) {
              try {
                chat.markedAsUnread = false;
              } catch {}
            }

            const isMarkedUnread = rawUnread < 0;
            let validatedUnread = isMarkedUnread ? -1 : (rawUnread > 0 ? rawUnread : 0);

            if (!isMarkedUnread && validatedUnread > 0) {
              const msgs: any[] = (chat.msgs?.getModelsArray?.() || []).filter(
                (m: any) =>
                  !m.isNotification &&
                  m.type !== 'e2e_notification' &&
                  m.type !== 'gp2' &&
                  m.type !== 'notification_template' &&
                  m.type !== 'poll_update' &&
                  m.type !== 'reaction'
              );
              let lastFromMeIdx = -1;
              for (let mi = msgs.length - 1; mi >= 0; mi--) {
                if (msgs[mi]?.id?.fromMe) {
                  lastFromMeIdx = mi;
                  break;
                }
              }
              if (lastFromMeIdx !== -1) {
                let incomingAfterMyLastMsg = 0;
                for (let mi = lastFromMeIdx + 1; mi < msgs.length; mi++) {
                  if (!msgs[mi]?.id?.fromMe) incomingAfterMyLastMsg++;
                }
                if (incomingAfterMyLastMsg < validatedUnread) {
                  validatedUnread = incomingAfterMyLastMsg;
                }
              }
            }

            const isGroup = Boolean(
              chat.groupMetadata || chat.id?.server === 'g.us' || chatId.endsWith('@g.us')
            );
            const hasMention = Boolean(
              isGroup &&
                validatedUnread > 0 &&
                (chat.hasUnreadMention || Number(chat.unreadMentionCount || 0) > 0)
            );

            pendingUpdates.set(chatId, {
              chatId,
              unreadCount: validatedUnread,
              isMarkedUnread,
              hasMention,
            });

            if (flushTimer) clearTimeout(flushTimer);
            flushTimer = setTimeout(flushUpdates, 250);
          } catch {}
        };

        const reportOfflineState = () => {
          try {
            const handler =
              safeReq('WAWebOfflineHandler')?.OfflineMessageHandler ||
              w.AuthStore?.OfflineMessageHandler;
            let progress: number | null = null;
            let inProgress = false;
            if (handler) {
              if (typeof handler.getOfflineDeliveryProgress === 'function') {
                const p = Number(handler.getOfflineDeliveryProgress());
                if (!Number.isNaN(p) && p >= 0 && p <= 100) {
                  progress = Math.round(p);
                  if (progress < 100) inProgress = true;
                }
              }
              if (
                typeof handler.isResumeOnSocketDisconnectInProgress === 'function' &&
                handler.isResumeOnSocketDisconnectInProgress()
              ) {
                inProgress = true;
              }
              if (
                typeof handler.isOfflineDeliveryComplete === 'function' &&
                handler.isOfflineDeliveryComplete() === false
              ) {
                inProgress = true;
              }
            }
            if (typeof w.onWaOfflineDeliveryProgress === 'function') {
              w.onWaOfflineDeliveryProgress({ progress, inProgress });
            }
          } catch {}
        };

        ChatCol.on('change:unreadCount', onChatUnreadChange);
        ChatCol.on('change:markedUnread', onChatUnreadChange);
        if (Cmd?.on) {
          Cmd.on('offline_progress_update_from_bridge', reportOfflineState);
        }
        if (Socket?.on) {
          Socket.on('change:state', reportOfflineState);
        }

        w.__waUnreadObserverCleanup = () => {
          try {
            if (flushTimer) {
              clearTimeout(flushTimer);
              flushTimer = null;
            }
            ChatCol.off?.('change:unreadCount', onChatUnreadChange);
            ChatCol.off?.('change:markedUnread', onChatUnreadChange);
            Cmd?.off?.('offline_progress_update_from_bridge', reportOfflineState);
            Socket?.off?.('change:state', reportOfflineState);
          } catch {}
        };
      });
    } catch (err) {
      console.error('[WhatsAppService] Failed to setup unread sync observer:', err);
    }
  }

  public async setupPresenceObserver(): Promise<void> {
    if (!this.client?.pupPage) return;

    try {
      await this.client.pupPage.exposeFunction(
        'onWaChatPresenceSnapshot',
        (
          presenceByChat: Record<
            string,
            Array<{ id: string; name?: string; state: 'typing' | 'recording' }>
          >
        ) => {
          logPresenceDebug(`Snapshot emitido: ${JSON.stringify(presenceByChat)}`);
          this.emitToRenderer('wa:chat-presence', presenceByChat);
        }
      );
    } catch {
      // Function already exposed on page
    }

    try {
      await this.client.pupPage.exposeFunction('onWaPresenceDebugLog', (msg: string) => {
        logPresenceDebug(msg);
      });
    } catch {
      // Function already exposed on page
    }

    try {
      await this.client.pupPage.evaluate(() => {
        const w = window as any;
        const debugLog = (m: string) => {
          try {
            w.onWaPresenceDebugLog?.(m);
          } catch {}
        };

        if (typeof w.require !== 'function') {
          debugLog('setupPresenceObserver abortado: w.require não é função');
          return;
        }

        w.__waPresenceObserverVersion = 5;

        // 1. Garante que a janela headless do Chromium seja sempre vista como visível e focada pelo WhatsApp Web
        try {
          document.hasFocus = () => true;
          Object.defineProperty(document, 'hidden', {
            get: () => false,
            configurable: true,
          });
          Object.defineProperty(document, 'visibilityState', {
            get: () => 'visible',
            configurable: true,
          });
        } catch {}

        if (w.__waPresenceInterval) {
          clearInterval(w.__waPresenceInterval);
          w.__waPresenceInterval = null;
        }
        if (w.__waPresenceResubInterval) {
          clearInterval(w.__waPresenceResubInterval);
          w.__waPresenceResubInterval = null;
        }

        const safeReq = (name: string) => {
          try {
            return w.require(name);
          } catch {
            return null;
          }
        };

        const collections = safeReq('WAWebCollections');
        if (!collections) {
          debugLog('setupPresenceObserver abortado: WAWebCollections indisponível');
          return;
        }

        const PresenceCol = collections.Presence || safeReq('WAWebPresenceCollection')?.PresenceCollection;
        const ChatCol = collections.Chat;
        const ContactCol = collections.Contact;
        const MsgCol = collections.Msg;
        const widFactory = safeReq('WAWebWidFactory');
        const ContactGetters = safeReq('WAWebContactGetters');
        const lidUtils = safeReq('WAWebLidMigrationUtils');
        const apiContact = safeReq('WAWebApiContact');
        const stateUtils = safeReq('WAWebStateUtils');
        const presenceChatAction = safeReq('WAWebPresenceChatAction');
        const streamMod = safeReq('WAWebStreamModel');

        const unproxy = (obj: any): any => {
          if (!obj || typeof obj !== 'object') return obj;
          try {
            return stateUtils?.unproxy ? stateUtils.unproxy(obj) : obj;
          } catch {
            return obj;
          }
        };

        // 2. Mantém a sessão online/available no servidor do WhatsApp para receber pacotes <chatstate>
        const ensureClientAvailable = () => {
          try {
            if (presenceChatAction) {
              if (
                typeof presenceChatAction.sendPresenceUnavailable === 'function' &&
                !presenceChatAction.sendPresenceUnavailable._noopPatched
              ) {
                const nop = () => Promise.resolve();
                (nop as any)._noopPatched = true;
                presenceChatAction.sendPresenceUnavailable = nop;
              }
              if (typeof presenceChatAction.sendPresenceAvailable === 'function') {
                presenceChatAction.sendPresenceAvailable().catch?.(() => {});
              }
            }
          } catch {}
          try {
            const contactPresBridge = safeReq('WAWebContactPresenceBridge');
            if (typeof contactPresBridge?.setPresenceAvailable === 'function') {
              contactPresBridge.setPresenceAvailable()?.catch?.(() => {});
            }
          } catch {}
          try {
            const Stream = streamMod?.Stream;
            if (Stream) {
              if (typeof Stream.markUnavailable === 'function' && !Stream.markUnavailable._noopPatched) {
                const nop = () => {};
                (nop as any)._noopPatched = true;
                Stream.markUnavailable = nop;
              }
              try {
                Stream.available = true;
                Stream.uiActive = true;
              } catch {}
              Stream.markAvailable?.();
            }
          } catch {}
        };
        ensureClientAvailable();

        const normalizeWidStr = (raw: string): string => {
          if (!raw) return '';
          let s = raw.trim();
          if (s.endsWith('@s.whatsapp.net')) {
            s = s.slice(0, -'@s.whatsapp.net'.length) + '@c.us';
          }
          if (s.includes(':') && (s.endsWith('@c.us') || s.endsWith('@lid'))) {
            const atIdx = s.lastIndexOf('@');
            if (atIdx > 0) {
              const userPart = s.slice(0, atIdx).split(':')[0];
              const serverPart = s.slice(atIdx + 1);
              if (userPart && serverPart) {
                s = `${userPart}@${serverPart}`;
              }
            }
          }
          return s;
        };

        const serializeId = (val: any): string => {
          if (!val) return '';
          if (typeof val === 'string') return normalizeWidStr(val);
          if (typeof val._serialized === 'string' && val._serialized) {
            return normalizeWidStr(val._serialized);
          }
          if (val.id && typeof val.id === 'object' && typeof val.id._serialized === 'string') {
            return normalizeWidStr(val.id._serialized);
          }
          if (typeof val.toString === 'function') {
            const s = val.toString();
            if (s && s !== '[object Object]') return normalizeWidStr(s);
          }
          if (typeof val.user === 'string' && typeof val.server === 'string') {
            return normalizeWidStr(`${val.user}@${val.server}`);
          }
          return '';
        };

        const classifyState = (val: any): 'typing' | 'recording' | 'paused' | '' => {
          if (!val || typeof val !== 'string') return '';
          const low = val.trim().toLowerCase();
          if (low === 'recording' || low === 'recording_audio' || low === 'audio') {
            return 'recording';
          }
          if (low === 'typing' || low === 'composing') {
            return 'typing';
          }
          if (
            low === 'paused' ||
            low === 'idle' ||
            low === 'available' ||
            low === 'unavailable'
          ) {
            return 'paused';
          }
          return '';
        };

        const getBrPhoneKey = (val: string): string => {
          const d = (val || '').split('@')[0].replace(/\D/g, '');
          if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
            return `br:${d.slice(0, 4)}${d.slice(-8)}`;
          }
          return '';
        };

        const isPhoneLikeStr = (val: any): boolean => {
          if (!val || typeof val !== 'string') return true;
          const trimmed = val.replace(/^~/, '').trim();
          if (!trimmed) return true;
          if (trimmed.startsWith('+')) return true;
          if (
            trimmed.endsWith('@c.us') ||
            trimmed.endsWith('@lid') ||
            trimmed.endsWith('@g.us')
          ) {
            return true;
          }
          const digits = trimmed.replace(/\D/g, '');
          const letters = trimmed.replace(/[^a-zA-Z\u00C0-\u00FF]/g, '');
          return digits.length >= 8 && letters.length === 0;
        };

        const formatPhone = (num: string): string => {
          if (!num) return '';
          const digits = num.replace(/\D/g, '');
          if (digits.length === 13 && digits.startsWith('55')) {
            return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`;
          }
          if (digits.length === 12 && digits.startsWith('55')) {
            return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 8)}-${digits.slice(8)}`;
          }
          return digits ? `+${digits}` : num;
        };

        const myIds = new Set<string>();
        const refreshMyIds = () => {
          try {
            const mePrefs = safeReq('WAWebUserPrefsMeUser') || {};
            const connMod = safeReq('WAWebConnModel') || {};
            const addMe = (val: any) => {
              const sid = serializeId(val);
              if (sid) {
                myIds.add(sid);
                const u = sid.split('@')[0];
                if (u) myIds.add(u);
              }
            };
            addMe(mePrefs.getMaybeMePnUser?.());
            addMe(mePrefs.getMaybeMeLidUser?.());
            addMe(mePrefs.getMeUser?.());
            addMe(connMod.Conn?.wid);
          } catch {}
        };
        refreshMyIds();

        const resolveParticipantName = (rawParticipant: any, fallbackChat?: any): string => {
          const partId = serializeId(rawParticipant);
          const candidates: any[] = [];
          const addContact = (c: any) => {
            if (!c) return;
            const uc = unproxy(c);
            if (c && !candidates.includes(c)) candidates.push(c);
            if (uc && uc !== c && !candidates.includes(uc)) candidates.push(uc);
          };

          if (rawParticipant && typeof rawParticipant === 'object') {
            try {
              addContact(ContactCol?.get?.(rawParticipant));
            } catch {}
          }
          if (partId) {
            try {
              addContact(ContactCol?.get?.(partId));
            } catch {}
          }

          let pnWidStr = '';
          if (lidUtils?.toPn) {
            try {
              const widObj =
                rawParticipant && typeof rawParticipant === 'object'
                  ? rawParticipant
                  : partId && widFactory?.createWid
                  ? widFactory.createWid(partId)
                  : null;
              if (widObj) {
                const pnWid = lidUtils.toPn(widObj);
                if (pnWid) {
                  pnWidStr = serializeId(pnWid);
                  try {
                    addContact(ContactCol?.get?.(pnWid));
                  } catch {}
                  if (pnWidStr) {
                    try {
                      addContact(ContactCol?.get?.(pnWidStr));
                    } catch {}
                  }
                }
              }
            } catch {}
          }

          if (ContactCol?.getModelsArray) {
            for (const cm of ContactCol.getModelsArray()) {
              const ucm = unproxy(cm);
              const cid = serializeId(cm?.id) || serializeId(ucm?.id);
              const clid = serializeId(cm?.lid) || serializeId(ucm?.lid);
              const cpn = serializeId(cm?.phoneNumber) || serializeId(ucm?.phoneNumber);
              if (
                (partId && (cid === partId || clid === partId || cpn === partId)) ||
                (pnWidStr && (cid === pnWidStr || clid === pnWidStr || cpn === pnWidStr))
              ) {
                addContact(cm);
                if (cpn && !pnWidStr) pnWidStr = cpn;
              }
            }
          }

          for (const cc of [...candidates]) {
            const cPn = serializeId(cc?.phoneNumber);
            if (cPn) {
              if (!pnWidStr) pnWidStr = cPn;
              try {
                addContact(ContactCol?.get?.(cPn));
              } catch {}
            }
          }

          const brKey = getBrPhoneKey(pnWidStr || partId);
          if (brKey && ContactCol?.getModelsArray) {
            for (const c of ContactCol.getModelsArray()) {
              const cid = serializeId(c?.id);
              const cpn = serializeId(c?.phoneNumber);
              if (getBrPhoneKey(cid) === brKey || (cpn && getBrPhoneKey(cpn) === brKey)) {
                addContact(c);
              }
            }
          }

          for (const c of candidates) {
            const nameProps = [
              ContactGetters?.getName ? (() => { try { return ContactGetters.getName(c); } catch { return ''; } })() : '',
              c?.name,
              c?.shortName,
              c?.displayName,
              c?.attributes?.name,
              c?.attributes?.shortName,
              c?.__x_name,
              c?._data?.name,
              c?.verifiedName,
            ];
            for (const np of nameProps) {
              if (typeof np === 'string') {
                const clean = np.replace(/^~/, '').trim();
                if (clean && !isPhoneLikeStr(clean)) {
                  return clean;
                }
              }
            }
          }

          for (const c of candidates) {
            const pushProps = [
              ContactGetters?.getPushname ? (() => { try { return ContactGetters.getPushname(c); } catch { return ''; } })() : '',
              c?.pushname,
              c?.notifyName,
              c?.attributes?.pushname,
              c?.__x_pushname,
              c?._data?.pushname,
            ];
            for (const pp of pushProps) {
              if (typeof pp === 'string') {
                const clean = pp.replace(/^~/, '').trim();
                if (clean && !isPhoneLikeStr(clean)) {
                  return clean;
                }
              }
            }
          }

          if (fallbackChat) {
            const uChat = unproxy(fallbackChat);
            const isGrp = Boolean(
              fallbackChat.isGroup ||
                uChat?.isGroup ||
                fallbackChat.groupMetadata ||
                uChat?.groupMetadata ||
                serializeId(fallbackChat.id).endsWith('@g.us')
            );
            if (!isGrp) {
              const chatTitle = String(
                fallbackChat.formattedTitle ||
                  uChat?.formattedTitle ||
                  fallbackChat.name ||
                  uChat?.name ||
                  ''
              )
                .replace(/^~/, '')
                .trim();
              if (chatTitle && !isPhoneLikeStr(chatTitle)) {
                return chatTitle;
              }
            }
          }

          const rawPhone = (pnWidStr || partId).split('@')[0];
          return formatPhone(rawPhone) || rawPhone || 'Contato';
        };

        if (!w.__waPresenceActiveSince) {
          w.__waPresenceActiveSince = new Map<string, number>();
        }
        const activeSinceMap: Map<string, number> = w.__waPresenceActiveSince;

        // Mapa de eventos capturados diretamente de handlers de protocolo/stanza
        if (!w.__waDirectChatStates) {
          w.__waDirectChatStates = new Map<
            string,
            { chatId: string; partId: string; rawType: 'composing' | 'recording'; ts: number }
          >();
        }
        const directChatStates: Map<
          string,
          { chatId: string; partId: string; rawType: 'composing' | 'recording'; ts: number }
        > = w.__waDirectChatStates;

        const extractCsType = (obj: any): string => {
          if (!obj) return '';
          if (typeof obj === 'string') return obj.toLowerCase();
          const u = unproxy(obj);
          const candidates = [
            obj.type,
            u?.type,
            obj.__x_type,
            u?.__x_type,
            typeof obj.get === 'function' ? (() => { try { return obj.get('type'); } catch { return undefined; } })() : undefined,
            typeof u?.get === 'function' ? (() => { try { return u.get('type'); } catch { return undefined; } })() : undefined,
            obj.attributes?.type,
            u?.attributes?.type,
            obj._data?.type,
            u?._data?.type,
            obj.chatstate?.type,
            u?.chatstate?.type,
            obj.chatstate?.__x_type,
            u?.chatstate?.__x_type,
            typeof obj.chatstate === 'string' ? obj.chatstate : undefined,
            typeof u?.chatstate === 'string' ? u.chatstate : undefined,
          ];
          for (const val of candidates) {
            if (typeof val === 'string' && val.trim()) {
              return val.trim().toLowerCase();
            }
          }
          return '';
        };

        let lastSnapshotJson = '';
        let emitScheduled = false;

        const collectPresenceSnapshot = () => {
          emitScheduled = false;
          try {
            refreshMyIds();
            const now = Date.now();
            const snapshot: Record<
              string,
              Array<{ id: string; name?: string; state: 'typing' | 'recording' }>
            > = {};

            // Constrói mapa bidirecional @lid <-> @c.us a partir de ContactCol e ChatCol (incluindo accountLid e presence.id)
            const aliasMap = new Map<string, Set<string>>();
            const linkIds = (idA: string, idB: string) => {
              if (!idA || !idB || idA === idB) return;
              if (!aliasMap.has(idA)) aliasMap.set(idA, new Set());
              if (!aliasMap.has(idB)) aliasMap.set(idB, new Set());
              aliasMap.get(idA)!.add(idB);
              aliasMap.get(idB)!.add(idA);
            };

            if (ContactCol?.getModelsArray) {
              for (const cm of ContactCol.getModelsArray()) {
                const ucm = unproxy(cm);
                const cid = serializeId(cm?.id) || serializeId(ucm?.id);
                const clid = serializeId(cm?.lid) || serializeId(ucm?.lid);
                const cpn = serializeId(cm?.phoneNumber) || serializeId(ucm?.phoneNumber);
                if (cid && clid) linkIds(cid, clid);
                if (cid && cpn) linkIds(cid, cpn);
                if (clid && cpn) linkIds(clid, cpn);
              }
            }

            const allChats: any[] = ChatCol?.getModelsArray ? ChatCol.getModelsArray() : [];
            for (const c of allChats) {
              const uc = unproxy(c);
              const cid = serializeId(c?.id) || serializeId(uc?.id);
              if (cid && !cid.endsWith('@g.us')) {
                const accLid = serializeId(c?.accountLid) || serializeId(uc?.accountLid);
                const presId = serializeId(c?.presence?.id) || serializeId(uc?.presence?.id);
                if (accLid) linkIds(cid, accLid);
                if (presId) linkIds(cid, presId);
                if (accLid && presId) linkIds(accLid, presId);

                const contact = c?.contact || uc?.contact;
                const uContact = unproxy(contact);
                const clid = serializeId(contact?.lid) || serializeId(uContact?.lid);
                const cpn = serializeId(contact?.phoneNumber) || serializeId(uContact?.phoneNumber);
                const ccid = serializeId(contact?.id) || serializeId(uContact?.id);
                if (clid) linkIds(cid, clid);
                if (cpn) linkIds(cid, cpn);
                if (ccid) linkIds(cid, ccid);
              }
            }

            const presenceModels = new Set<any>();
            if (PresenceCol?.getModelsArray) {
              for (const p of PresenceCol.getModelsArray()) {
                if (p) {
                  presenceModels.add(p);
                  const up = unproxy(p);
                  if (up && up !== p) presenceModels.add(up);
                }
              }
            }
            for (const c of allChats) {
              const uc = unproxy(c);
              if (c?.presence) {
                presenceModels.add(c.presence);
                const up = unproxy(c.presence);
                if (up && up !== c.presence) presenceModels.add(up);
              }
              if (uc?.presence) {
                presenceModels.add(uc.presence);
                const up2 = unproxy(uc.presence);
                if (up2 && up2 !== uc.presence) presenceModels.add(up2);
              }
            }

            const activeKeysThisPass = new Set<string>();

            // Agrupa entradas ativas por rawPresId
            const activeByPresId = new Map<
              string,
              Array<{ partId: string; rawPartObj: any; stateType: 'typing' | 'recording' }>
            >();

            const addActiveEntry = (
              rawPresId: string,
              partId: string,
              rawPartObj: any,
              rawType: 'composing' | 'recording'
            ) => {
              const stateKey = `${rawPresId}::${partId}::${rawType}`;
              activeKeysThisPass.add(stateKey);
              if (!activeSinceMap.has(stateKey)) {
                activeSinceMap.set(stateKey, now);
                debugLog(`Novo estado ativo detectado: chat=${rawPresId} part=${partId} type=${rawType}`);
              }
              const startedAt = activeSinceMap.get(stateKey) || now;
              if (now - startedAt <= 25000) {
                if (!activeByPresId.has(rawPresId)) {
                  activeByPresId.set(rawPresId, []);
                }
                activeByPresId.get(rawPresId)!.push({
                  partId,
                  rawPartObj,
                  stateType: rawType === 'recording' ? 'recording' : 'typing',
                });
              }
            };

            for (const pres of presenceModels) {
              const uPres = unproxy(pres);
              const rawPresId = serializeId(pres?.id) || serializeId(uPres?.id);
              if (
                !rawPresId ||
                rawPresId === 'status@broadcast' ||
                rawPresId.endsWith('@newsletter')
              ) {
                continue;
              }

              const csCollection = pres.chatstates || uPres?.chatstates;
              const uCsCol = unproxy(csCollection);
              let statesList: any[] = [];
              if (csCollection) {
                if (typeof csCollection.getModelsArray === 'function') {
                  statesList = [...csCollection.getModelsArray()];
                } else if (typeof uCsCol?.getModelsArray === 'function') {
                  statesList = [...uCsCol.getModelsArray()];
                } else if (Array.isArray(csCollection._models)) {
                  statesList = [...csCollection._models];
                } else if (Array.isArray(uCsCol?._models)) {
                  statesList = [...uCsCol._models];
                } else if (Array.isArray(csCollection.models)) {
                  statesList = [...csCollection.models];
                } else if (Array.isArray(csCollection)) {
                  statesList = [...csCollection];
                }
              }

              // Em conversas 1:1, o WhatsApp Web armazena o estado em pres.chatstate (singular)
              const singleCs = pres.chatstate || uPres?.chatstate;
              if (singleCs && !statesList.includes(singleCs)) {
                statesList.push(singleCs);
              }

              for (const cs of statesList) {
                if (!cs) continue;
                const uCs = unproxy(cs);
                const rawType = extractCsType(cs);
                const kind = classifyState(rawType);
                const csPartId = serializeId(cs.id) || serializeId(uCs?.id) || rawPresId;
                if (kind === 'typing' || kind === 'recording') {
                  addActiveEntry(
                    rawPresId,
                    csPartId,
                    cs.id || uCs?.id || rawPresId,
                    kind === 'recording' ? 'recording' : 'composing'
                  );
                } else if (kind === 'paused') {
                  directChatStates.delete(`${rawPresId}::${csPartId}`);
                }
              }

              // Em grupos, WAWebPresenceModel também mantém typingUserIds e recordingUserIds
              const typingIds = pres.typingUserIds || uPres?.typingUserIds;
              if (Array.isArray(typingIds)) {
                for (const uid of typingIds) {
                  const pId = serializeId(uid);
                  if (pId) addActiveEntry(rawPresId, pId, uid, 'composing');
                }
              }
              const recordingIds = pres.recordingUserIds || uPres?.recordingUserIds;
              if (Array.isArray(recordingIds)) {
                for (const uid of recordingIds) {
                  const pId = serializeId(uid);
                  if (pId) addActiveEntry(rawPresId, pId, uid, 'recording');
                }
              }

              // Também verifica se o próprio modelo Presence expõe o chatstate diretamente
              const directKind = classifyState(extractCsType(pres));
              if (directKind === 'typing' || directKind === 'recording') {
                addActiveEntry(
                  rawPresId,
                  rawPresId,
                  pres.id || rawPresId,
                  directKind === 'recording' ? 'recording' : 'composing'
                );
              }
            }

            // Mescla entradas capturadas diretamente pelos hooks de módulos/stanzas
            for (const [dKey, entry] of Array.from(directChatStates.entries())) {
              if (now - entry.ts > 20000) {
                directChatStates.delete(dKey);
                continue;
              }
              addActiveEntry(entry.chatId, entry.partId, entry.partId, entry.rawType);
            }

            for (const [rawPresId, activeEntries] of Array.from(activeByPresId.entries())) {
              if (activeEntries.length === 0) continue;

              const targetChatIds = new Set<string>([rawPresId]);
              let matchedChat = ChatCol?.get?.(rawPresId) || null;

              if (!rawPresId.endsWith('@g.us')) {
                const visitedAliases = new Set<string>();
                // Expande aliases conhecidos (@lid <-> @c.us)
                const expandAliases = (seedId: string) => {
                  if (!seedId || visitedAliases.has(seedId)) return;
                  visitedAliases.add(seedId);
                  const directAliases = aliasMap.get(seedId);
                  if (directAliases) {
                    for (const al of Array.from(directAliases)) {
                      targetChatIds.add(al);
                      if (!matchedChat) matchedChat = ChatCol?.get?.(al) || null;
                      expandAliases(al);
                    }
                  }
                };
                expandAliases(rawPresId);

                try {
                  const widObj = widFactory?.createWid?.(rawPresId);
                  if (widObj) {
                    if (typeof ChatCol?.getChatByAccountLid === 'function') {
                      try {
                        const byLid = ChatCol.getChatByAccountLid(widObj);
                        if (byLid) {
                          if (!matchedChat) matchedChat = byLid;
                          const byLidId =
                            serializeId(byLid.id) || serializeId(unproxy(byLid)?.id);
                          if (byLidId) {
                            targetChatIds.add(byLidId);
                            expandAliases(byLidId);
                          }
                        }
                      } catch {}
                    }

                    const pnWid = lidUtils?.toPn?.(widObj);
                    const pnStr = serializeId(pnWid);
                    if (pnStr) {
                      targetChatIds.add(pnStr);
                      expandAliases(pnStr);
                      if (!matchedChat) matchedChat = ChatCol?.get?.(pnStr) || null;
                    }
                    const lidWid = lidUtils?.toLid?.(widObj);
                    const lidStr = serializeId(lidWid);
                    if (lidStr) {
                      targetChatIds.add(lidStr);
                      expandAliases(lidStr);
                      if (!matchedChat) matchedChat = ChatCol?.get?.(lidStr) || null;
                    }
                    const altWid = apiContact?.getAlternateUserWid?.(widObj);
                    const altStr = serializeId(altWid);
                    if (altStr) {
                      targetChatIds.add(altStr);
                      expandAliases(altStr);
                      if (!matchedChat) matchedChat = ChatCol?.get?.(altStr) || null;
                    }
                  }
                } catch {}

                const brKey = getBrPhoneKey(
                  Array.from(targetChatIds).find((id) => id.endsWith('@c.us')) || rawPresId
                );
                if (brKey) {
                  for (const c of allChats) {
                    const cid = serializeId(c?.id);
                    const cpn = serializeId(c?.contact?.phoneNumber);
                    if (
                      cid &&
                      (getBrPhoneKey(cid) === brKey || (cpn && getBrPhoneKey(cpn) === brKey))
                    ) {
                      targetChatIds.add(cid);
                      expandAliases(cid);
                      if (!matchedChat) matchedChat = c;
                    }
                  }
                }
              }

              const dedupedParticipants = new Map<
                string,
                { id: string; name?: string; state: 'typing' | 'recording' }
              >();

              for (const { partId: rawPartId, rawPartObj, stateType } of activeEntries) {
                const partUser = rawPartId.split('@')[0];
                if (myIds.has(rawPartId) || (partUser && myIds.has(partUser))) {
                  continue;
                }

                let canonicalPartId = rawPartId;
                if (lidUtils?.toPn) {
                  try {
                    const widObj =
                      rawPartObj && typeof rawPartObj === 'object'
                        ? rawPartObj
                        : widFactory?.createWid?.(rawPartId);
                    const pnWid = widObj ? lidUtils.toPn(widObj) : null;
                    const pnStr = serializeId(pnWid);
                    if (pnStr) canonicalPartId = pnStr;
                  } catch {}
                }
                if (canonicalPartId.endsWith('@lid')) {
                  const aliases = aliasMap.get(canonicalPartId);
                  if (aliases) {
                    const cusAlias = Array.from(aliases).find((a) => a.endsWith('@c.us'));
                    if (cusAlias) canonicalPartId = cusAlias;
                  }
                }

                const dedupKey = getBrPhoneKey(canonicalPartId) || canonicalPartId;
                const resolvedName = resolveParticipantName(rawPartObj || rawPartId, matchedChat);

                const existing = dedupedParticipants.get(dedupKey);
                if (!existing || stateType === 'recording') {
                  dedupedParticipants.set(dedupKey, {
                    id: canonicalPartId,
                    name: resolvedName || existing?.name || undefined,
                    state: stateType,
                  });
                }
              }

              const participantsList = Array.from(dedupedParticipants.values());
              if (participantsList.length > 0) {
                for (const tid of Array.from(targetChatIds)) {
                  snapshot[tid] = participantsList;
                }
              }
            }

            // Limpa chaves que não estão mais ativas
            for (const k of Array.from(activeSinceMap.keys())) {
              if (!activeKeysThisPass.has(k)) {
                activeSinceMap.delete(k);
              }
            }

            const nextJson = JSON.stringify(snapshot);
            if (nextJson !== lastSnapshotJson) {
              lastSnapshotJson = nextJson;
              if (typeof w.onWaChatPresenceSnapshot === 'function') {
                w.onWaChatPresenceSnapshot(snapshot);
              }
            }
          } catch (err: any) {
            debugLog(`Erro em collectPresenceSnapshot: ${err?.message || String(err)}`);
          }
        };

        const scheduleEmit = () => {
          if (emitScheduled) return;
          emitScheduled = true;
          setTimeout(collectPresenceSnapshot, 20);
        };

        const boundObjects = new WeakSet<object>();

        const bindPresenceModel = (rawPres: any) => {
          if (!rawPres || typeof rawPres !== 'object') return;
          const targets = [rawPres];
          const uPres = unproxy(rawPres);
          if (uPres && typeof uPres === 'object' && uPres !== rawPres) {
            targets.push(uPres);
          }

          for (const pres of targets) {
            if (!boundObjects.has(pres)) {
              boundObjects.add(pres);
              if (typeof pres.on === 'function') {
                try {
                  pres.on(
                    'all change change:chatstate change:type change:typingUserIds change:recordingUserIds',
                    () => {
                      scheduleEmit();
                    }
                  );
                } catch {}
              }
            }

            // Binda o modelo singular pres.chatstate (usado em conversas 1:1)
            const csSingles = [pres.chatstate, unproxy(pres.chatstate)].filter(
              (x) => x && typeof x === 'object'
            );
            for (const csSingle of csSingles) {
              if (!boundObjects.has(csSingle)) {
                boundObjects.add(csSingle);
                if (typeof csSingle.on === 'function') {
                  try {
                    csSingle.on('all change change:type', () => {
                      try {
                        const rawPresId = serializeId(pres.id);
                        const csPartId = serializeId(csSingle?.id) || rawPresId;
                        const kind = classifyState(extractCsType(csSingle));
                        if (rawPresId && (kind === 'typing' || kind === 'recording')) {
                          const normRaw: 'composing' | 'recording' =
                            kind === 'recording' ? 'recording' : 'composing';
                          activeSinceMap.set(`${rawPresId}::${csPartId}::${normRaw}`, Date.now());
                          directChatStates.set(`${rawPresId}::${csPartId}`, {
                            chatId: rawPresId,
                            partId: csPartId,
                            rawType: normRaw,
                            ts: Date.now(),
                          });
                        } else if (rawPresId && kind === 'paused') {
                          directChatStates.delete(`${rawPresId}::${csPartId}`);
                        }
                      } catch {}
                      scheduleEmit();
                    });
                  } catch {}
                }
              }
            }

            // Binda a coleção pres.chatstates (usada em grupos)
            const csCols = [pres.chatstates, unproxy(pres.chatstates)].filter(
              (x) => x && typeof x === 'object'
            );
            for (const csCol of csCols) {
              if (!boundObjects.has(csCol)) {
                boundObjects.add(csCol);
                if (typeof csCol.on === 'function') {
                  try {
                    csCol.on('all add remove change change:type reset', (csModel: any) => {
                      try {
                        const rawPresId = serializeId(pres.id);
                        const csPartId = serializeId(csModel?.id) || rawPresId;
                        const kind = classifyState(extractCsType(csModel));
                        if (rawPresId && (kind === 'typing' || kind === 'recording')) {
                          const normRaw: 'composing' | 'recording' =
                            kind === 'recording' ? 'recording' : 'composing';
                          activeSinceMap.set(`${rawPresId}::${csPartId}::${normRaw}`, Date.now());
                          directChatStates.set(`${rawPresId}::${csPartId}`, {
                            chatId: rawPresId,
                            partId: csPartId,
                            rawType: normRaw,
                            ts: Date.now(),
                          });
                        } else if (rawPresId && kind === 'paused') {
                          directChatStates.delete(`${rawPresId}::${csPartId}`);
                        }
                      } catch {}
                      scheduleEmit();
                    });
                  } catch {}
                }
              }
            }
          }
        };

        const ensurePresenceModelInCollection = (widOrStr: any) => {
          if (!widOrStr || !PresenceCol) return null;
          const sid = serializeId(widOrStr);
          if (!sid || sid === 'status@broadcast' || sid.endsWith('@newsletter')) return null;
          try {
            const widObj =
              typeof widOrStr === 'object' && widOrStr._serialized
                ? widOrStr
                : widFactory?.createWid?.(sid) || widOrStr;
            let pm = PresenceCol.get?.(widObj) || PresenceCol.get?.(sid);
            if (!pm && typeof PresenceCol.gadd === 'function' && widObj) {
              pm = PresenceCol.gadd(widObj);
            }
            if (pm) {
              bindPresenceModel(pm);
              try {
                pm.chatActive = true;
                const upm = unproxy(pm);
                if (upm) upm.chatActive = true;
              } catch {}
            }
            return pm;
          } catch {
            return null;
          }
        };

        // 3. Hook direto no pipeline real de <chatstate> do WhatsApp Web:
        //    - WAWebBackendApi.frontendFireAndForget("changePresenceHandler", { id, type, participant })
        //    - WAWebPresenceBridgeApi.PresenceBridgeApi.changePresenceHandler({ id, type, participant })
        //    - WAWebCommsHandleLoggedInStanza.handleLoggedInStanza (stanza.tag === "chatstate")
        if (!w.__waChatStateModulesHookedV5) {
          w.__waChatStateModulesHookedV5 = true;
          try {
            const recordIncomingState = (
              rawChat: any,
              rawParticipant: any,
              rawState: any,
              sourceLabel: string
            ) => {
              const kind = classifyState(rawState);
              if (!kind) return;
              const chatId = serializeId(rawChat);
              if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@newsletter')) {
                return;
              }
              ensurePresenceModelInCollection(chatId);
              const partId = serializeId(rawParticipant) || chatId;
              const dKey = `${chatId}::${partId}`;
              debugLog(`Hook[${sourceLabel}]: chat=${chatId} part=${partId} state=${kind}`);
              if (kind === 'typing' || kind === 'recording') {
                const normType: 'composing' | 'recording' =
                  kind === 'recording' ? 'recording' : 'composing';
                directChatStates.set(dKey, {
                  chatId,
                  partId,
                  rawType: normType,
                  ts: Date.now(),
                });
                activeSinceMap.set(`${chatId}::${partId}::${normType}`, Date.now());
              } else {
                directChatStates.delete(dKey);
              }
              scheduleEmit();
            };

            // 3.1 Hook em WAWebBackendApi.frontendFireAndForget
            const backendApi = safeReq('WAWebBackendApi');
            if (
              backendApi &&
              typeof backendApi.frontendFireAndForget === 'function' &&
              !backendApi.frontendFireAndForget._waPresenceHookedV5
            ) {
              const origFire = backendApi.frontendFireAndForget;
              const wrappedFire = function (this: any, ...args: any[]) {
                try {
                  if (
                    args[0] === 'changePresenceHandler' &&
                    args[1] &&
                    typeof args[1] === 'object'
                  ) {
                    const p = args[1];
                    recordIncomingState(
                      p.id,
                      p.participant || p.id,
                      p.type,
                      'WAWebBackendApi.changePresenceHandler'
                    );
                  }
                } catch {}
                return origFire.apply(this, args);
              };
              Object.assign(wrappedFire, origFire);
              (wrappedFire as any)._waPresenceHookedV5 = true;
              try {
                backendApi.frontendFireAndForget = wrappedFire;
              } catch {}
            }

            // 3.2 Hook em WAWebPresenceBridgeApi.PresenceBridgeApi.changePresenceHandler
            const presBridgeApiMod = safeReq('WAWebPresenceBridgeApi');
            const bridgeTargets = [
              presBridgeApiMod?.PresenceBridgeApi,
              presBridgeApiMod,
            ].filter((x) => x && typeof x === 'object');
            for (const bt of bridgeTargets) {
              if (
                typeof bt.changePresenceHandler === 'function' &&
                !bt.changePresenceHandler._waPresenceHookedV5
              ) {
                const origCh = bt.changePresenceHandler;
                const wrappedCh = function (this: any, ...args: any[]) {
                  try {
                    const p = args[0];
                    if (p && typeof p === 'object' && p.id) {
                      recordIncomingState(
                        p.id,
                        p.participant || p.id,
                        p.type,
                        'PresenceBridgeApi.changePresenceHandler'
                      );
                    }
                  } catch {}
                  return origCh.apply(this, args);
                };
                Object.assign(wrappedCh, origCh);
                (wrappedCh as any)._waPresenceHookedV5 = true;
                try {
                  bt.changePresenceHandler = wrappedCh;
                } catch {}
              }
            }

            // 3.3 Hook em WAWebCommsHandleLoggedInStanza.handleLoggedInStanza para capturar a stanza <chatstate> bruta
            const stanzaMod = safeReq('WAWebCommsHandleLoggedInStanza');
            if (
              stanzaMod &&
              typeof stanzaMod.handleLoggedInStanza === 'function' &&
              !stanzaMod.handleLoggedInStanza._waPresenceHookedV5
            ) {
              const origStanza = stanzaMod.handleLoggedInStanza;
              const wrappedStanza = function (this: any, ...args: any[]) {
                try {
                  const stanza = args[0];
                  if (stanza && stanza.tag === 'chatstate') {
                    const fromId = serializeId(stanza.attrs?.from);
                    const partId = serializeId(stanza.attrs?.participant) || fromId;
                    let stanzaState = '';
                    const children = Array.isArray(stanza.content) ? stanza.content : [];
                    for (const ch of children) {
                      if (!ch || typeof ch !== 'object') continue;
                      if (ch.tag === 'composing') {
                        stanzaState =
                          ch.attrs?.media === 'audio' ? 'recording_audio' : 'typing';
                        break;
                      } else if (ch.tag === 'paused' || ch.tag === 'idle') {
                        stanzaState = 'paused';
                        break;
                      }
                    }
                    if (fromId && stanzaState) {
                      recordIncomingState(
                        fromId,
                        partId,
                        stanzaState,
                        'handleLoggedInStanza.chatstate'
                      );
                    }
                  }
                } catch {}
                return origStanza.apply(this, args);
              };
              Object.assign(wrappedStanza, origStanza);
              (wrappedStanza as any)._waPresenceHookedV5 = true;
              try {
                stanzaMod.handleLoggedInStanza = wrappedStanza;
              } catch {}
            }

            // 3.4 Hook em WAWebPresenceChatAction (markComposing / markRecording / markPaused)
            if (presenceChatAction) {
              for (const fnName of ['markComposing', 'markRecording', 'markPaused'] as const) {
                const origFn = presenceChatAction[fnName];
                if (typeof origFn === 'function' && !origFn._waPresenceHookedV5) {
                  const sType =
                    fnName === 'markRecording'
                      ? 'recording'
                      : fnName === 'markPaused'
                      ? 'paused'
                      : 'typing';
                  const wrappedFn = function (this: any, ...args: any[]) {
                    try {
                      const cId = serializeId(args[0]);
                      const pId = serializeId(args[1]) || cId;
                      if (cId) {
                        recordIncomingState(
                          cId,
                          pId,
                          sType,
                          `WAWebPresenceChatAction.${fnName}`
                        );
                      }
                    } catch {}
                    return origFn.apply(this, args);
                  };
                  Object.assign(wrappedFn, origFn);
                  (wrappedFn as any)._waPresenceHookedV5 = true;
                  try {
                    presenceChatAction[fnName] = wrappedFn;
                  } catch {}
                }
              }
            }

            debugLog('Hooks V5 de presença instalados com sucesso');
          } catch (hookErr: any) {
            debugLog(`Erro ao instalar hooks V5: ${hookErr?.message || String(hookErr)}`);
          }
        }

        if (PresenceCol) {
          const uPresCol = unproxy(PresenceCol);
          for (const col of [PresenceCol, uPresCol]) {
            if (!col) continue;
            if (typeof col.getModelsArray === 'function') {
              for (const p of col.getModelsArray()) {
                bindPresenceModel(p);
              }
            }
            if (typeof col.on === 'function' && !boundObjects.has(col)) {
              boundObjects.add(col);
              try {
                col.on('all add change remove', (p: any) => {
                  bindPresenceModel(p);
                  scheduleEmit();
                });
              } catch {}
            }
          }
        }

        if (ChatCol?.getModelsArray) {
          for (const c of ChatCol.getModelsArray()) {
            if (c?.presence) bindPresenceModel(c.presence);
            const uc = unproxy(c);
            if (uc?.presence) bindPresenceModel(uc.presence);
          }
        }

        if (MsgCol && typeof MsgCol.on === 'function' && !w.__waPresenceMsgBound) {
          w.__waPresenceMsgBound = true;
          try {
            MsgCol.on('add', (msg: any) => {
              if (!msg || msg.id?.fromMe) return;
              try {
                const fromChat = serializeId(msg.from) || serializeId(msg.id?.remote);
                const authorId = serializeId(msg.author) || fromChat;
                if (fromChat) {
                  directChatStates.delete(`${fromChat}::${authorId}`);
                  directChatStates.delete(`${fromChat}::${fromChat}`);
                }
              } catch {}
              scheduleEmit();
            });
          } catch {}
        }

        if (!w.__waTrackedPresenceChatIds) {
          w.__waTrackedPresenceChatIds = new Set<string>();
        }
        if (!w.__waPresenceSubTimestampByWid) {
          w.__waPresenceSubTimestampByWid = new Map<string, number>();
        }
        const subTimestampByWid: Map<string, number> = w.__waPresenceSubTimestampByWid;

        const subscribeWidPresence = (widOrStr: any) => {
          if (!widOrStr) return;
          const sid = serializeId(widOrStr);
          if (!sid || sid === 'status@broadcast' || sid.endsWith('@newsletter')) return;
          const wid =
            typeof widOrStr === 'object' && widOrStr._serialized
              ? widOrStr
              : widFactory?.createWid?.(sid) || widOrStr;
          if (!wid) return;

          // Garante que o modelo exista em PresenceCollection e esteja bindado
          const pm = ensurePresenceModelInCollection(wid);

          const isGroup = sid.endsWith('@g.us');
          const isLid = sid.endsWith('@lid');
          const isPn = sid.endsWith('@c.us');

          // Se for @c.us, descobre e garante o modelo para o @lid correspondente (pois o WhatsApp Web processa presença 1:1 pelo LID)
          if (isPn) {
            let foundLidStr = '';
            const chatModel = ChatCol?.get?.(wid) || ChatCol?.get?.(sid);
            const uChatModel = unproxy(chatModel);
            const chatAccLid =
              serializeId(chatModel?.accountLid) ||
              serializeId(uChatModel?.accountLid) ||
              serializeId(chatModel?.presence?.id) ||
              serializeId(uChatModel?.presence?.id);
            if (chatAccLid && chatAccLid.endsWith('@lid')) {
              foundLidStr = chatAccLid;
            }

            if (!foundLidStr) {
              const directContact =
                chatModel?.contact ||
                uChatModel?.contact ||
                ContactCol?.get?.(wid) ||
                ContactCol?.get?.(sid);
              const uDirect = unproxy(directContact);
              const directLid = serializeId(directContact?.lid) || serializeId(uDirect?.lid);
              if (directLid && directLid.endsWith('@lid')) {
                foundLidStr = directLid;
              }
            }

            if (!foundLidStr && lidUtils?.toLid) {
              try {
                const lRes = lidUtils.toLid(wid);
                if (lRes && typeof lRes.then === 'function') {
                  lRes
                    .then((lw: any) => {
                      const lStr = serializeId(lw);
                      if (lStr && lStr.endsWith('@lid')) {
                        subscribeWidPresence(lw);
                      }
                    })
                    .catch(() => {});
                } else if (lRes) {
                  const lStr = serializeId(lRes);
                  if (lStr && lStr.endsWith('@lid')) foundLidStr = lStr;
                }
              } catch {}
            }

            if (!foundLidStr && apiContact?.getAlternateUserWid) {
              try {
                const aRes = apiContact.getAlternateUserWid(wid);
                const aStr = serializeId(aRes);
                if (aStr && aStr.endsWith('@lid')) foundLidStr = aStr;
              } catch {}
            }

            if (!foundLidStr && ContactCol?.getModelsArray) {
              const num = sid.split('@')[0].replace(/\D/g, '');
              for (const cm of ContactCol.getModelsArray()) {
                const ucm = unproxy(cm);
                const cid = serializeId(cm?.id) || serializeId(ucm?.id);
                const clid = serializeId(cm?.lid) || serializeId(ucm?.lid);
                const cpn = serializeId(cm?.phoneNumber) || serializeId(ucm?.phoneNumber);
                if (clid && clid.endsWith('@lid')) {
                  if (
                    cid === sid ||
                    cpn === sid ||
                    (num && (cid.includes(num) || cpn.includes(num)))
                  ) {
                    foundLidStr = clid;
                    break;
                  }
                }
              }
            }

            if (foundLidStr) {
              subscribeWidPresence(foundLidStr);
            }
            return;
          }

          // Throttling por WID para evitar envios repetidos na rede a cada poucos segundos
          const now = Date.now();
          const lastSub = subTimestampByWid.get(sid) || 0;
          if (now - lastSub < 25000) {
            return;
          }
          subTimestampByWid.set(sid, now);

          const contactPresBridge = safeReq('WAWebContactPresenceBridge');
          if (contactPresBridge) {
            if (isGroup && typeof contactPresBridge.subscribeGroupPresence === 'function') {
              try {
                contactPresBridge.subscribeGroupPresence(wid)?.catch?.(() => {});
              } catch {}
            } else if (isLid && typeof contactPresBridge.subscribeUserPresence === 'function') {
              try {
                contactPresBridge.subscribeUserPresence(wid)?.catch?.(() => {});
              } catch {}
            }
          }

          if (pm) {
            try {
              pm.subscribe?.()?.catch?.(() => {});
              unproxy(pm)?.subscribe?.()?.catch?.(() => {});
            } catch {}
          } else if (PresenceCol) {
            try {
              if (typeof PresenceCol.subscribe === 'function') {
                Promise.resolve(PresenceCol.subscribe(wid))
                  .then((res: any) => {
                    const found = res || PresenceCol.get?.(wid) || PresenceCol.get?.(sid);
                    if (found) bindPresenceModel(found);
                  })
                  .catch(() => {});
              } else if (typeof PresenceCol.find === 'function') {
                Promise.resolve(PresenceCol.find(wid))
                  .then((found: any) => {
                    if (found) bindPresenceModel(found);
                  })
                  .catch(() => {});
              }
            } catch {}
          }
        };

        w.__waSubscribeChatPresence = async (chatIds?: string[]) => {
          ensureClientAvailable();

          const tracked: Set<string> = w.__waTrackedPresenceChatIds;
          if (Array.isArray(chatIds)) {
            for (const id of chatIds) {
              if (id && typeof id === 'string') tracked.add(id);
            }
          }

          const targets = new Set<string>(tracked);
          if (ChatCol?.getModelsArray) {
            const recent = ChatCol.getModelsArray()
              .filter((c: any) => !c.archive && serializeId(c?.id))
              .slice(0, 35);
            for (const c of recent) {
              targets.add(serializeId(c.id));
            }
          }

          for (const cid of Array.from(targets)) {
            if (!cid || cid === 'status@broadcast' || cid.endsWith('@newsletter')) continue;
            try {
              const chat = ChatCol?.get?.(cid);
              const uChat = unproxy(chat);
              for (const ch of [chat, uChat]) {
                if (ch?.presence) {
                  bindPresenceModel(ch.presence);
                  try {
                    ch.presence.chatActive = true;
                    const up = unproxy(ch.presence);
                    if (up) up.chatActive = true;
                  } catch {}
                }
              }

              const wid = chat?.id || uChat?.id || widFactory?.createWid?.(cid);
              if (wid) {
                subscribeWidPresence(wid);
              }
              const accLid = chat?.accountLid || uChat?.accountLid;
              if (accLid) {
                subscribeWidPresence(accLid);
              }
            } catch {}
          }
        };

        w.__waSubscribeChatPresence();
        collectPresenceSnapshot();

        w.__waPresenceInterval = setInterval(collectPresenceSnapshot, 650);
        w.__waPresenceResubInterval = setInterval(() => {
          w.__waSubscribeChatPresence?.();
        }, 25000);
      });
    } catch (err: any) {
      logPresenceDebug(`Exceção em setupPresenceObserver: ${err?.message || String(err)}`);
      console.warn('[WhatsAppService] Error setting up presence observer:', err);
    }
  }

  public async subscribePresence(chatIds: string[]): Promise<void> {
    if (!this.client?.pupPage || this.status !== 'ready') return;
    if (!Array.isArray(chatIds) || chatIds.length === 0) return;

    try {
      const isLatest = await this.client.pupPage.evaluate(() => {
        const w = window as any;
        return (
          w.__waPresenceObserverVersion === 5 &&
          typeof w.__waSubscribeChatPresence === 'function'
        );
      });
      if (!isLatest) {
        await this.setupPresenceObserver();
      }
      await this.client.pupPage.evaluate((ids: string[]) => {
        const w = window as any;
        if (typeof w.__waSubscribeChatPresence === 'function') {
          w.__waSubscribeChatPresence(ids);
        }
      }, chatIds);
    } catch {
      // Ignore evaluate error
    }
  }

  public async sendChatState(
    chatId: string,
    state: 'typing' | 'recording' | 'stop'
  ): Promise<boolean> {
    if (!this.client?.pupPage || this.status !== 'ready' || !chatId) return false;

    try {
      return await this.client.pupPage.evaluate(
        async ({
          targetChatId,
          targetState,
        }: {
          targetChatId: string;
          targetState: 'typing' | 'recording' | 'stop';
        }) => {
          const w = window as any;
          try {
            if (typeof w.WWebJS?.sendChatstate === 'function') {
              await w.WWebJS.sendChatstate(targetState, targetChatId);
              return true;
            }
            const wid = w.require?.('WAWebWidFactory')?.createWid?.(targetChatId);
            const ChatState = w.require?.('WAWebChatStateBridge');
            if (wid && ChatState) {
              if (targetState === 'typing') {
                await ChatState.sendChatStateComposing(wid);
              } else if (targetState === 'recording') {
                await ChatState.sendChatStateRecording(wid);
              } else {
                await ChatState.sendChatStatePaused(wid);
              }
              return true;
            }
          } catch {}
          return false;
        },
        { targetChatId: chatId, targetState: state }
      );
    } catch {
      return false;
    }
  }

  public async getPollDataForMessage(
    chatId: string,
    messageId: string,
    overrideMySelectedIds?: number[]
  ): Promise<FormattedChatMessage['pollData'] | null> {
    if (!this.client?.pupPage || this.status !== 'ready' || !messageId) return null;

    try {
      return await this.client.pupPage.evaluate(
        async ({
          targetChatId,
          targetMsgId,
          overrideIds,
        }: {
          targetChatId: string;
          targetMsgId: string;
          overrideIds?: number[];
        }) => {
          const w = window as any;
          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
            if (typeof val.toString === 'function') {
              const s = val.toString();
              if (s && s !== '[object Object]') return s;
            }
            return '';
          };

          const getProp = (obj: any, key: string): any => {
            if (!obj) return undefined;
            if (typeof obj.get === 'function') {
              try {
                const v = obj.get(key);
                if (v !== undefined) return v;
              } catch (_) {}
            }
            return obj[key] ?? obj.attributes?.[key] ?? obj.__x?.[key] ?? obj._data?.[key];
          };

          const collections = w.require?.('WAWebCollections');
          if (!collections) return null;
          const MsgCol = collections.Msg;
          const ChatCol = collections.Chat;
          const ContactCol = collections.Contact;
          const ProfilePicThumb = collections.ProfilePicThumb;
          const ContactGetters = w.require?.('WAWebContactGetters');

          let msg: any = MsgCol?.get?.(targetMsgId);
          if (!msg && MsgCol?.getModelsArray) {
            msg = MsgCol.getModelsArray().find((item: any) => {
              const sid = serializeId(item?.id);
              return (
                sid === targetMsgId ||
                sid.endsWith(`_${targetMsgId}`) ||
                targetMsgId.endsWith(`_${sid}`)
              );
            });
          }
          if (!msg && targetChatId && ChatCol?.get) {
            const chat = ChatCol.get(targetChatId);
            const chatMsgs: any[] = chat?.msgs?.getModelsArray?.() || [];
            msg = chatMsgs.find((item: any) => {
              const sid = serializeId(item?.id);
              return (
                sid === targetMsgId ||
                sid.endsWith(`_${targetMsgId}`) ||
                targetMsgId.endsWith(`_${sid}`)
              );
            });
          }
          if (!msg && MsgCol?.getMessagesById) {
            try {
              const res = await MsgCol.getMessagesById([targetMsgId]);
              msg = res?.messages?.[0] || null;
            } catch (_) {}
          }
          if (!msg) return null;

          const mId = serializeId(msg.id) || targetMsgId;

          const myIds = new Set<string>();
          try {
            const mePrefs = w.require?.('WAWebUserPrefsMeUser') || {};
            const connMod = w.require?.('WAWebConnModel') || {};
            const addMe = (val: any) => {
              const sid = serializeId(val);
              if (sid) {
                myIds.add(sid);
                const u = sid.split('@')[0];
                if (u) myIds.add(u);
              }
            };
            addMe(mePrefs.getMaybeMePnUser?.());
            addMe(mePrefs.getMaybeMeLidUser?.());
            addMe(mePrefs.getMeUser?.());
            addMe(connMod.Conn?.wid);
          } catch (_) {}

          const rawPollName = String(
            getProp(msg, 'pollName') ||
              msg.pollName ||
              msg._data?.pollName ||
              getProp(msg, 'body') ||
              ''
          ).trim();

          const rawOptsSource =
            getProp(msg, 'pollOptions') || msg.pollOptions || msg._data?.pollOptions;
          const rawOptsList: any[] = Array.isArray(rawOptsSource)
            ? rawOptsSource
            : typeof rawOptsSource?.serialize === 'function'
            ? rawOptsSource.serialize()
            : typeof rawOptsSource?.getModelsArray === 'function'
            ? rawOptsSource.getModelsArray()
            : Array.isArray(rawOptsSource?.models)
            ? rawOptsSource.models
            : [];

          if (rawOptsList.length === 0 && !rawPollName) return null;

          const rawSelectable = Number(
            getProp(msg, 'pollSelectableOptionsCount') ??
              getProp(msg, 'selectableOptionsCount') ??
              msg.pollSelectableOptionsCount ??
              msg._data?.pollSelectableOptionsCount ??
              0
          );
          const allowMultipleAnswers = rawSelectable !== 1;

          const rawVoteRows: any[] = [];
          try {
            const schemaMod = w.require?.('WAWebPollsVotesSchema');
            const table = schemaMod?.getTable?.();
            if (table && typeof table.equals === 'function') {
              const idbVotes: any = await Promise.race([
                table.equals(['parentMsgKey'], mId),
                new Promise((r) => setTimeout(() => r([]), 600)),
              ]);
              if (Array.isArray(idbVotes)) {
                rawVoteRows.push(...idbVotes);
              }
            }
          } catch (_) {}

          const PollVotesCol =
            collections?.PollVotes ||
            collections?.PollVote ||
            w.require?.('WAWebPollVoteCollection')?.PollVoteCollection ||
            null;
          if (PollVotesCol) {
            try {
              const colArr =
                typeof PollVotesCol.getModelsArray === 'function'
                  ? PollVotesCol.getModelsArray()
                  : Array.isArray(PollVotesCol.models)
                  ? PollVotesCol.models
                  : [];
              for (const vm of colArr) {
                const pKey = serializeId(getProp(vm, 'parentMsgKey') || vm.parentMsgKey);
                if (pKey === mId || pKey.endsWith(`_${mId}`) || mId.endsWith(`_${pKey}`)) {
                  rawVoteRows.push(vm);
                }
              }
            } catch (_) {}
          }

          const voterMap = new Map<
            string,
            {
              id: string;
              name: string;
              avatar?: string;
              fromMe: boolean;
              timestamp: number;
              selectedLocalIds: number[];
            }
          >();

          for (const v of rawVoteRows) {
            if (!v) continue;
            const rawSender =
              getProp(v, 'sender') ||
              v.sender ||
              getProp(v, 'senderUserJid') ||
              v.senderUserJid ||
              getProp(v, 'author') ||
              v.author;
            const senderId = serializeId(rawSender);
            const senderUser = senderId ? senderId.split('@')[0] : '';
            const vFromMe = Boolean(
              getProp(v, 'fromMe') ||
                v.fromMe ||
                v.msgKey?.fromMe ||
                (senderId && (myIds.has(senderId) || (senderUser && myIds.has(senderUser))))
            );
            const voterKey = vFromMe ? 'me' : senderUser || senderId || 'unknown';
            const ts = Number(
              getProp(v, 'senderTimestampMs') ||
                v.senderTimestampMs ||
                getProp(v, 't') ||
                v.t ||
                0
            );

            const existing = voterMap.get(voterKey);
            if (existing && existing.timestamp > ts) continue;

            let selectedLocalIds: number[] = [];
            const rawSel =
              getProp(v, 'selectedOptionLocalIds') ?? v.selectedOptionLocalIds;
            if (Array.isArray(rawSel)) {
              selectedLocalIds = rawSel
                .map((x: any) => Number(x))
                .filter((n: number) => !Number.isNaN(n));
            } else if (
              rawSel &&
              typeof rawSel === 'object' &&
              typeof rawSel.length === 'number'
            ) {
              selectedLocalIds = Array.from(rawSel as ArrayLike<number>)
                .map((x: any) => Number(x))
                .filter((n: number) => !Number.isNaN(n));
            } else if (rawSel instanceof Set) {
              selectedLocalIds = Array.from(rawSel)
                .map((x: any) => Number(x))
                .filter((n: number) => !Number.isNaN(n));
            }

            let vName = 'Você';
            let vAvatar: string | undefined;
            if (!vFromMe) {
              const c =
                (rawSender ? ContactCol?.get?.(rawSender) : null) ||
                (senderId ? ContactCol?.get?.(senderId) : null);
              const rawName =
                (ContactGetters?.getName
                  ? (() => {
                      try {
                        return ContactGetters.getName(c);
                      } catch {
                        return '';
                      }
                    })()
                  : '') ||
                c?.name ||
                c?.shortName ||
                c?.displayName ||
                c?.pushname ||
                c?.formattedTitle ||
                senderUser ||
                'Contato';
              vName = String(rawName).replace(/^~/, '').trim() || 'Contato';
              try {
                const pic = ProfilePicThumb?.get?.(rawSender || senderId);
                vAvatar = pic?.eurl || pic?.img || pic?.imgFull || undefined;
              } catch {}
            }

            voterMap.set(voterKey, {
              id: senderId || voterKey,
              name: vName,
              avatar: vAvatar,
              fromMe: vFromMe,
              timestamp: ts,
              selectedLocalIds,
            });
          }

          if (Array.isArray(overrideIds)) {
            voterMap.set('me', {
              id: 'me',
              name: 'Você',
              fromMe: true,
              timestamp: Date.now(),
              selectedLocalIds: overrideIds,
            });
          }

          const allVoters = Array.from(voterMap.values());
          const parsedOptions = rawOptsList.map((opt: any, idx: number) => {
            const localId = Number(getProp(opt, 'localId') ?? opt?.localId ?? idx);
            const rawOptName = String(getProp(opt, 'name') ?? opt?.name ?? '');
            const optVoters = allVoters
              .filter((vt) => vt.selectedLocalIds.includes(localId))
              .map((vt) => ({
                id: vt.id,
                name: vt.name,
                avatar: vt.avatar,
                fromMe: vt.fromMe,
                timestamp: vt.timestamp,
              }));

            return {
              localId,
              name: rawOptName || `Opção ${idx + 1}`,
              count: optVoters.length,
              selectedByMe: optVoters.some((vt) => vt.fromMe),
              voters: optVoters,
            };
          });

          const totalVotes = parsedOptions.reduce((sum, o) => sum + o.count, 0);

          return {
            question: rawPollName || 'Enquete',
            options: parsedOptions,
            allowMultipleAnswers,
            selectableOptionsCount: rawSelectable,
            totalVotes,
          };
        },
        {
          targetChatId: chatId,
          targetMsgId: messageId,
          overrideIds: overrideMySelectedIds,
        }
      );
    } catch (err) {
      console.error('[WhatsAppService] Error in getPollDataForMessage:', err);
      return null;
    }
  }

  public async votePoll(
    chatId: string,
    messageId: string,
    selectedLocalIds: number[]
  ): Promise<{ success: boolean; pollData?: FormattedChatMessage['pollData'] }> {
    if (!this.client?.pupPage || this.status !== 'ready' || !messageId) {
      return { success: false };
    }

    try {
      const voteResult = await this.client.pupPage.evaluate(
        async ({
          targetChatId,
          targetMsgId,
          requestedLocalIds,
        }: {
          targetChatId: string;
          targetMsgId: string;
          requestedLocalIds: number[];
        }) => {
          const w = window as any;
          const serializeId = (val: any): string => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val._serialized === 'string' && val._serialized) return val._serialized;
            if (typeof val.toString === 'function') {
              const s = val.toString();
              if (s && s !== '[object Object]') return s;
            }
            return '';
          };

          const getProp = (obj: any, key: string): any => {
            if (!obj) return undefined;
            if (typeof obj.get === 'function') {
              try {
                const v = obj.get(key);
                if (v !== undefined) return v;
              } catch (_) {}
            }
            return obj[key] ?? obj.attributes?.[key] ?? obj.__x?.[key] ?? obj._data?.[key];
          };

          const collections = w.require?.('WAWebCollections');
          if (!collections) return { ok: false, appliedIds: [] as number[] };
          const MsgCol = collections.Msg;
          const ChatCol = collections.Chat;

          let msg: any = MsgCol?.get?.(targetMsgId);
          if (!msg && MsgCol?.getModelsArray) {
            msg = MsgCol.getModelsArray().find((item: any) => {
              const sid = serializeId(item?.id);
              return (
                sid === targetMsgId ||
                sid.endsWith(`_${targetMsgId}`) ||
                targetMsgId.endsWith(`_${sid}`)
              );
            });
          }
          if (!msg && targetChatId && ChatCol?.get) {
            const chat = ChatCol.get(targetChatId);
            const chatMsgs: any[] = chat?.msgs?.getModelsArray?.() || [];
            msg = chatMsgs.find((item: any) => {
              const sid = serializeId(item?.id);
              return (
                sid === targetMsgId ||
                sid.endsWith(`_${targetMsgId}`) ||
                targetMsgId.endsWith(`_${sid}`)
              );
            });
          }
          if (!msg && MsgCol?.getMessagesById) {
            try {
              const res = await MsgCol.getMessagesById([targetMsgId]);
              msg = res?.messages?.[0] || null;
            } catch (_) {}
          }
          if (!msg) return { ok: false, appliedIds: [] as number[] };

          const rawOptsSource =
            getProp(msg, 'pollOptions') || msg.pollOptions || msg._data?.pollOptions;
          const rawOptsList: any[] = Array.isArray(rawOptsSource)
            ? rawOptsSource
            : typeof rawOptsSource?.serialize === 'function'
            ? rawOptsSource.serialize()
            : typeof rawOptsSource?.getModelsArray === 'function'
            ? rawOptsSource.getModelsArray()
            : Array.isArray(rawOptsSource?.models)
            ? rawOptsSource.models
            : [];

          const availableLocalIds = new Set<number>(
            rawOptsList.map((opt: any, idx: number) =>
              Number(getProp(opt, 'localId') ?? opt?.localId ?? idx)
            )
          );

          const rawSelectable = Number(
            getProp(msg, 'pollSelectableOptionsCount') ??
              getProp(msg, 'selectableOptionsCount') ??
              msg.pollSelectableOptionsCount ??
              msg._data?.pollSelectableOptionsCount ??
              0
          );

          let validIds = (Array.isArray(requestedLocalIds) ? requestedLocalIds : [])
            .map((x) => Number(x))
            .filter((n) => !Number.isNaN(n) && availableLocalIds.has(n));

          if (rawSelectable === 1 && validIds.length > 1) {
            validIds = [validIds[validIds.length - 1]];
          }

          const localIdSet = new Set<number>(validIds);
          const sendVoteMod = w.require?.('WAWebPollsSendVoteMsgAction');
          if (!sendVoteMod || typeof sendVoteMod.sendVote !== 'function') {
            return { ok: false, appliedIds: [] as number[] };
          }

          await sendVoteMod.sendVote(msg, localIdSet);
          return { ok: true, appliedIds: validIds };
        },
        {
          targetChatId: chatId,
          targetMsgId: messageId,
          requestedLocalIds: selectedLocalIds,
        }
      );

      if (!voteResult?.ok) {
        return { success: false };
      }

      const pollData =
        (await this.getPollDataForMessage(chatId, messageId, voteResult.appliedIds)) ||
        undefined;

      if (pollData) {
        this.emitToRenderer('wa:poll-vote-received', {
          chatId,
          messageId,
          pollData,
        });
      }

      return { success: true, pollData };
    } catch (err) {
      console.error('[WhatsAppService] Error in votePoll:', err);
      return { success: false };
    }
  }

  public async logout(): Promise<boolean> {
    this.initGeneration++;
    await this.destroyClientSafely(true);

    this.qrDataUrl = null;
    this.avatarCache.clear();
    this.mediaCache.clear();
    this.stickerAudioCache.clear();
    this.updateStatus('disconnected', null, {
      stage: 'session_expired',
      title: 'Sessão encerrada',
      detail: 'Desconectado com sucesso. Gerando novo QR Code para nova conexão...',
      isConnected: false,
      hasSavedSession: false,
      canRetry: true,
      needsQrCode: true,
      progressPercent: null,
      chatsLoadedCount: 0,
      waWebState: 'LOGOUT',
      reason: 'LOGOUT',
    });

    await this.clearAuthDataDir();
    await this.initialize();
    return true;
  }
}
