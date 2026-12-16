import React, { useState } from 'react';

const U200D = '\u200D';
const UFE0FG = /\uFE0F/g;

export const TWEMOJI_SVG_BASE_URL =
  'https://cdn.jsdelivr.net/gh/jdecked/twemoji@17.0.3/assets/svg';

function buildTwemojiSvgUrl(code: string): string {
  if (!code) return '';
  return `${TWEMOJI_SVG_BASE_URL}/${code}.svg`;
}

/**
 * Converte qualquer sequência unicode de emoji para o código hexadecimal do Twemoji.
 * Segue a convenção oficial do @twemoji/api (jdecked/twemoji): remove U+FE0F (variation selector)
 * quando não há ZWJ (U+200D) — incluindo keycaps (U+20E3) e emojis simples — e preserva U+FE0F
 * em sequências compostas com ZWJ (ex.: ❤️‍🔥, 🏳️‍🌈, 🙂‍↔️).
 */
export function getTwemojiCode(raw: string): string {
  if (!raw) return '';
  const cleaned = raw.indexOf(U200D) < 0 ? raw.replace(UFE0FG, '') : raw;
  const r: string[] = [];
  let c = 0;
  let p = 0;
  let i = 0;
  while (i < cleaned.length) {
    c = cleaned.charCodeAt(i++);
    if (p) {
      r.push((0x10000 + ((p - 0xd800) << 10) + (c - 0xdc00)).toString(16));
      p = 0;
    } else if (0xd800 <= c && c <= 0xdbff) {
      p = c;
    } else {
      r.push(c.toString(16));
    }
  }
  return r.join('-');
}

/**
 * Retorna a URL SVG oficial do Twemoji 17.0.3 (fork mantido jdecked/twemoji via jsDelivr).
 */
export function getTwemojiUrl(emoji: string): string {
  return buildTwemojiSvgUrl(getTwemojiCode(emoji));
}

interface EmojiProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  char: string;
  className?: string;
  size?: number | string;
}

/**
 * Componente universal de Emoji que renderiza gráficos vetoriais SVG de alta qualidade via Twemoji CDN (17.0.3).
 * Resolve problemas de emojis ausentes ou monocromáticos no Windows (como bandeiras de países que viravam texto 'ML'
 * ou corações vermelhos que apareciam como contorno branco).
 * Possui fallback automático gracioso para o caractere de texto original caso falhe o carregamento.
 */
export const Emoji: React.FC<EmojiProps> = ({
  char,
  className = '',
  size,
  alt,
  style,
  onError,
  ...rest
}) => {
  const [loadState, setLoadState] = useState<{
    char: string;
    stage: 'primary' | 'fallback' | 'error';
  }>({ char, stage: 'primary' });

  const stage = loadState.char === char ? loadState.stage : 'primary';
  const code = getTwemojiCode(char);
  const fallbackCode = code
    ? code
        .split('-')
        .filter((segment) => segment !== 'fe0f')
        .join('-')
    : '';
  const hasDistinctFallback = Boolean(fallbackCode && fallbackCode !== code);
  const src =
    stage === 'fallback' && hasDistinctFallback
      ? buildTwemojiSvgUrl(fallbackCode)
      : buildTwemojiSvgUrl(code);

  if (!src || stage === 'error') {
    return <span className={`inline-block select-none ${className}`}>{char}</span>;
  }

  const computedStyle: React.CSSProperties = {
    ...(size
      ? {
          width: typeof size === 'number' ? `${size}px` : size,
          height: typeof size === 'number' ? `${size}px` : size,
        }
      : {}),
    ...style,
  };

  const handleError: React.ReactEventHandler<HTMLImageElement> = (event) => {
    if (stage === 'primary' && hasDistinctFallback) {
      setLoadState({ char, stage: 'fallback' });
      return;
    }
    setLoadState({ char, stage: 'error' });
    onError?.(event);
  };

  return (
    <img
      src={src}
      alt={alt || char}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={handleError}
      className={`inline-block select-none pointer-events-none object-contain ${className}`}
      style={computedStyle}
      {...rest}
    />
  );
};
