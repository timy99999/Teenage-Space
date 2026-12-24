import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { TasksDto } from '../../planner/planner.dto';

/**
 * Telegram chat/user ids exceed 2^31 but stay well inside Number.MAX_SAFE_INTEGER,
 * so a JS number is safe; they arrive as strings on the query string.
 */
export class TelegramIdQueryDto {
  @Type(() => Number)
  @IsInt()
  telegramId!: number;
}

export class TelegramIdBodyDto {
  @Type(() => Number)
  @IsInt()
  telegramId!: number;
}

export class BotTasksDto extends TasksDto {
  @Type(() => Number)
  @IsInt()
  telegramId!: number;
}

export class TaskButtonDto extends TelegramIdBodyDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  day?: string | null;
}

export class SnoozeTaskDto extends TaskButtonDto {
  @IsIn(['hour', 'tomorrow'])
  until!: 'hour' | 'tomorrow';
}

export class ConfirmLinkDto {
  @IsString()
  @MaxLength(128)
  token!: string;

  @Type(() => Number)
  @IsInt()
  telegramId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  telegramUsername?: string;
}
