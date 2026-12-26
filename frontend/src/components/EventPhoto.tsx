import { useState } from 'react';
import { sizedSrcSet } from '../lib/sizedImage';

/** How wide a card photo is drawn: two to a row on phones. */
const CARD_SIZES = '(max-width: 720px) 50vw, 300px';

interface EventPhotoProps {
  src: string | null;
  alt: string;
  /** Set for cards visible on first paint — skips lazy-loading and raises fetch
   *  priority so this LCP candidate isn't deprioritised behind off-screen images. */
  priority?: boolean;
  /** `sizes` of the slot, where it is wider than a card. */
  sizes?: string;
}

/** Единственная точка, через которую на сайт попадают фото постов (карточки,
 *  главная, модалка, новости), поэтому правило показа живёт здесь. */
export function EventPhoto({ src, alt, priority, sizes = CARD_SIZES }: EventPhotoProps) {
  // The address whose smaller copies failed to load: it is then shown as uploaded.
  const [unsized, setUnsized] = useState<string | null>(null);

  // Слот всегда 3:4, но фото никогда не обрезаем: показываем целиком, а пустоту
  // закрывает размытая увеличенная копия того же фото (пока оно грузится — синий
  // фон слота, --ts-photo-bg).
  if (src) {
    const loading = priority ? 'eager' : 'lazy';
    const srcSet = src === unsized ? undefined : sizedSrcSet(src);
    const image = {
      src,
      srcSet,
      sizes: srcSet ? sizes : undefined,
      loading,
      fetchPriority: priority ? 'high' : undefined,
      onError: () => setUnsized(src)
    } as const;
    // Same addresses, so the browser fetches it once; the copy is decorative only.
    return (
      <>
        <img {...image} alt="" aria-hidden="true" className="ts-photo-blur" />
        <img {...image} alt={alt} className="ts-photo-main" style={{ objectFit: 'contain' }} />
      </>
    );
  }
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        fontFamily: "'Open Sans', sans-serif",
        fontSize: 12,
        color: '#ffffff',
        opacity: 0.6
      }}
    >
      Фото 3:4
    </div>
  );
}
