import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { PersonalEventsController } from './personal-events.controller';
import { PersonalEventsService } from './personal-events.service';

@Module({
  imports: [AuthModule],
  controllers: [CalendarController, PersonalEventsController],
  providers: [CalendarService, PersonalEventsService]
})
export class CalendarModule {}
