import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { CacheInterceptor, CacheTTL } from '@nestjs/cache-manager';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { EventReportsService } from './event-reports.service';
import { EventsService } from './events.service';
import { QueryEventsDto } from './query-events.dto';
import { ReportEventDto } from './report-event.dto';

// s-maxage lets any shared cache / CDN in front of the API hold it too; the long
// stale-while-revalidate means a client or proxy keeps serving the last good copy
// for up to a day while the backend is briefly unreachable.
const CACHE_CONTROL = 'public, max-age=60, s-maxage=60, stale-while-revalidate=86400';

@Controller('events')
@UseInterceptors(CacheInterceptor)
@CacheTTL(60000)
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly reports: EventReportsService
  ) {}

  @Get()
  @Header('Cache-Control', CACHE_CONTROL)
  list(@Query() query: QueryEventsDto) {
    return this.events.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', CACHE_CONTROL)
  findOne(@Param('id') id: string) {
    return this.events.findOne(id);
  }

  @Post(':id/reports')
  @HttpCode(204)
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  report(@Param('id') id: string, @Body() { message }: ReportEventDto, @CurrentUser() user: User) {
    return this.reports.create(id, message, user.id);
  }
}
