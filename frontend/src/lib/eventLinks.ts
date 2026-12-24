import type { EventItem } from '../types';
import type { LinkKind } from './tracking';

export function telegramUrl(handle: string): string {
  if (handle.startsWith('http')) return handle;
  return `https://t.me/${handle.replace(/^@/, '')}`;
}

export function instagramUrl(handle: string): string {
  if (handle.startsWith('http')) return handle;
  return `https://instagram.com/${handle.replace(/^@/, '')}`;
}

export interface MainLink {
  url: string;
  label: string;
  kind: LinkKind;
  /** Which field the link came from, so it is not listed a second time next to the button. */
  source: 'registration' | 'extra' | 'telegram' | 'instagram' | 'organizer';
}

/** The link behind an event's main button: registration, or whatever link was filled in instead. */
export function mainLink(event: EventItem): MainLink | null {
  if (event.registrationUrl) {
    return { url: event.registrationUrl, label: 'Регистрация', kind: 'registration', source: 'registration' };
  }
  const extra = event.extraLinks[0];
  if (extra) return { url: extra.url, label: extra.title || 'Ссылка', kind: 'extra_link', source: 'extra' };
  if (event.telegram) return { url: telegramUrl(event.telegram), label: 'Telegram', kind: 'telegram', source: 'telegram' };
  if (event.instagram) {
    return { url: instagramUrl(event.instagram), label: 'Instagram', kind: 'instagram', source: 'instagram' };
  }
  // The analytics have no kind of its own for the organizer's page.
  if (event.organizerUrl) return { url: event.organizerUrl, label: 'Сайт', kind: 'extra_link', source: 'organizer' };
  return null;
}
