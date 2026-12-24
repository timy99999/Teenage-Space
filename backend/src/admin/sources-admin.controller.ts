import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { PermissionGuard } from '../auth/permission.guard';
import { RequirePerm } from '../auth/require-perm.decorator';
import { SourcesAdminService } from './sources-admin.service';
import { SaveSourceDto, SetSourceEnabledDto } from './dto/source.dto';

@Controller('admin/sources')
@UseGuards(SupabaseAuthGuard, AdminGuard, PermissionGuard)
@RequirePerm('sources')
export class SourcesAdminController {
  constructor(private readonly sources: SourcesAdminService) {}

  @Get()
  list() {
    return this.sources.list();
  }

  @Post()
  create(@Body() dto: SaveSourceDto) {
    return this.sources.create(dto);
  }

  @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveSourceDto) {
    return this.sources.update(id, dto);
  }

  @Patch(':id/enabled')
  setEnabled(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetSourceEnabledDto) {
    return this.sources.setEnabled(id, dto.enabled);
  }

  @Post(':id/checked')
  markChecked(@Param('id', ParseUUIDPipe) id: string) {
    return this.sources.markChecked(id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.sources.remove(id);
  }
}
