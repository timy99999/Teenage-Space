import type { EventMode } from './event-modes';
import { cleanInterests } from './interests';
import { normalizeKgPhone, whatsappLink } from './phone';

export interface ExtraLinkRow {
  title: string | null;
  url: string;
}

/** Internships only: in Bishkek or abroad. */
export const INTERNSHIP_PLACES = ['bishkek', 'abroad'] as const;
export type InternshipPlace = (typeof INTERNSHIP_PLACES)[number];

/** Internships only: paid or unpaid (a stipend counts as paid). */
export const INTERNSHIP_PAYS = ['paid', 'unpaid'] as const;
export type InternshipPay = (typeof INTERNSHIP_PAYS)[number];

/** Volunteering only: joining a team for long, or helping at one event. */
export const VOLUNTEER_KINDS = ['team', 'event'] as const;
export type VolunteerKind = (typeof VOLUNTEER_KINDS)[number];

export interface EventRow {
  id: string;
  title: string;
  category: string;
  categories: string[] | null;
  themes: string[];
  modes: EventMode[] | null;
  age_min: number;
  age_max: number;
  age_label: string;
  price: 'free' | 'paid';
  cost: string | null;
  charity: boolean;
  level: 'local' | 'intl';
  internship_place?: InternshipPlace | null;
  internship_pay?: InternshipPay | null;
  volunteer_kind?: VolunteerKind | null;
  format: string;
  event_date: string | null;
  event_date_end: string | null;
  event_time: string | null;
  deadline_date: string | null;
  place: string;
  audience: string | null;
  short_desc: string;
  description: string;
  instagram: string | null;
  registration_url: string | null;
  extra_links: ExtraLinkRow[] | null;
  organizer_name: string | null;
  organizer_url: string | null;
  priority?: number | null;
  telegram: string | null;
  is_past: boolean;
  archived: boolean;
  image_url: string | null;
  created_at: string;
  published_by: string | null;
}

/** Stored in age_label (with the range 0–99, so age filters still let the event through)
 *  when the organizer does not state the age. */
export const AGE_UNKNOWN_LABEL = 'Возраст не указан';

export function mapEvent(row: EventRow) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    categories: row.categories?.length ? row.categories : row.category ? [row.category] : [],
    themes: row.themes ?? [],
    modes: row.modes ?? [],
    ageMin: row.age_min,
    ageMax: row.age_max,
    ageLabel: row.age_label,
    ageUnknown: row.age_label === AGE_UNKNOWN_LABEL,
    price: row.price,
    cost: row.cost,
    charity: row.charity,
    level: row.level,
    internshipPlace: row.internship_place ?? null,
    internshipPay: row.internship_pay ?? null,
    volunteerKind: row.volunteer_kind ?? null,
    format: row.format,
    eventDate: row.event_date,
    eventDateEnd: row.event_date_end,
    eventTime: row.event_time,
    deadlineDate: row.deadline_date,
    place: row.place,
    audience: row.audience,
    short: row.short_desc,
    description: row.description,
    instagram: row.instagram,
    registrationUrl: row.registration_url,
    extraLinks: row.extra_links ?? [],
    organizerName: row.organizer_name,
    organizerUrl: row.organizer_url,
    priority: row.priority ?? 1,
    telegram: row.telegram,
    isPast: row.is_past,
    archived: row.archived,
    imageUrl: row.image_url
  };
}

export interface NewsRow {
  id: string;
  title: string;
  event_date: string;
  short_desc: string;
  image_url: string | null;
  link_title: string | null;
  link_url: string | null;
  created_at: string;
  published_by: string | null;
}

export function mapNews(row: NewsRow) {
  return {
    id: row.id,
    title: row.title,
    date: row.event_date,
    short: row.short_desc,
    imageUrl: row.image_url,
    linkTitle: row.link_title,
    linkUrl: row.link_url
  };
}

export interface EducationTrackRow {
  id: string;
  title: string;
  intro: string;
  sort_order: number;
}

export function mapEducationTrack(row: EducationTrackRow) {
  return {
    id: row.id,
    title: row.title,
    intro: row.intro,
    sortOrder: row.sort_order
  };
}

export interface MaterialRow {
  id: string;
  track: string;
  title: string;
  meta: string;
  body: string[];
  sort_order: number;
}

export function mapMaterial(row: MaterialRow) {
  return {
    id: row.id,
    track: row.track,
    title: row.title,
    meta: row.meta,
    body: row.body ?? [],
    sortOrder: row.sort_order
  };
}

