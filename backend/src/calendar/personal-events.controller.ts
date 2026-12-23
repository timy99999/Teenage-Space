import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { PersonalEventDto } from './personal-event.dto';
import { PersonalEventsService } from './personal-events.service';

@Controller('personal-events')
@UseGuards(SupabaseAuthGuard)
export class PersonalEventsController {
  constructor(private readonly personalEvents: PersonalEventsService) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.personalEvents.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: User, @Body() dto: PersonalEventDto) {
    return this.personalEvents.create(user.id, dto);
  }

  @Put(':id')
  update(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PersonalEventDto) {
    return this.personalEvents.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.personalEvents.remove(user.id, id);
  }
}
