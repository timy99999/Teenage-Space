import { Transform } from 'class-transformer';

/**
 * The one vocabulary behind user interests (profiles.interests) and event themes
 * (events.themes / submissions.themes).
 *
 * Labels live with the UIs that show them: frontend/src/data/constants.ts and
 * bot/bars/vocab.py. The three services deploy from separate roots and can't import a
 * shared file, so bot/tests/test_interests_sync.py fails CI if the keys drift apart.
 */
export const INTEREST_KEYS = [
  'volunteering',
  'eco',
  'business',
  'it',
  'ai',
  'media',
  'design',
  'science',
  'mun',
  'speaking',
  'exchange',
  'summer',
  'projects',
  'innovation',
  'social_startups',
  'cybersecurity',
  'essay',
  'admission'
] as const;

export type InterestKey = (typeof INTEREST_KEYS)[number];

/** Interests that also claim whole catalogue categories, whether or not the event
 *  itself carries the matching theme. */
export const INTEREST_CATEGORIES: Partial<Record<InterestKey, readonly string[]>> = {
  summer: ['summer'],
  volunteering: ['volunteering']
};

export function isInterestKey(value: unknown): value is InterestKey {
  return (INTEREST_KEYS as readonly unknown[]).includes(value);
}

/** Known keys only, deduplicated. */
export function cleanInterests(values: readonly unknown[] | null | undefined): InterestKey[] {
  return [...new Set((values ?? []).filter(isInterestKey))];
}

/** DTO decorator: drops retired or unknown theme keys instead of rejecting the request,
 *  so a tab opened before a vocabulary change can still submit its form. */
export const KnownThemes = () =>
  Transform(({ value }) => (Array.isArray(value) ? cleanInterests(value) : value));
