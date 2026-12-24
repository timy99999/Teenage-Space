import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { HabitReminder } from './habit-reminder.service';
import { HabitsController } from './habits.controller';
import { HabitsService } from './habits.service';

@Module({
  imports: [AuthModule, PushModule],
  controllers: [HabitsController],
  providers: [HabitsService, HabitReminder]
})
export class HabitsModule {}
