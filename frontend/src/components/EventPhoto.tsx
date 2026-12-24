interface EventPhotoProps {
  src: string | null;
  alt: string;
  /** Set for cards visible on first paint — skips lazy-loading and raises fetch
   *  priority so this LCP candidate isn't deprioritised behind off-screen images. */
  priority?: boolean;
}

/** Единственная точка, через которую на сайт попадают фото постов (карточки,
 *  главная, модалка, новости), поэтому правило показа живёт здесь. */
export function EventPhoto({ src, alt, priority }: EventPhotoProps) {
  // Слот всегда 3:4, но фото никогда не обрезаем: показываем целиком, а пустоту
  // закрывает размытая увеличенная копия того же фото (пока оно грузится — синий
  // фон слота, --ts-photo-bg).
  if (src) {
    const loading = priority ? 'eager' : 'lazy';
    // Same URL, so the browser fetches it once; the copy is decorative only.
    return (
      <>
        <img src={src} alt="" aria-hidden="true" className="ts-photo-blur" loading={loading} />
        <img
          src={src}
          alt={alt}
          className="ts-photo-main"
          style={{ objectFit: 'contain' }}
          loading={loading}
          fetchPriority={priority ? 'high' : undefined}
        />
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
