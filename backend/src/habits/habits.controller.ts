import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { CreateHabitsDto, DayPipe, HabitDto, RemindDto } from './habits.dto';
import { HabitsService } from './habits.service';

// One request per dot: filling in a whole week at once is 49 of them.
const MARK_THROTTLE = { default: { limit: 240, ttl: 60000 } };

@Controller('habits')
@UseGuards(SupabaseAuthGuard)
export class HabitsController {
  constructor(private readonly habits: HabitsService) {}

  /** `week` only sets `monday` in the answer, for pages opened before the grid of days. */
  @Get()
  week(@CurrentUser() user: User, @Query('week', DayPipe) week?: string) {
    return this.habits.week(user.id, week);
  }

  @Post()
  @HttpCode(204)
  create(@CurrentUser() user: User, @Body() dto: CreateHabitsDto) {
    return this.habits.create(user.id, dto.habits);
  }

  @Post('settle')
  @HttpCode(204)
  settle(@CurrentUser() user: User) {
    return this.habits.settle(user.id);
  }

  @Patch('settings')
  @HttpCode(204)
  setRemind(@CurrentUser() user: User, @Body() dto: RemindDto) {
    return this.habits.setRemind(user.id, dto.remind);
  }

  /** A day off: its blanks are neither misses nor the end of a streak. */
  @Put('skips/:day')
  @HttpCode(204)
  skip(@CurrentUser() user: User, @Param('day', DayPipe) day: string) {
    return this.habits.skip(user.id, day);
  }

  @Delete('skips/:day')
  @HttpCode(204)
  unskip(@CurrentUser() user: User, @Param('day', DayPipe) day: string) {
    return this.habits.unskip(user.id, day);
  }

  @Put(':id')
  @HttpCode(204)
  update(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HabitDto) {
    return this.habits.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.habits.remove(user.id, id);
  }

  @Put(':id/marks/:day')
  @HttpCode(204)
  @Throttle(MARK_THROTTLE)
  mark(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Param('day', DayPipe) day: string) {
    return this.habits.mark(user.id, id, day);
  }

  @Delete(':id/marks/:day')
  @HttpCode(204)
  @Throttle(MARK_THROTTLE)
  unmark(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Param('day', DayPipe) day: string) {
    return this.habits.unmark(user.id, id, day);
  }
}
