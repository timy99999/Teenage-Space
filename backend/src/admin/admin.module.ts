import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { ChecksAdminController } from './checks-admin.controller';
import { ChecksAdminService } from './checks-admin.service';
import { DraftsAdminController } from './drafts-admin.controller';
import { DraftsAdminService } from './drafts-admin.service';
import { LinkCheckerService } from './link-checker.service';
import { SourcesAdminController } from './sources-admin.controller';
import { SourcesAdminService } from './sources-admin.service';
import { UsersAdminController } from './users-admin.controller';
import { UsersAdminService } from './users-admin.service';

@Module({
  imports: [AuthModule, PushModule],
  controllers: [AdminController, UsersAdminController, SourcesAdminController, DraftsAdminController, ChecksAdminController],
  providers: [AdminService, UsersAdminService, SourcesAdminService, DraftsAdminService, ChecksAdminService, LinkCheckerService]
})
export class AdminModule {}
