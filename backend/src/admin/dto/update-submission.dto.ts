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

export class UpdateSubmissionDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsLooseUrl()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  category?: string | null;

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
  ageMin?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  ageMax?: number | null;

  @IsOptional()
  @IsString()
  format?: string | null;

  @IsOptional()
  @IsIn(['free', 'paid'])
  price?: 'free' | 'paid' | null;

  @IsOptional()
  @IsString()
  cost?: string | null;

  @IsOptional()
  @IsBoolean()
  charity?: boolean;

  @IsOptional()
  @IsIn(['local', 'intl'])
  level?: 'local' | 'intl' | null;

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
  audience?: string;

  @IsOptional()
  @IsString()
  description?: string;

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

  @IsOptional()
  @IsString()
  whatsapp?: string | null;
}
