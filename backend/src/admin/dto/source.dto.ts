import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUrl, Length, Max, MaxLength, Min } from 'class-validator';
import { normalizeUrl } from '../../common/url';

/** The whole form of a source: used both to add one and to save an edited one. */
export class SaveSourceDto {
  @IsString()
  @Length(1, 120, { message: 'Укажите название (до 120 символов)' })
  name!: string;

  @Transform(({ value }) => normalizeUrl(value))
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Укажите корректную ссылку' })
  url!: string;

  @IsArray()
  @IsString({ each: true })
  categories!: string[];

  @IsString()
  @MaxLength(80)
  region!: string;

  @IsArray()
  @IsIn(['ru', 'ky', 'en'], { each: true })
  languages!: string[];

  @IsIn(['auto', 'manual'])
  access!: 'auto' | 'manual';

  @IsInt({ message: 'Частота проверки — от 1 до 365 дней' })
  @Min(1, { message: 'Частота проверки — от 1 до 365 дней' })
  @Max(365, { message: 'Частота проверки — от 1 до 365 дней' })
  checkEveryDays!: number;

  @IsString()
  @MaxLength(1000)
  note!: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class SetSourceEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}
