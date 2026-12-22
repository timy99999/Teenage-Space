import { ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { INTEREST_KEYS } from '../common/interests';
import { IsLooseUrl } from '../common/url';

export class UpdateProfileDto {
  @IsOptional()
  @Matches(/^[A-Za-z0-9_]{4,15}$/, { message: 'Username: латиница, цифры и _, от 4 до 15 символов' })
  username?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsString()
  birthDate?: string;

  @IsOptional()
  @IsLooseUrl()
  avatarUrl?: string;

  @IsOptional()
  @IsIn(['light', 'dark'])
  theme?: 'light' | 'dark';

  @IsOptional()
  notifOptIn?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(INTEREST_KEYS, { each: true, message: 'Неизвестный интерес' })
  interests?: string[];

  @IsOptional()
  @IsBoolean()
  policyAccepted?: boolean;
}
