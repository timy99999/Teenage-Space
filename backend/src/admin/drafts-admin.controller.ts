import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { PermissionGuard } from '../auth/permission.guard';
import { RequirePerm } from '../auth/require-perm.decorator';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { DraftsAdminService } from './drafts-admin.service';
import { UpdateEventDto } from './dto/update-event.dto';

@Controller('admin/drafts')
@UseGuards(SupabaseAuthGuard, AdminGuard, PermissionGuard)
@RequirePerm('publish_event')
export class DraftsAdminController {
  constructor(private readonly drafts: DraftsAdminService) {}

  @Get()
  list() {
    return this.drafts.list();
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEventDto) {
    return this.drafts.update(id, dto);
  }

  @Post(':id/publish')
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.drafts.publish(id, user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.drafts.remove(id);
  }
}