export type AdminPerms = Record<string, boolean>;

export interface ProfileRow {
  id: string;
  username: string;
  name: string;
  last_name: string;
  birth_date: string | null;
  email: string | null;
  avatar_url: string | null;
  theme: 'light' | 'dark';
  notif_opt_in: boolean;
  interests: string[] | null;
  name_changed_at: string | null;
  username_changed_at: string | null;
  policy_accepted_at: string | null;
  created_at: string;
  role: 'user' | 'admin' | 'super_admin';
  is_banned: boolean;
  admin_perms: AdminPerms | null;
  ban_expires_at: string | null;
  ban_reason: string | null;
  banned_at: string | null;
}

export function mapProfile(row: ProfileRow) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    lastName: row.last_name,
    birthDate: row.birth_date,
    email: row.email,
    avatarUrl: row.avatar_url,
    theme: row.theme,
    notifOptIn: row.notif_opt_in,
    interests: cleanInterests(row.interests),
    nameChangedAt: row.name_changed_at,
    usernameChangedAt: row.username_changed_at,
    policyAcceptedAt: row.policy_accepted_at,
    role: row.role,
    isBanned: row.is_banned,
    adminPerms: row.admin_perms ?? {}
  };
}

export function mapAdminUser(row: ProfileRow) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    lastName: row.last_name,
    email: row.email,
    avatarUrl: row.avatar_url,
    birthDate: row.birth_date,
    createdAt: row.created_at,
    role: row.role,
    isBanned: row.is_banned,
    adminPerms: row.admin_perms ?? {},
    banExpiresAt: row.ban_expires_at,
    banReason: row.ban_reason,
    bannedAt: row.banned_at
  };
}

export interface SubmissionRow {
  id: string;
  title: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export function mapSubmission(row: SubmissionRow) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    createdAt: row.created_at
  };
}

export interface SubmissionAdminRow extends SubmissionRow {
  user_id: string;
  category: string | null;
  themes: string[];
  modes: EventMode[] | null;
  age_min: number | null;
  age_max: number | null;
  format: string | null;
  price: 'free' | 'paid' | null;
  cost: string | null;
  charity: boolean;
  level: 'local' | 'intl' | null;
  internship_place?: InternshipPlace | null;
  internship_pay?: InternshipPay | null;
  volunteer_kind?: VolunteerKind | null;
  event_date: string | null;
  event_date_end: string | null;
  event_time: string | null;
  deadline_date: string | null;
  address: string | null;
  audience: string | null;
  description: string | null;
  registration_url: string | null;
  extra_links: ExtraLinkRow[] | null;
  instagram: string | null;
  telegram: string | null;
  whatsapp: string | null;
  published_event_id: string | null;
  image_url: string | null;
}

/** The bits of the submitter's profile an admin needs to see who sent a
 *  submission. Looked up separately — submissions.user_id points at auth.users,
 *  not profiles, so PostgREST can't embed it. */
export interface SubmitterInfo {
  username: string | null;
  email: string | null;
}

export function mapSubmissionAdmin(row: SubmissionAdminRow, submitter?: SubmitterInfo | null) {
  return {
    id: row.id,
    userId: row.user_id,
    submitterUsername: submitter?.username ?? null,
    submitterEmail: submitter?.email ?? null,
    title: row.title,
    category: row.category,
    themes: row.themes ?? [],
    modes: row.modes ?? [],
    ageMin: row.age_min,
    ageMax: row.age_max,
    format: row.format,
    price: row.price,
    cost: row.cost,
    charity: row.charity,
    level: row.level,
    internshipPlace: row.internship_place ?? null,
    internshipPay: row.internship_pay ?? null,
    volunteerKind: row.volunteer_kind ?? null,
    eventDate: row.event_date,
    eventDateEnd: row.event_date_end,
    eventTime: row.event_time,
    deadlineDate: row.deadline_date,
    address: row.address,
    audience: row.audience,
    description: row.description,
    registrationUrl: row.registration_url,
    extraLinks: row.extra_links ?? [],
    instagram: row.instagram,
    telegram: row.telegram,
    // Show the +996-normalised form when the raw value parses, so pre-existing
    // submissions read the same as new ones.
    whatsapp: normalizeKgPhone(row.whatsapp)?.e164 ?? row.whatsapp,
    whatsappLink: whatsappLink(row.whatsapp),
    status: row.status,
    createdAt: row.created_at,
    publishedEventId: row.published_event_id,
    imageUrl: row.image_url
  };
}
