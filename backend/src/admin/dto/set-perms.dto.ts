import { IsObject } from 'class-validator';

export const ADMIN_PERM_KEYS = [
  'moderation',
  'publish_event',
  'publish_news',
  'drafts',
  'checks',
  'archive',
  'education',
  'users',
  'analytics',
  'card_edit',
  'sources'
] as const;

export type AdminPermKey = (typeof ADMIN_PERM_KEYS)[number];

export class SetPermsDto {
  @IsObject()
  perms!: Record<string, boolean>;
}
