import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { IsLooseUrl } from '../../common/url';
import { ExtraLinkDto } from '../../common/extra-link.dto';
import { IsEventModes, type EventMode } from '../../common/event-modes';
import { KnownThemes } from '../../common/interests';
import {
  INTERNSHIP_PAYS,
  INTERNSHIP_PLACES,
  VOLUNTEER_KINDS,
  type InternshipPay,
  type InternshipPlace,
  type VolunteerKind
} from '../../common/mappers';

export class UpdateEventDto {
  @IsOptional()
  @IsLooseUrl()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @IsOptional()
  @KnownThemes()
  @IsArray()
  themes?: string[];

  @IsEventModes()
  modes?: EventMode[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  ageMin?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  ageMax?: number;

  /** "The organizer does not state the age": replaces ageMin/ageMax. Super admin only. */
  @IsOptional()
  @IsBoolean()
  ageUnknown?: boolean;

  @IsOptional()
  @IsString()
  format?: string;

  @IsOptional()
  @IsIn(['free', 'paid'])
  price?: 'free' | 'paid';

  @IsOptional()
  @IsString()
  cost?: string | null;

  @IsOptional()
  @IsBoolean()
  charity?: boolean;

  @IsOptional()
  @IsIn(['local', 'intl'])
  level?: 'local' | 'intl';

  @IsOptional()
  @IsIn(INTERNSHIP_PLACES)
  internshipPlace?: InternshipPlace | null;

  @IsOptional()
  @IsIn(INTERNSHIP_PAYS)
  internshipPay?: InternshipPay | null;

  @IsOptional()
  @IsIn(VOLUNTEER_KINDS)
  volunteerKind?: VolunteerKind | null;

  @IsOptional()
  @IsString()
  eventDate?: string | null;

  @IsOptional()
  @IsString()
  eventDateEnd?: string | null;

  @IsOptional()
  @IsString()
  eventTime?: string | null;

  @IsOptional()
  @IsString()
  deadlineDate?: string | null;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  audience?: string | null;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  priority?: number;

  @IsOptional()
  @IsString()
  organizerName?: string | null;

  @IsOptional()
  @IsLooseUrl()
  organizerUrl?: string | null;

  @IsOptional()
  @IsLooseUrl()
  registrationUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExtraLinkDto)
  extraLinks?: ExtraLinkDto[];

  @IsOptional()
  @IsString()
  instagram?: string | null;

  @IsOptional()
  @IsString()
  telegram?: string | null;
}
