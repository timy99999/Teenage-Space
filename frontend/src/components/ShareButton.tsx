import { useShare } from '../hooks/useShare';
import { trackFeature } from '../lib/tracking';
import { ShareIcon } from './ShareIcon';

interface ShareButtonProps {
  url: string;
  title: string;
  className?: string;
}

export function ShareButton({ url, title, className = '' }: ShareButtonProps) {
  const share = useShare();

  const onShare = () => {
    trackFeature('share_click');
    share({ title, url });
  };

  return (
    <button
      type="button"
      className={`ts-fav-btn big ts-share-btn ${className}`.trim()}
      onClick={onShare}
      title="Поделиться"
      aria-label="Поделиться"
    >
      <ShareIcon />
    </button>
  );
}
