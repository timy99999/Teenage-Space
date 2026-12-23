import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/supabase-user.decorator';
import { EndpointDto, PushSettingsDto, SubscribeDto } from './push.dto';
import { PushService } from './push.service';

@Controller('push')
@UseGuards(SupabaseAuthGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get()
  status(@CurrentUser() user: User) {
    return this.push.status(user.id);
  }

  @Patch('settings')
  @HttpCode(204)
  updateSettings(@CurrentUser() user: User, @Body() dto: PushSettingsDto) {
    return this.push.updateSettings(user.id, dto);
  }

  @Post('subscribe')
  @HttpCode(204)
  subscribe(@CurrentUser() user: User, @Body() dto: SubscribeDto) {
    return this.push.subscribe(user.id, dto);
  }

  @Post('unsubscribe')
  @HttpCode(204)
  unsubscribe(@CurrentUser() user: User, @Body() dto: EndpointDto) {
    return this.push.unsubscribe(user.id, dto.endpoint);
  }
}
