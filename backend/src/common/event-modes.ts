import { applyDecorators } from '@nestjs/common';
import { ArrayUnique, IsArray, IsIn, IsOptional } from 'class-validator';

/** Where an event takes place. Both at once means hybrid. */
export const EVENT_MODES = ['online', 'offline'] as const;
export type EventMode = (typeof EVENT_MODES)[number];

/** DTO decorator for an optional `modes` list. */
export const IsEventModes = () =>
  applyDecorators(IsOptional(), IsArray(), ArrayUnique(), IsIn(EVENT_MODES, { each: true, message: 'Неизвестный формат' }));
