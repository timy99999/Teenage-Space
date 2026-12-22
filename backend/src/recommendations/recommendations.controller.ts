import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { QueryEventsDto } from '../events/query-events.dto';
import { RecommendationsService } from './recommendations.service';

// Personal data: unlike /events, never behind CacheInterceptor (it keys on the URL
// alone, which would serve one person's list to the next).
@Controller('recommendations')
@UseGuards(SupabaseAuthGuard)
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() user: User, @Query() query: QueryEventsDto) {
    return this.recommendations.list(user, query);
  }
}
