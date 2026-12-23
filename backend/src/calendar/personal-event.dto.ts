import { Transform } from 'class-transformer';
import { IsISO8601, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PersonalEventDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Неверная дата' })
  @IsISO8601({ strict: true }, { message: 'Неверная дата' })
  day!: string;

  /** HH:MM, or null when no time is set. */
  @ValidateIf((_, v) => v !== null)
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Неверное время' })
  time!: string | null;

  @Transform(trim)
  @IsString()
  @Length(1, 120, { message: 'Название: от 1 до 120 символов' })
  title!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(2000, { message: 'Описание: не больше 2000 символов' })
  description!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value))
  @Matches(/^#[0-9a-f]{6}$/, { message: 'Неверный цвет' })
  color!: string;
}
