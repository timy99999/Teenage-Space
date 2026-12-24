import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { TIME, trim } from './planner.dto';

export class GoalDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120, { message: 'Цель: от 1 до 120 символов' })
  title!: string;

  @IsIn(['week', 'month'])
  period!: 'week' | 'month';

  /** Any day of the week or month it is for. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Неверная дата' })
  @IsISO8601({ strict: true }, { message: 'Неверная дата' })
  day!: string;
}

export class GoalDoneDto {
  @IsBoolean()
  done!: boolean;
}

export class LessonDto {
  @Transform(trim)
  @IsString()
  @Length(1, 80, { message: 'Предмет: от 1 до 80 символов' })
  title!: string;

  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @Matches(TIME, { message: 'Укажите время начала' })
  startTime!: string;

  @Matches(TIME, { message: 'Укажите время окончания' })
  endTime!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(40, { message: 'Кабинет: не больше 40 символов' })
  room!: string;
}

export class FocusDto {
  @IsUUID()
  id!: string;

  @IsOptional()
  @IsUUID()
  taskId?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  minutes!: number;

  @IsISO8601()
  finishedAt!: string;
}
