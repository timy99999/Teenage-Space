import { INTEREST_CATEGORIES, InterestKey, cleanInterests } from '../common/interests';
import { todayInBishkek } from '../common/bishkek';

/** What we know about the person. New signals (favourites, views, …) belong here. */
export interface RecommendationProfile {
  interests: readonly string[];
  /** Full years; null when the profile has no usable birth date. */
  age: number | null;
}

export interface RecommendableEvent {
  categories: readonly string[];
  themes: readonly string[];
  ageMin: number | null;
  ageMax: number | null;
}

export interface RecommendationMatch {
  /** Higher is better. Currently the number of matched interests. */
  score: number;
  matched: InterestKey[];
}

function ageFits(event: RecommendableEvent, age: number | null): boolean {
  // ageMax 0 is the form's "never filled in", not a real bound.
  if (age === null || event.ageMin === null || !event.ageMax) return true;
  return event.ageMin <= age && age <= event.ageMax;
}

/**
 * The single definition of "this event suits this person", shared by the site's
 * «Рекомендованные» and Барс's direct messages so the two can never disagree.
 * Returns null when the event should not be recommended.
 */
export function matchEvent(event: RecommendableEvent, profile: RecommendationProfile): RecommendationMatch | null {
  if (!ageFits(event, profile.age)) return null;
  const matched = cleanInterests(profile.interests).filter(
    (key) =>
      event.themes.includes(key) || (INTEREST_CATEGORIES[key] ?? []).some((c) => event.categories.includes(c))
  );
  return matched.length ? { score: matched.length, matched } : null;
}

export function ageFrom(birthDate: string | null, today = todayInBishkek()): number | null {
  const born = /^(\d{4})-(\d{2}-\d{2})/.exec(birthDate ?? '');
  if (!born) return null;
  const age = Number(today.slice(0, 4)) - Number(born[1]) - (today.slice(5) < born[2] ? 1 : 0);
  // A mistyped year must not silently hide the whole catalogue.
  return age >= 5 && age <= 100 ? age : null;
}
