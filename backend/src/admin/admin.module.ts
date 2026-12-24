import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { SourcesAdminController } from './sources-admin.controller';
import { SourcesAdminService } from './sources-admin.service';
import { UsersAdminController } from './users-admin.controller';
import { UsersAdminService } from './users-admin.service';

@Module({
  imports: [AuthModule, PushModule],
  controllers: [AdminController, UsersAdminController, SourcesAdminController],
  providers: [AdminService, UsersAdminService, SourcesAdminService]
})
export class AdminModule {}
