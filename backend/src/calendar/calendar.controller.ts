import { Controller, Delete, Get, HttpCode, Param, Put, UseGuards } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { CalendarService } from './calendar.service';

@Controller('calendar')
@UseGuards(SupabaseAuthGuard)
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.calendar.list(user.id);
  }

  @Put(':eventId')
  @HttpCode(204)
  add(@CurrentUser() user: User, @Param('eventId') eventId: string) {
    return this.calendar.add(user.id, eventId);
  }

  @Delete(':eventId')
  @HttpCode(204)
  remove(@CurrentUser() user: User, @Param('eventId') eventId: string) {
    return this.calendar.remove(user.id, eventId);
  }
}
