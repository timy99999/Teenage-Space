import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { PlannerExtrasService } from './planner-extras.service';
import { PlannerMorning } from './planner-morning.service';
import { PlannerReminder } from './planner-reminder.service';
import { PlannerController } from './planner.controller';
import { PlannerService } from './planner.service';

@Module({
  imports: [AuthModule, PushModule],
  controllers: [PlannerController],
  providers: [PlannerService, PlannerExtrasService, PlannerReminder, PlannerMorning],
  // The bot's buttons under a reminder.
  exports: [PlannerService]
})
export class PlannerModule {}
