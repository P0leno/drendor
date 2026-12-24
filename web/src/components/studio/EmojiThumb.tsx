import React, { useState } from 'react';
import { CustomEmojiItem } from '../../api/types';

interface EmojiThumbProps {
  emoji: CustomEmojiItem;
  size?: number;
}

export const EmojiThumb: React.FC<EmojiThumbProps> = ({ emoji, size = 22 }) => {
  const [attempt, setAttempt] = useState(0);

  if (!emoji.thumb_url || attempt >= 2) {
    return (
      <span style={{ fontSize: Math.round(size * 0.82), lineHeight: 1 }}>
        {emoji.emoji || '✨'}
      </span>
    );
  }

  const src = attempt === 0 ? emoji.thumb_url : `${emoji.thumb_url}?r=1`;

  const handleError = () => {
    if (attempt === 0) {
      window.setTimeout(() => setAttempt(1), 800);
    } else {
      setAttempt(2);
    }
  };

  if (emoji.is_video) {
    return (
      <video
        src={src}
        autoPlay
        loop
        muted
        playsInline
        onError={handleError}
        style={{ width: size, height: size, objectFit: 'contain', pointerEvents: 'none' }}
      />
    );
  }

  return (
    <img
      src={src}
      alt={emoji.emoji || '✨'}
      loading="lazy"
      decoding="async"
      onError={handleError}
      style={{ width: size, height: size, objectFit: 'contain', pointerEvents: 'none' }}
    />
  );
};
