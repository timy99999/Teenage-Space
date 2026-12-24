import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { PlannerReminder } from './planner-reminder.service';
import { PlannerController } from './planner.controller';
import { PlannerService } from './planner.service';

@Module({
  imports: [AuthModule, PushModule],
  controllers: [PlannerController],
  providers: [PlannerService, PlannerReminder],
  // The bot's buttons under a reminder.
  exports: [PlannerService]
})
export class PlannerModule {}
