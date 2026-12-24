import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested
} from 'class-validator';
import type { Repeat } from './recurrence';

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A real YYYY-MM-DD date, or null. */
function IsDay(): PropertyDecorator {
  return (target, key) => {
    ValidateIf((_, v) => v !== null)(target, key as string);
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Неверная дата' })(target, key as string);
    IsISO8601({ strict: true }, { message: 'Неверная дата' })(target, key as string);
  };
}

/** HH:MM, or null. */
function IsTime(): PropertyDecorator {
  return (target, key) => {
    ValidateIf((_, v) => v !== null)(target, key as string);
    Matches(TIME, { message: 'Неверное время' })(target, key as string);
  };
}

export class SubtaskDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120, { message: 'Подзадача: от 1 до 120 символов' })
  title!: string;

  @IsBoolean()
  done!: boolean;
}

export class ReminderDto {
  @IsIn(['day', 'deadline'])
  anchor!: 'day' | 'deadline';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7 * 24 * 60)
  minutesBefore?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  daysBefore?: number;

  @IsOptional()
  @Matches(TIME, { message: 'Неверное время напоминания' })
  time?: string;
}

export class TaskDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120, { message: 'Название: от 1 до 120 символов' })
  title!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(2000, { message: 'Заметка: не больше 2000 символов' })
  notes!: string;

  @IsDay()
  day!: string | null;

  @IsTime()
  startTime!: string | null;

  @IsDay()
  deadlineDay!: string | null;

  @IsTime()
  deadlineTime!: string | null;

  @IsInt()
  @Min(1)
  @Max(3)
  priority!: number;

  @IsIn(['none', 'daily', 'weekly', 'monthly'])
  repeat!: Repeat;

  @IsArray()
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  weekdays!: number[];

  @IsDay()
  repeatUntil!: string | null;

  @IsArray()
  @ArrayMaxSize(20, { message: 'Не больше 20 подзадач' })
  @ValidateNested({ each: true })
  @Type(() => SubtaskDto)
  subtasks!: SubtaskDto[];

  @IsArray()
  @ArrayMaxSize(3, { message: 'Не больше трёх напоминаний' })
  @ValidateNested({ each: true })
  @Type(() => ReminderDto)
  reminders!: ReminderDto[];

  /** The catalogue event it prepares for; left as it is when absent. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  eventId?: string | null;
}

export class TasksDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20, { message: 'Не больше 20 задач за раз' })
  @ValidateNested({ each: true })
  @Type(() => TaskDto)
  tasks!: TaskDto[];
}

export class MoveDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  ids!: string[];

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Неверная дата' })
  @IsISO8601({ strict: true }, { message: 'Неверная дата' })
  day!: string;
}

export class PlannerSettingsDto {
  @IsBoolean()
  remindBot!: boolean;

  @IsBoolean()
  remindPush!: boolean;

  @IsOptional()
  @IsBoolean()
  lessonsOn?: boolean;

  /** When to send the plan of the day; null = never. */
  @IsOptional()
  @Matches(TIME, { message: 'Неверное время' })
  morningTime?: string | null;
}
