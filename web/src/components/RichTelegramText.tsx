import React, { useState } from 'react';
import { CustomEmojiItem } from '../api/types';

export const TG_EFFECTS: Record<string, { label: string; badge: string }> = {
  '5104841245755180586': { label: '🔥 Огонь', badge: '🔥' },
  '5046509860389126442': { label: '🎉 Конфетти', badge: '🎉' },
  '5159385139981059251': { label: '❤️ Сердца', badge: '❤️' },
};

interface Props {
  html: string;
  emojiLookup?: Record<string, CustomEmojiItem>;
  firstName?: string;
}

const EmojiChip: React.FC<{
  emojiId: string;
  fallback: string;
  item?: CustomEmojiItem;
}> = ({ emojiId, fallback, item }) => {
  const [failed, setFailed] = useState(false);

  if (item && item.thumb_url && !failed) {
    if (item.is_video) {
      return (
        <video
          src={item.thumb_url}
          autoPlay
          loop
          muted
          playsInline
          onError={() => setFailed(true)}
          title={`tg-emoji #${emojiId}`}
          style={{
            width: 21,
            height: 21,
            verticalAlign: '-4px',
            display: 'inline-block',
            margin: '0 1px',
            borderRadius: 4,
          }}
        />
      );
    }
    return (
      <img
        src={item.thumb_url}
        alt={fallback}
        onError={() => setFailed(true)}
        title={`tg-emoji #${emojiId}`}
        style={{
          width: 21,
          height: 21,
          verticalAlign: '-4px',
          display: 'inline-block',
          margin: '0 1px',
          objectFit: 'contain',
        }}
      />
    );
  }

  return (
    <span
      title={`Premium TG Emoji ID: ${emojiId}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 4px',
        borderRadius: 6,
        background: 'rgba(225, 29, 72, 0.16)',
        border: '1px solid rgba(255, 56, 92, 0.34)',
        fontSize: '0.96em',
        margin: '0 1px',
      }}
    >
      {fallback || '✨'}
    </span>
  );
};

const SpoilerSpan: React.FC<{ text: string }> = ({ text }) => {
  const [open, setOpen] = useState(false);
  return (
    <span
      onClick={() => setOpen((v) => !v)}
      title={open ? 'Скрыть спойлер' : 'Нажми, чтобы открыть спойлер'}
      style={{
        cursor: 'pointer',
        padding: '1px 5px',
        borderRadius: 5,
        background: open ? 'rgba(225, 29, 72, 0.16)' : 'rgba(120, 114, 118, 0.36)',
        color: open ? 'inherit' : 'transparent',
        filter: open ? 'none' : 'blur(4px)',
        transition: 'all 0.2s ease',
        userSelect: open ? 'text' : 'none',
      }}
    >
      {text}
    </span>
  );
};

/**
 * Safely renders Telegram HTML subset + `<tg-emoji emoji-id="...">✨</tg-emoji>` + `{{emoji:ID:✨}}`
 */
export const RichTelegramText: React.FC<Props> = ({
  html,
  emojiLookup = {},
  firstName = 'Алексей',
}) => {
  const interpolated = (html || '')
    .replace(/\{first_name\}/g, firstName)
    .replace(/\{\{emoji:([^:}]+):([^}]*)\}\}/g, '<tg-emoji emoji-id="$1">$2</tg-emoji>');

  // Tokenize custom tags: <tg-emoji>, <tg-spoiler>, <blockquote...>, <b>, <i>, <code>, <a href>
  const pattern =
    /(<tg-emoji\s+emoji-id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/tg-emoji>|<tg-spoiler>([\s\S]*?)<\/tg-spoiler>|<blockquote[^>]*>([\s\S]*?)<\/blockquote>|<b>([\s\S]*?)<\/b>|<strong>([\s\S]*?)<\/strong>|<i>([\s\S]*?)<\/i>|<code>([\s\S]*?)<\/code>|<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>)/gi;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keySeq = 0;

  while ((match = pattern.exec(interpolated)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(interpolated.slice(lastIdx, match.index));
    }
    const k = `t-${keySeq++}`;
    if (match[2] !== undefined) {
      const id = match[2];
      const fb = match[3] || '✨';
      nodes.push(<EmojiChip key={k} emojiId={id} fallback={fb} item={emojiLookup[id]} />);
    } else if (match[4] !== undefined) {
      nodes.push(<SpoilerSpan key={k} text={match[4]} />);
    } else if (match[5] !== undefined) {
      nodes.push(
        <blockquote
          key={k}
          style={{
            margin: '6px 0',
            padding: '5px 10px',
            borderLeft: '3px solid #e11d48',
            background: 'rgba(225, 29, 72, 0.10)',
            borderRadius: '0 8px 8px 0',
            fontSize: '0.94em',
          }}
        >
          <RichTelegramText html={match[5]} emojiLookup={emojiLookup} firstName={firstName} />
        </blockquote>
      );
    } else if (match[6] !== undefined || match[7] !== undefined) {
      nodes.push(
        <strong key={k}>
          <RichTelegramText
            html={match[6] ?? match[7] ?? ''}
            emojiLookup={emojiLookup}
            firstName={firstName}
          />
        </strong>
      );
    } else if (match[8] !== undefined) {
      nodes.push(
        <em key={k}>
          <RichTelegramText html={match[8]} emojiLookup={emojiLookup} firstName={firstName} />
        </em>
      );
    } else if (match[9] !== undefined) {
      nodes.push(
        <code
          key={k}
          style={{
            padding: '1px 5px',
            borderRadius: 5,
            background: 'rgba(0,0,0,0.08)',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '0.9em',
          }}
        >
          {match[9]}
        </code>
      );
    } else if (match[10] !== undefined) {
      nodes.push(
        <a
          key={k}
          href={match[10]}
          target="_blank"
          rel="noreferrer"
          style={{ color: '#ff6b81', textDecoration: 'underline', fontWeight: 600 }}
        >
          <RichTelegramText html={match[11] || match[10]} emojiLookup={emojiLookup} firstName={firstName} />
        </a>
      );
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < interpolated.length) {
    nodes.push(interpolated.slice(lastIdx));
  }

  return (
    <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
      {nodes}
    </span>
  );
};
