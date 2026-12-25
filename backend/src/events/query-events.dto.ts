import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  INTERNSHIP_PAYS,
  INTERNSHIP_PLACES,
  VOLUNTEER_KINDS,
  type InternshipPay,
  type InternshipPlace,
  type VolunteerKind
} from '../common/mappers';

export class QueryEventsDto {
  @IsOptional()
  @IsIn(['upcoming', 'past', 'all'])
  scope: 'upcoming' | 'past' | 'all' = 'upcoming';

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  categories?: string;

  /** Drops events tagged with this category — used to keep internships out of the
   *  unfiltered "Все" catalog view while still showing them under their own tab. */
  @IsOptional()
  @IsString()
  excludeCategory?: string;

  @IsOptional()
  @IsString()
  themes?: string;

  /** Comma-separated `online` / `offline`; both means either. */
  @IsOptional()
  @IsString()
  modes?: string;

  @IsOptional()
  @IsIn(['free', 'paid'])
  price?: 'free' | 'paid';

  @IsOptional()
  @IsIn(['local', 'intl'])
  level?: 'local' | 'intl';

  @IsOptional()
  @IsIn(INTERNSHIP_PLACES)
  internshipPlace?: InternshipPlace;

  @IsOptional()
  @IsIn(INTERNSHIP_PAYS)
  internshipPay?: InternshipPay;

  @IsOptional()
  @IsIn(VOLUNTEER_KINDS)
  volunteerKind?: VolunteerKind;

  // MaxLength is a size guard only — a malformed but short value (e.g. "abc") is
  // still accepted here and silently ignored by the service's regex, matching the
  // frontend's "ignore junk from stale links" behaviour.
  @IsOptional()
  @IsString()
  @MaxLength(11)
  age?: string;

  /**
   * Free-text search over title + description. Used by the "Возможности" catalog only
   * (news / education are out of scope). LIKE metacharacters are escaped downstream.
   */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  /**
   * `new` — newest first (default). `deadline` — soonest registration deadline first.
   * Anything unrecognised (a stale or hand-edited link) falls back to `new` rather
   * than 400-ing, matching how `age` / `themes` treat junk values.
   */
  @Transform(({ value }) => (value === 'deadline' ? 'deadline' : 'new'))
  @IsString()
  sort: 'new' | 'deadline' = 'new';
}
