export type MessageMediaType = 'text' | 'sticker' | 'photo' | 'video' | 'audio';

export interface LastMessagePreview {
  text: string;
  senderName?: string;
  mediaType: MessageMediaType;
  hasAudio?: boolean;
  fromMe?: boolean;
  ack?: 'sent' | 'delivered' | 'read';
  duration?: string;
  timestamp: string;
  timestampMs?: number;
}

export interface ChatSummary {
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
  description?: string;
  lastMessage: LastMessagePreview;
}

export interface QuotedMessage {
  id: string;
  author: string;
  authorColor?: string;
  text: string;
  fromMe?: boolean;
}

export interface ChatDraft {
  text: string;
  replyingTo?: QuotedMessage | null;
  updatedAt: number;
}

export type ChatListFilter = 'all' | 'unread' | 'mentions' | 'groups' | 'pinned';

export interface SavedContact {
  id: string;
  name: string;
  pushname?: string;
  phoneNumber?: string;
  avatar?: string;
  isMyContact?: boolean;
}

export interface AudioData {
  duration: string;
  durationSeconds: number;
  audioUrl?: string;
  senderAvatar: string;
  waveform: number[];
  filename?: string;
}

export interface StickerAudioData {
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

export interface DocumentData {
  filename: string;
  mimetype: string;
  filesize?: number;
  pageCount?: number;
}

export interface DownloadedFilePrompt {
  id: string;
  chatId: string;
  filePath: string;
  fileName: string;
  createdAt: number;
  durationMs: number;
}

export interface ReactionSender {
  id: string;
  name?: string;
  avatar?: string;
  fromMe?: boolean;
  timestamp?: number;
}

export interface MessageReactionItem {
  emoji: string;
  count: number;
  fromMe?: boolean;
  senders?: ReactionSender[];
}

export interface PollVoter {
  id: string;
  name?: string;
  avatar?: string;
  fromMe?: boolean;
  timestamp?: number;
}

export interface PollOptionItem {
  localId: number;
  name: string;
  count: number;
  selectedByMe: boolean;
  voters?: PollVoter[];
}

export interface PollData {
  question: string;
  allowMultipleAnswers: boolean;
  selectableOptionsCount: number;
  totalVotes: number;
  totalVoters?: number;
  options: PollOptionItem[];
}

export interface FormattedMessage {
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
  quotedMessage?: QuotedMessage;
  reaction?: string;
  reactions?: MessageReactionItem[];
  audioData?: AudioData;
  stickerAudio?: StickerAudioData;
  documentData?: DocumentData;
  pollData?: PollData;
  mentions?: string[];
}

export type ChatBubbleSize = 'pequeno' | 'medio' | 'grande';

export const CHAT_SIZE_CONFIG: Record<
  ChatBubbleSize,
  { width: number; height: number; widthClass: string; heightClass: string; label: string }
> = {
  pequeno: {
    width: 372,
    height: 476,
    widthClass: 'w-[372px]',
    heightClass: 'h-[476px]',
    label: 'Pequeno (Atual)',
  },
  medio: {
    width: 460,
    height: 560,
    widthClass: 'w-[460px]',
    heightClass: 'h-[560px]',
    label: 'Médio',
  },
  grande: {
    width: 550,
    height: 600,
    widthClass: 'w-[550px]',
    heightClass: 'h-[600px]',
    label: 'Grande',
  },
};

export type ChatListSize = 'pequeno' | 'padrao' | 'medio' | 'grande';

export type ChatFontSizePreset = 'pequeno' | 'padrao' | 'grande' | 'muito-grande';

export interface ChatFontSizeOption {
  id: ChatFontSizePreset;
  label: string;
  size: number;
  description: string;
}

export const DEFAULT_CHAT_FONT_SIZE = 13.5;
export const MIN_CHAT_FONT_SIZE = 11;
export const MAX_CHAT_FONT_SIZE = 20;

export const CHAT_FONT_SIZE_OPTIONS: ChatFontSizeOption[] = [
  { id: 'pequeno', label: 'Pequeno', size: 12, description: '12 px — Compacto' },
  { id: 'padrao', label: 'Padrão', size: 13.5, description: '13.5 px — Recomendado' },
  { id: 'grande', label: 'Grande', size: 15.5, description: '15.5 px — Leitura fácil' },
  { id: 'muito-grande', label: 'Muito Grande', size: 17.5, description: '17.5 px — Acessível' },
];

export const CHAT_LIST_SIZE_CONFIG: Record<
  ChatListSize,
  {
    width: number;
    height: number;
    widthClass: string;
    heightClass: string;
    label: string;
    description: string;
  }
> = {
  pequeno: {
    width: 280,
    height: 390,
    widthClass: 'w-[280px]',
    heightClass: 'h-[390px]',
    label: 'Pequeno',
    description: 'Compacto (280 × 390px)',
  },
  padrao: {
    width: 316,
    height: 456,
    widthClass: 'w-[316px]',
    heightClass: 'h-[456px]',
    label: 'Padrão',
    description: 'Padrão (316 × 456px)',
  },
  medio: {
    width: 370,
    height: 520,
    widthClass: 'w-[370px]',
    heightClass: 'h-[520px]',
    label: 'Médio',
    description: 'Mais espaçoso (370 × 520px)',
  },
  grande: {
    width: 430,
    height: 590,
    widthClass: 'w-[430px]',
    heightClass: 'h-[590px]',
    label: 'Grande',
    description: 'Máxima visão (430 × 590px)',
  },
};

export interface BubbleItem {
  chatId: string;
  name: string;
  avatar: string;
  unreadCount: number;
  isMarkedUnread?: boolean;
  isPinned?: boolean;
  lastActivity?: number;
  isGroup?: boolean;
  hasMention?: boolean;
  autoOpenedForUnread?: boolean;
}

export interface ViewingImageState {
  messageId?: string;
  mediaType?: 'image' | 'video';
  imageUrl: string;
  videoUrl?: string;
  caption?: string;
  senderName?: string;
  timestamp?: string;
}

export type ActivePopover = 'none' | 'chat-list' | 'chat-window' | 'qr-code' | 'settings';
export type BubbleBorderMode = 'default' | 'minimal' | 'advanced' | 'custom';
export type StartupChatFilter = 'pinned_and_unread_48h' | 'pinned_only';

export type SoundPreset = 'default' | 'crystal' | 'pop' | 'custom';

export const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%236A7B83'/%3E%3Cpath fill='%23CFD9DF' d='M20 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm0 3c-5.5 0-16 2.8-16 8.3V35h32v-3.7c0-5.5-10.5-8.3-16-8.3z'/%3E%3C/svg%3E";

export interface DisplayInfo {
  id: number;
  label: string;
  isPrimary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
}

export type ConnectionMode = 'mock' | 'whatsapp';

export type WaConnectionState = 'disconnected' | 'initializing' | 'qr' | 'authenticated' | 'ready' | 'error';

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

export interface IncomingMessagePayload {
  chat: ChatSummary;
  message: FormattedMessage;
  alreadyRead?: boolean;
}

export interface ChatUnreadSyncItem {
  chatId: string;
  unreadCount: number;
  isMarkedUnread: boolean;
  hasMention?: boolean;
}

export interface GroupParticipant {
  id: string;
  rawId?: string;
  user?: string;
  name: string;
  pushname?: string;
  avatar?: string;
  isAdmin?: boolean;
}

export interface SendMessagePayload {
  chatId: string;
  text: string;
  quotedMessageId?: string;
  mentions?: string[];
  type?: 'text' | 'audio';
  duration?: string;
  durationSeconds?: number;
}

export interface SendStickerPayload {
  chatId: string;
  stickerDataUrl: string;
  quotedMessageId?: string;
  stickerAudioDataUrl?: string;
  stickerAudioDuration?: number;
  stickerAudioMeta?: StickerAudioData;
}

export interface SendMediaPayload {
  chatId: string;
  mediaDataUrl: string;
  caption?: string;
  filename?: string;
  quotedMessageId?: string;
  mentions?: string[];
  sendAudioAsVoice?: boolean;
}

export interface StickerItem {
  id: string;
  dataUrl: string;
  source: 'library' | 'whatsapp';
  name?: string;
  stickerAudio?: StickerAudioData;
}

export interface GroupMetadataInfo {
  description?: string;
  descOwner?: string;
  descTime?: number;
  createdAt?: number;
  owner?: string;
}

export interface LinkPreviewData {
  provider: 'youtube' | 'twitter';
  url: string;
  videoId?: string;
  tweetId?: string;
  title?: string;
  description?: string;
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string;
  thumbnailUrl?: string;
  mediaType?: 'photo' | 'video';
}

export interface TypingParticipantInfo {
  id: string;
  name?: string;
  state: 'typing' | 'recording';
}

export interface ElectronAPI {
  fetchLinkPreview?: (url: string) => Promise<LinkPreviewData | null>;
  subscribePresence?: (chatIds: string[]) => Promise<void>;
  sendChatState?: (chatId: string, state: 'typing' | 'recording' | 'stop') => Promise<boolean>;
  onChatPresence?: (
    callback: (presenceByChat: Record<string, TypingParticipantInfo[]>) => void
  ) => () => void;
  setIgnoreMouseEvents: (ignore: boolean) => void;
  setOverlayExpanded?: (expanded: boolean) => void;
  setOverlayMinWidth?: (minWidthPx: number) => void;
  getMessages: (chatId: string, limit?: number) => Promise<FormattedMessage[]>;
  getGroupParticipants?: (
    chatId: string,
    query?: string,
    limit?: number
  ) => Promise<GroupParticipant[]>;
  getGroupMetadata?: (chatId: string) => Promise<GroupMetadataInfo | null>;
  getSavedContacts?: (query?: string) => Promise<SavedContact[]>;
  sendMessage: (payload: SendMessagePayload) => Promise<FormattedMessage | null>;
  forwardMessages?: (payload: {
    targetChatId: string;
    messageIds: string[];
  }) => Promise<{ success: boolean; forwardedCount: number }>;
  sendSticker?: (payload: SendStickerPayload) => Promise<FormattedMessage | null>;
  sendMedia?: (payload: SendMediaPayload) => Promise<FormattedMessage | null>;
  selectMediaFile?: () => Promise<{
    dataUrl: string;
    mediaType: 'image' | 'video';
    filename: string;
  } | null>;
  readClipboardImage?: () => Promise<{
    dataUrl: string;
    mediaType: 'image';
    filename: string;
  } | null>;
  getWhatsAppStickers?: () => Promise<StickerItem[]>;
  getUserStickers?: () => Promise<StickerItem[]>;
  importStickersFromDisk?: () => Promise<StickerItem[]>;
  selectStickerAudioFile?: () => Promise<{ dataUrl: string; filename: string } | null>;
  saveStickerToLibrary?: (
    payload:
      | string
      | {
          dataUrl: string;
          audioDataUrl?: string;
          audioDuration?: number;
          stickerAudioMeta?: StickerAudioData;
        }
  ) => Promise<StickerItem | null>;
  deleteUserSticker?: (stickerId: string) => Promise<boolean>;
  downloadStickerAudio?: (msgId: string) => Promise<string | null>;
  deleteMessages?: (payload: {
    chatId: string;
    messageIds: string[];
    everyone?: boolean;
  }) => Promise<{ success: boolean; deletedCount: number; error?: string }>;
  markAsRead: (chatId: string) => Promise<void>;
  markAsUnread?: (chatId: string) => Promise<void>;
  toggleMute?: (chatId: string, mute?: boolean) => Promise<boolean>;
  getHighResProfilePic?: (chatId: string) => Promise<string | null>;
  sendReaction?: (chatId: string, messageId: string, reaction: string) => Promise<boolean>;
  onReactionReceived?: (
    callback: (payload: {
      messageId: string;
      chatId: string;
      reaction: string;
      senderId?: string;
      fromMe?: boolean;
      timestamp?: number;
    }) => void
  ) => () => void;
  votePoll?: (
    chatId: string,
    messageId: string,
    selectedLocalIds: number[]
  ) => Promise<{ success: boolean; pollData?: PollData | null }>;
  onPollVoteReceived?: (
    callback: (payload: {
      chatId: string;
      messageId: string;
      pollData: PollData;
    }) => void
  ) => () => void;
  downloadMedia: (msgId: string) => Promise<string | null>;
  saveMediaAs?: (payload: {
    msgId?: string;
    dataUrl?: string;
    defaultFilename?: string;
  }) => Promise<{ saved: boolean; filePath?: string; error?: string }>;
  openSavedFile?: (filePath: string) => Promise<boolean>;
  showItemInFolder?: (filePath: string) => Promise<boolean>;
  openExternalImage: (dataUrl: string) => Promise<boolean>;
  openExternalUrl?: (url: string) => Promise<boolean>;
  getSfxDataUrl?: (type: 'user' | 'group', preset?: string) => Promise<string | null>;
  selectCustomSound?: (
    type: 'user' | 'group'
  ) => Promise<{ fileName: string; dataUrl: string } | null>;
  getDisplays?: () => Promise<{ displays: DisplayInfo[]; currentDisplayId: number }>;
  setDisplay?: (displayId: number) => Promise<boolean>;
  openSettingsWindow?: () => Promise<void>;
  closeSettingsWindow?: () => void;
  openMediaViewerWindow?: (payload: ViewingImageState) => Promise<void>;
  closeMediaViewerWindow?: () => void;
  getMediaViewerData?: () => Promise<ViewingImageState | null>;
  onMediaViewerData?: (callback: (payload: ViewingImageState) => void) => () => void;
  getMediaViewerBounds?: () => Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
    isMaximized: boolean;
  } | null>;
  setMediaViewerBounds?: (bounds: {
    x?: number;
    y?: number;
    width: number;
    height: number;
  }) => void;
  toggleMaximizeMediaViewer?: () => Promise<boolean>;
  broadcastSettingsUpdate?: (patch: Record<string, unknown>) => void;
  onSettingsUpdated?: (callback: (patch: Record<string, unknown>) => void) => () => void;
  onTrayToggleVisibility?: (callback: () => void) => () => void;
  onTraySetVisibility?: (callback: (hidden: boolean) => void) => () => void;
  onTrayRefresh?: (callback: () => void) => () => void;
  onTrayLogout?: (callback: () => void) => () => void;
  onDisplayChanged?: (callback: (displayId: number) => void) => () => void;
  syncTrayState?: (state: { hidden?: boolean; soundMuted?: boolean }) => void;
  logoutWhatsApp?: () => Promise<boolean>;
  reconnectWhatsApp?: () => Promise<{
    status: WaConnectionState;
    qrDataUrl?: string | null;
    details?: WaConnectionDetails;
  }>;
  resetSessionForQr?: () => Promise<{
    status: WaConnectionState;
    qrDataUrl?: string | null;
    details?: WaConnectionDetails;
  }>;
  refreshWhatsApp?: () => Promise<ChatSummary[]>;
  reloadWindow?: () => void;
  quitApp?: () => void;
  initWhatsApp: () => Promise<{
    status: WaConnectionState;
    qrDataUrl?: string | null;
    details?: WaConnectionDetails;
  }>;
  getChats: () => Promise<ChatSummary[]>;
  getStatus: () => Promise<{
    status: WaConnectionState;
    qrDataUrl?: string | null;
    error?: string | null;
    details?: WaConnectionDetails;
  }>;
  onQr: (callback: (qrDataUrl: string) => void) => () => void;
  onReady: (callback: () => void) => () => void;
  onChatsLoaded: (callback: (chats: ChatSummary[]) => void) => () => void;
  onUnreadSync?: (callback: (updates: ChatUnreadSyncItem[]) => void) => () => void;
  onMessageReceived: (callback: (payload: IncomingMessagePayload) => void) => () => void;
  onMessageDeleted?: (
    callback: (payload: { chatId: string; messageId: string; everyone: boolean }) => void
  ) => () => void;
  onMessageAck?: (callback: (payload: { chatId: string; messageId: string; ack: 'sent' | 'delivered' | 'read' }) => void) => () => void;
  onStatusChange: (
    callback: (status: {
      status: WaConnectionState;
      error?: string | null;
      details?: WaConnectionDetails;
    }) => void
  ) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
