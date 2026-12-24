import { BadRequestException, PipeTransform } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';

export const MAX_HABITS = 7;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class HabitDto {
  @Transform(trim)
  @IsString()
  @Length(1, 60, { message: 'Название: от 1 до 60 символов' })
  title!: string;

  /** ISO weekdays, 1 = Monday; all seven = every day. */
  @IsArray()
  @ArrayMinSize(1, { message: 'Выберите хотя бы один день недели' })
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  weekdays!: number[];

  /** Number in the site's palette; one per habit of a full tracker. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_HABITS)
  color?: number;
}

export class CreateHabitsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Добавьте хотя бы одну привычку' })
  @ArrayMaxSize(MAX_HABITS, { message: `Можно вести не больше ${MAX_HABITS} привычек` })
  @ValidateNested({ each: true })
  @Type(() => HabitDto)
  habits!: HabitDto[];
}

export const REMIND = ['off', 'bot', 'push'] as const;
export type Remind = (typeof REMIND)[number];

export class RemindDto {
  @IsIn(REMIND)
  remind!: Remind;
}

/** A real date written as YYYY-MM-DD. */
export class DayPipe implements PipeTransform<string | undefined, string | undefined> {
  transform(value: string | undefined) {
    if (value === undefined) return undefined;
    const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) {
      throw new BadRequestException('Неверная дата');
    }
    return value;
  }
}
