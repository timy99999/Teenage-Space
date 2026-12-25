import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { AdminGuard } from '../auth/admin.guard';
import { PermissionGuard } from '../auth/permission.guard';
import { RequirePerm } from '../auth/require-perm.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { ChecksAdminService } from './checks-admin.service';
import { DistinctPairDto, IgnoreLinkDto, SaveCheckDto } from './dto/check.dto';
import { LinkCheckerService } from './link-checker.service';

@Controller('admin/checks')
@UseGuards(SupabaseAuthGuard, AdminGuard, PermissionGuard)
@RequirePerm('checks')
export class ChecksAdminController {
  constructor(
    private readonly checks: ChecksAdminService,
    private readonly links: LinkCheckerService
  ) {}

  @Get()
  overview() {
    return this.checks.overview();
  }

  @Post('distinct')
  @HttpCode(204)
  markDistinct(@Body() { a, b }: DistinctPairDto) {
    return this.checks.markDistinct(a, b);
  }

  @Post('links/run')
  @HttpCode(204)
  checkLinks() {
    return this.links.run();
  }

  @Post('links/ignore')
  @HttpCode(204)
  ignoreLink(@Body() { url }: IgnoreLinkDto) {
    return this.links.ignore(url);
  }

  @Delete('reports/:id')
  @HttpCode(204)
  closeReport(@Param('id', ParseUUIDPipe) id: string) {
    return this.checks.closeReport(id);
  }

  @Get(':eventId')
  get(@Param('eventId') eventId: string) {
    return this.checks.get(eventId);
  }

  @Put(':eventId')
  @HttpCode(204)
  save(@Param('eventId') eventId: string, @Body() dto: SaveCheckDto, @CurrentUser() user: User) {
    return this.checks.save(eventId, dto, user.id);
  }
}
