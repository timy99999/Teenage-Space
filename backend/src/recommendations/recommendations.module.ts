import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import { ProfileModule } from '../profile/profile.module';
import { RecommendationNotifier } from './recommendation-notifier.service';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [AuthModule, EventsModule, ProfileModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService, RecommendationNotifier]
})
export class RecommendationsModule {}
