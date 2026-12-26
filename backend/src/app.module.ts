import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CacheModule } from '@nestjs/cache-manager';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { ClientIpThrottlerGuard } from './common/client-ip-throttler.guard';
import { SupabaseModule } from './supabase/supabase.module';
import { AuthModule } from './auth/auth.module';
import { EventsModule } from './events/events.module';
import { NewsModule } from './news/news.module';
import { EducationModule } from './education/education.module';
import { FavoritesModule } from './favorites/favorites.module';
import { CalendarModule } from './calendar/calendar.module';
import { HabitsModule } from './habits/habits.module';
import { PlannerModule } from './planner/planner.module';
import { RatingsModule } from './ratings/ratings.module';
import { ProfileModule } from './profile/profile.module';
import { SubmissionsModule } from './submissions/submissions.module';
import { AdminModule } from './admin/admin.module';
import { CapacityModule } from './capacity/capacity.module';
import { TrafficModule } from './traffic/traffic.module';
import { HealthModule } from './health/health.module';
import { BotModule } from './bot/bot.module';
import { BarsModule } from './bars/bars.module';
import { SeoModule } from './seo/seo.module';
import { PushModule } from './push/push.module';
import { RecommendationsModule } from './recommendations/recommendations.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    CacheModule.register({ ttl: 60000, isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }]),
    SupabaseModule,
    AuthModule,
    EventsModule,
    NewsModule,
    EducationModule,
    FavoritesModule,
    CalendarModule,
    HabitsModule,
    PlannerModule,
    RatingsModule,
    ProfileModule,
    SubmissionsModule,
    AdminModule,
    CapacityModule,
    TrafficModule,
    HealthModule,
    BotModule,
    BarsModule,
    RecommendationsModule,
    PushModule,
    SeoModule
  ],
  providers: [{ provide: APP_GUARD, useClass: ClientIpThrottlerGuard }]
})
export class AppModule {}
