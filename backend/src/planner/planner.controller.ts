import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { addDays, todayInBishkek } from '../common/bishkek';
import { DayPipe } from '../habits/habits.dto';
import { MoveDto, PlannerSettingsDto, TaskDto, TasksDto } from './planner.dto';
import { FocusDto, GoalDoneDto, GoalDto, LessonDto } from './planner-extras.dto';
import { PlannerExtrasService } from './planner-extras.service';
import { PlannerService } from './planner.service';

// One request per tick, and a list is ticked off quickly.
const MARK_THROTTLE = { default: { limit: 240, ttl: 60000 } };

@Controller('planner')
@UseGuards(SupabaseAuthGuard)
export class PlannerController {
  constructor(
    private readonly planner: PlannerService,
    private readonly extras: PlannerExtrasService
  ) {}

  @Get()
  async list(@CurrentUser() user: User, @Query('from', DayPipe) from = addDays(todayInBishkek(), -45)) {
    const [tasks, extras] = await Promise.all([this.planner.list(user.id, from), this.extras.list(user.id, from)]);
    return { ...tasks, ...extras };
  }

  @Patch('settings')
  @HttpCode(204)
  saveSettings(@CurrentUser() user: User, @Body() dto: PlannerSettingsDto) {
    return this.planner.saveSettings(user.id, dto);
  }

  @Post('tasks')
  async create(@CurrentUser() user: User, @Body() dto: TaskDto) {
    return (await this.planner.create(user.id, [dto]))[0];
  }

  @Post('tasks/batch')
  createMany(@CurrentUser() user: User, @Body() dto: TasksDto) {
    return this.planner.create(user.id, dto.tasks);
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

  @Post('goals')
  addGoal(@CurrentUser() user: User, @Body() dto: GoalDto) {
    return this.extras.addGoal(user.id, dto);
  }

  @Patch('goals/:id')
  @HttpCode(204)
  setGoalDone(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GoalDoneDto) {
    return this.extras.setGoalDone(user.id, id, dto.done);
  }

  @Delete('goals/:id')
  @HttpCode(204)
  removeGoal(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.extras.removeGoal(user.id, id);
  }

  @Post('lessons')
  addLesson(@CurrentUser() user: User, @Body() dto: LessonDto) {
    return this.extras.addLesson(user.id, dto);
  }

  @Put('lessons/:id')
  updateLesson(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LessonDto) {
    return this.extras.updateLesson(user.id, id, dto);
  }

  @Delete('lessons/:id')
  @HttpCode(204)
  removeLesson(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.extras.removeLesson(user.id, id);
  }

  @Post('focus')
  @HttpCode(204)
  addFocus(@CurrentUser() user: User, @Body() dto: FocusDto) {
    return this.extras.addFocus(user.id, dto);
  }
}
