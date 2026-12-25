import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { EventReportsService } from './event-reports.service';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [AuthModule, PushModule],
  controllers: [EventsController],
  providers: [EventsService, EventReportsService],
  exports: [EventsService]
})
export class EventsModule {}
