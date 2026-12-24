import React, { useState } from 'react';
import { CustomEmojiItem } from '../../api/types';

interface EmojiThumbProps {
  emoji: CustomEmojiItem;
  size?: number;
}

export const EmojiThumb: React.FC<EmojiThumbProps> = ({ emoji, size = 22 }) => {
  const [failed, setFailed] = useState(false);

  if (!emoji.thumb_url || failed) {
    return (
      <span style={{ fontSize: Math.round(size * 0.82), lineHeight: 1 }}>
        {emoji.emoji || '✨'}
      </span>
    );
  }

  if (emoji.is_video) {
    return (
      <video
        src={emoji.thumb_url}
        autoPlay
        loop
        muted
        playsInline
        onError={() => setFailed(true)}
        style={{ width: size, height: size, objectFit: 'contain', pointerEvents: 'none' }}
      />
    );
  }

  return (
    <img
      src={emoji.thumb_url}
      alt={emoji.emoji || '✨'}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={{ width: size, height: size, objectFit: 'contain', pointerEvents: 'none' }}
    />
  );
};
