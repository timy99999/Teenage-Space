import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { DayPipe } from '../habits/habits.dto';
import { MoveDto, PlannerSettingsDto, TaskDto } from './planner.dto';
import { PlannerService } from './planner.service';

// One request per tick, and a list is ticked off quickly.
const MARK_THROTTLE = { default: { limit: 240, ttl: 60000 } };

@Controller('planner')
@UseGuards(SupabaseAuthGuard)
export class PlannerController {
  constructor(private readonly planner: PlannerService) {}

  @Get()
  list(@CurrentUser() user: User, @Query('from', DayPipe) from?: string) {
    return this.planner.list(user.id, from);
  }

  @Patch('settings')
  @HttpCode(204)
  saveSettings(@CurrentUser() user: User, @Body() dto: PlannerSettingsDto) {
    return this.planner.saveSettings(user.id, dto);
  }

  @Post('tasks')
  create(@CurrentUser() user: User, @Body() dto: TaskDto) {
    return this.planner.create(user.id, dto);
  }

  @Post('tasks/move')
  @HttpCode(204)
  move(@CurrentUser() user: User, @Body() dto: MoveDto) {
    return this.planner.move(user.id, dto.ids, dto.day);
  }

  @Put('tasks/:id')
  update(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TaskDto) {
    return this.planner.update(user.id, id, dto);
  }

  @Delete('tasks/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.planner.remove(user.id, id);
  }

  @Put('tasks/:id/done/:day')
  @HttpCode(204)
  @Throttle(MARK_THROTTLE)
  done(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Param('day', DayPipe) day: string) {
    return this.planner.done(user.id, id, day);
  }

  /** Takes back both «done» and «skip». */
  @Delete('tasks/:id/done/:day')
  @HttpCode(204)
  @Throttle(MARK_THROTTLE)
  reopen(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Param('day', DayPipe) day: string) {
    return this.planner.reopen(user.id, id, day);
  }

  @Put('tasks/:id/skip/:day')
  @HttpCode(204)
  skip(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Param('day', DayPipe) day: string) {
    return this.planner.skip(user.id, id, day);
  }
}
