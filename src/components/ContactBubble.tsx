import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Pin, Play, Pause, Mic, Pencil } from 'lucide-react';
import { BubbleItem } from '../types/whatsapp';
import {
  useBubbleStore,
  getTypingParticipantsForChat,
  formatTypingStatusText,
} from '../store/useBubbleStore';
import { useAudioPlaybackStore } from '../store/useAudioPlaybackStore';
import { hexToRgba } from '../utils/colorUtils';

interface ContactBubbleProps {
  bubble: BubbleItem;
  isActive: boolean;
  onSelect: (chatId: string) => void;
  onClose: (chatId: string) => void;
  onOpenContextMenu: (bubble: BubbleItem, e: React.MouseEvent) => void;
  mercuryPhase?: 'visible' | 'merging' | 'zooming-out' | 'hidden' | 'zooming-in' | 'emerging';
  offsetToLogoPx?: number;
}

export const ContactBubble: React.FC<ContactBubbleProps> = ({
  bubble,
  isActive,
  onSelect,
  onClose,
  onOpenContextMenu,
  mercuryPhase = 'visible',
  offsetToLogoPx = 0,
}) => {
  const {
    bubbleBorderMode,
    bubbleBorderColor,
    bubbleBorderOpacity,
    bubbleBorderWidth,
    typingByChat,
    draftsByChat,
  } = useBubbleStore();

  const draft = draftsByChat[bubble.chatId];
  const draftText = draft?.text?.trim() || '';
  const hasDraft = Boolean(draft && (draftText.length > 0 || draft.replyingTo));
  const draftPreview = draftText
    ? draftText.replace(/\s+/g, ' ').slice(0, 60)
    : draft?.replyingTo
    ? `Respondendo a ${draft.replyingTo.author}`
    : '';

  const typingParticipants = getTypingParticipantsForChat(typingByChat, bubble.chatId);
  const isTypingOrRecording = typingParticipants.length > 0;
  const isAllRecording =
    isTypingOrRecording && typingParticipants.every((p) => p.state === 'recording');
  const typingTooltip = isTypingOrRecording
    ? formatTypingStatusText(typingParticipants, Boolean(bubble.isGroup), bubble.name)
    : '';

  const activeAudio = useAudioPlaybackStore((state) => state.activeAudio);
  const isAudioActiveForThisChat = Boolean(
    activeAudio && activeAudio.chatId === bubble.chatId
  );
  const isAudioPlaying = Boolean(
    isAudioActiveForThisChat && activeAudio?.isPlaying
  );
  // O botão de pause ou play só aparece quando a conversa está minimizada (!isActive)
  const showBubbleAudioControl = isAudioActiveForThisChat && !isActive;

  let borderStyle: React.CSSProperties;

  if (isActive) {
    // Quando a conversa está aberta/ativa:
    // Apenas a borda verde oficial (sem borda branca ou colorida concorrente)
    borderStyle = {
      borderColor: '#25D366',
      borderWidth: '2px',
      borderStyle: 'solid',
    };
  } else if (bubbleBorderMode === 'minimal') {
    // Modo minimalista: Cor branca com 15% de opacidade e espessura de 1.5
    borderStyle = {
      borderColor: hexToRgba('#FFFFFF', 15),
      borderWidth: '1.5px',
      borderStyle: 'solid',
    };
  } else if (bubbleBorderMode === 'advanced') {
    // Modo avançado: Opacidade de 80% e espessura de 1.5, cores reativas ao status
    const isUnread = Boolean(
      bubble.unreadCount > 0 || bubble.isMarkedUnread || bubble.unreadCount === -1
    );
    const hasMention = Boolean(bubble.hasMention && isUnread);

    let hexColor = '#FFFFFF'; // Branca para conversas lidas / sem notificação
    if (hasMention) {
      hexColor = '#32CAED'; // Mesma cor azul usada no quadrado/badge de marcação
    } else if (bubble.isMarkedUnread || bubble.unreadCount === -1) {
      hexColor = '#25D366'; // Mesma cor verde usada no badge de marcado como não lido
    } else if (bubble.unreadCount > 0) {
      hexColor = '#F04444'; // Mesma cor do quadrado de mensagens não lidas
    }

    borderStyle = {
      borderColor: hexToRgba(hexColor, 80),
      borderWidth: '1.5px',
      borderStyle: 'solid',
    };
  } else if (bubbleBorderMode === 'custom') {
    // Modo personalizado: Cor, opacidade e espessura livres
    borderStyle = {
      borderColor: hexToRgba(bubbleBorderColor || '#FFFFFF', bubbleBorderOpacity ?? 80),
      borderWidth: `${bubbleBorderWidth || 1.5}px`,
      borderStyle: 'solid',
    };
  } else {
    // Modo padrão: Cor branca com 80% de opacidade e espessura de 1.5
    borderStyle = {
      borderColor: hexToRgba('#FFFFFF', 80),
      borderWidth: '1.5px',
      borderStyle: 'solid',
    };
  }

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onOpenContextMenu(bubble, e);
  };

  const handleAuxClick = (e: React.MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault();
      e.stopPropagation();
      if (!bubble.isPinned) {
        onClose(bubble.chatId);
      }
    }
  };

  const isMerging = mercuryPhase === 'merging';
  const isEmerging = mercuryPhase === 'emerging';
  const isMercuryActive = isMerging || isEmerging;
  const showMentionBadge = Boolean(
    !isMercuryActive &&
      bubble.hasMention &&
      (bubble.unreadCount > 0 || bubble.isMarkedUnread || bubble.unreadCount === -1) &&
      !isActive
  );
  const showDraftIndicator = !isMercuryActive && !isActive && hasDraft;
  const draftBadgePositionClass = !showMentionBadge
    ? '-bottom-[3px] -left-[2px]'
    : !isTypingOrRecording && !showBubbleAudioControl
    ? '-top-[3px] -left-[2px]'
    : '-bottom-[4px] left-[15px]';

  return (
    <motion.div
      layout={!isMercuryActive}
      initial={
        isEmerging
          ? { x: offsetToLogoPx, scale: 0.42, opacity: 1 }
          : { scale: 0.3, opacity: 0 }
      }
      animate={
        isMerging
          ? {
              x: offsetToLogoPx,
              scale: [1, 1.08, 0.42],
              opacity: 1,
            }
          : {
              x: 0,
              scale: 1,
              opacity: 1,
            }
      }
      exit={{ scale: 0.2, opacity: 0 }}
      transition={
        isMerging
          ? { duration: 0.44, ease: [0.42, 0, 0.2, 1] }
          : isEmerging
          ? { duration: 0.45, ease: [0.16, 1, 0.3, 1] }
          : { type: 'spring', stiffness: 420, damping: 26 }
      }
      className="relative group select-none w-[48px] h-[48px] shrink-0 flex items-center justify-center"
    >
      {/* Botão Principal da Bolha */}
      <button
        type="button"
        onClick={() => {
          if (isMercuryActive) return;
          onSelect(bubble.chatId);
        }}
        onContextMenu={handleContextMenu}
        onAuxClick={handleAuxClick}
        title={
          typingTooltip
            ? `${bubble.name} — ${typingTooltip}`
            : hasDraft
            ? `${bubble.name}${bubble.isPinned ? ' (Fixada)' : ''} — Rascunho: ${draftPreview}`
            : `${bubble.name}${bubble.isPinned ? ' (Fixada)' : ''} (Clique direito para opções)`
        }
        style={isMercuryActive ? { borderColor: '#25D366', borderWidth: '2px', borderStyle: 'solid' } : borderStyle}
        className="relative w-[48px] h-[48px] rounded-full overflow-hidden shrink-0 block shadow-[0_4px_14px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-95 focus:outline-none"
      >
        <img
          src={bubble.avatar}
          alt={bubble.name}
          className="w-full h-full object-cover pointer-events-none"
          draggable={false}
        />
        {/* Camada de Mercúrio Verde durante fusão/separação com o logo do WhatsApp */}
        <AnimatePresence>
          {isMercuryActive && (
            <motion.div
              key="mercury-tint"
              initial={{ opacity: isEmerging ? 0.95 : 0 }}
              animate={{ opacity: isMerging ? 0.95 : 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: isMerging ? 0.34 : 0.38, delay: isEmerging ? 0.06 : 0 }}
              className="absolute inset-0 rounded-full bg-[#25D366] pointer-events-none"
            />
          )}
        </AnimatePresence>
      </button>

      {/* Balão Indicador de Digitando / Gravando Áudio no Canto Superior Esquerdo */}
      <AnimatePresence>
        {!isMercuryActive && isTypingOrRecording && (
          <motion.div
            key="typing-bubble-indicator"
            initial={{ scale: 0.4, opacity: 0, y: 2 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.3, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 22 }}
            title={typingTooltip}
            className={`pointer-events-none absolute ${
              showBubbleAudioControl ? '-top-[5px] left-[16px]' : '-top-[4px] -left-[5px]'
            } min-w-[23px] h-[18px] px-[5px] rounded-[10px] rounded-br-[2px] bg-[#182229] border border-[#25D366]/85 shadow-[0_2px_8px_rgba(0,0,0,0.75)] flex items-center justify-center gap-[2.5px] z-30 select-none`}
          >
            {isAllRecording ? (
              <Mic className="w-2.5 h-2.5 text-[#25D366] animate-pulse" />
            ) : (
              <>
                <motion.span
                  animate={{ y: [0, -2.5, 0], opacity: [0.45, 1, 0.45] }}
                  transition={{ duration: 0.9, repeat: Infinity, delay: 0 }}
                  className="w-[3.5px] h-[3.5px] rounded-full bg-[#25D366]"
                />
                <motion.span
                  animate={{ y: [0, -2.5, 0], opacity: [0.45, 1, 0.45] }}
                  transition={{ duration: 0.9, repeat: Infinity, delay: 0.18 }}
                  className="w-[3.5px] h-[3.5px] rounded-full bg-[#25D366]"
                />
                <motion.span
                  animate={{ y: [0, -2.5, 0], opacity: [0.45, 1, 0.45] }}
                  transition={{ duration: 0.9, repeat: Infinity, delay: 0.36 }}
                  className="w-[3.5px] h-[3.5px] rounded-full bg-[#25D366]"
                />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Botão de Controle de Áudio Tocando no Canto Superior Esquerdo (Apenas quando minimizada) */}
      <AnimatePresence>
        {!isMercuryActive && showBubbleAudioControl && (
          <motion.button
            key="audio-bubble-indicator"
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => {
              e.stopPropagation();
              useAudioPlaybackStore.getState().togglePlay();
            }}
            title={
              isAudioPlaying
                ? 'Pausar áudio (clique para pausar)'
                : 'Continuar áudio (clique para reproduzir)'
            }
            className="absolute -top-[3px] -left-[2px] w-[19px] h-[19px] rounded-full bg-[#74E8AC] text-[#111B21] flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.55)] border border-[#111B21]/60 z-30 select-none cursor-pointer hover:brightness-105 active:opacity-80"
          >
            {isAudioPlaying ? (
              <Pause className="w-2.5 h-2.5 fill-current text-[#111B21]" />
            ) : (
              <Play className="w-2.5 h-2.5 fill-current text-[#111B21] ml-[1px]" />
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Ícone de Pin no canto superior direito quando fixada */}
      {!isMercuryActive && (bubble.isPinned ? (
        <div
          title="Conversa fixada (não pode ser fechada até desfixar)"
          className="absolute -top-1 -right-1 w-[18px] h-[18px] rounded-full bg-[#182229] text-[#25D366] border border-[#25D366]/40 shadow-md flex items-center justify-center z-20 pointer-events-none"
        >
          <Pin className="w-2.5 h-2.5 fill-[#25D366] text-[#25D366] rotate-45" />
        </div>
      ) : (
        /* Botão Fechar (X) em Hover quando não fixada */
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose(bubble.chatId);
          }}
          title="Fechar bolha"
          className="absolute -top-1 -right-1 w-[18px] h-[18px] rounded-full bg-[#182229] text-[#E9EDEF] border border-white/20 shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[#EF4444] hover:border-[#EF4444] transition-all duration-150 z-20"
        >
          <X className="w-3 h-3 stroke-[2.5]" />
        </button>
      ))}

      {/* Badge de Mensagens Não Lidas / Marcado como Não Lido */}
      <AnimatePresence>
        {!isMercuryActive && (bubble.isMarkedUnread || bubble.unreadCount === -1) ? (
          <motion.span
            key="marked-unread-badge"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 20 }}
            title="Marcada como não lida"
            className="pointer-events-none absolute -bottom-[3px] -right-[2px] w-[18px] h-[18px] rounded-[5px] bg-[#25D366] text-white flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.55)] z-10"
          >
            <span className="w-2 h-2 rounded-full bg-white shadow-xs" />
          </motion.span>
        ) : !isMercuryActive && bubble.unreadCount > 0 ? (
          <motion.span
            key={bubble.unreadCount}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 20 }}
            className="pointer-events-none absolute -bottom-[3px] -right-[2px] min-w-[18px] h-[20px] px-[5px] rounded-[5px] bg-[#F04444] text-white text-[12px] font-semibold leading-none flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.55)] z-10"
          >
            {bubble.unreadCount}
          </motion.span>
        ) : null}
      </AnimatePresence>

      {/* Bolinha de Notificação de Menção no Canto Inferior Esquerdo (@ em #32CAED) */}
      <AnimatePresence>
        {showMentionBadge && (
          <motion.span
            key="mention-badge"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 20 }}
            title="Você foi marcado neste grupo"
            className="pointer-events-none absolute -bottom-[3px] -left-[2px] w-[19px] h-[19px] rounded-full bg-[#32CAED] text-[#111B21] text-[11.5px] font-black leading-none flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.55)] border border-[#111B21]/60 z-10 select-none"
          >
            @
          </motion.span>
        )}
      </AnimatePresence>

      {/* Micro-indicador de Rascunho Pendente na Bolha Minimizada */}
      <AnimatePresence>
        {showDraftIndicator && (
          <motion.span
            key="draft-bubble-indicator"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 22 }}
            title={`Rascunho: ${draftPreview}`}
            aria-label={`Rascunho pendente: ${draftPreview}`}
            className={`pointer-events-none absolute ${draftBadgePositionClass} w-[18px] h-[18px] rounded-full bg-[#182229] text-[#25D366] border border-[#25D366]/80 shadow-[0_2px_6px_rgba(0,0,0,0.65)] flex items-center justify-center z-20 select-none`}
          >
            <Pencil className="w-[9.5px] h-[9.5px] stroke-[2.4]" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
