import { useUI } from '../contexts/UIContext';

/** Opens the OS share sheet (copy link / send to an app) via the Web Share API,
 *  falling back to copying the link to the clipboard on browsers that lack it. */
export function useShare() {
  const { flash } = useUI();

  return async (data: { title: string; text?: string; url: string }) => {
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        // Пользователь закрыл системный шит поделиться — ничего не делаем.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(data.url);
      flash('Ссылка скопирована');
    } catch {
      flash('Не удалось скопировать ссылку');
    }
  };
}
