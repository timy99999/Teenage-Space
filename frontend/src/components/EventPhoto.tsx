import { useState } from 'react';
import { photoFit, type PhotoFit } from '../lib/photoFit';

interface EventPhotoProps {
  src: string | null;
  alt: string;
  /** Set for cards visible on first paint — skips lazy-loading and raises fetch
   *  priority so this LCP candidate isn't deprioritised behind off-screen images. */
  priority?: boolean;
}

/** Единственная точка, через которую на сайт попадают фото постов (карточки,
 *  главная, модалка, новости), поэтому правило кадрирования живёт здесь. */
export function EventPhoto({ src, alt, priority }: EventPhotoProps) {
  // Слот всегда 3:4. Фото близкого формата обрезаем по слоту, а горизонтальное
  // или сильно вытянутое показываем целиком — пустоту закрывает размытая увеличенная
  // копия того же фото (пока оно грузится — синий фон слота, --ts-photo-bg).
  // См. photoFit: там же граница, после которой обрезка перестаёт быть безобидной.
  const [fit, setFit] = useState<PhotoFit>('cover');

  if (src) {
    // Через ref, а не только onLoad: у фото из кеша load успевает пройти до
    // навешивания обработчика, и тогда остался бы дефолтный 'cover'.
    const measure = (img: HTMLImageElement | null) => {
      if (img?.complete) setFit(photoFit(img.naturalWidth, img.naturalHeight));
    };
    const photo = (
      <img
        src={src}
        alt={alt}
        ref={measure}
        onLoad={(e) => measure(e.currentTarget)}
        className={fit === 'contain' ? 'ts-photo-main' : undefined}
        style={{ objectFit: fit }}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
      />
    );
    if (fit !== 'contain') return photo;
    // Same URL, so the browser fetches it once; the copy is decorative only.
    return (
      <>
        <img src={src} alt="" aria-hidden="true" className="ts-photo-blur" />
        {photo}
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
