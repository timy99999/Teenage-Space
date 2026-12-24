import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { addDays, BISHKEK_UTC_OFFSET_MS, bishkekTime, todayInBishkek } from '../common/bishkek';
import { QUIET_FROM_HOUR } from '../common/quiet-hours';
import { habitsMessage } from '../push/messages';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';

const REMIND_HOUR = 21;
const PAGE = 1000;

interface Target {
  user_id: string;
  remind: 'bot' | 'push';
  telegram_id: number | null;
}

/** In the evening reminds those who asked for it and have not marked everything planned for
 *  the day, through the channel they chose. Checked every few minutes for the same reason as
 *  in PushPlanner: the server may be restarting at 21:00 sharp. */
@Injectable()
export class HabitReminder {
  private readonly logger = new Logger(HabitReminder.name);
  /** The day this process has already dealt with. */
  private done = '';
  private running = false;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly push: PushService
  ) {}

  @Cron('*/5 * * * *')
  async run() {
    const now = Date.now();
    const today = todayInBishkek(now);
    const hour = new Date(now + BISHKEK_UTC_OFFSET_MS).getUTCHours();
    if (this.running || this.done === today || hour < REMIND_HOUR || hour >= QUIET_FROM_HOUR) return;
    this.running = true;
    try {
      await this.remind(today);
      this.done = today;
    } catch (err) {
      this.logger.error('Habit reminders failed', err);
    } finally {
      this.running = false;
    }
  }

  private async remind(today: string) {
    const targets = await this.targets(today);
    const byPush = targets.filter((t) => t.remind === 'push');
    // Without a linked Telegram there is nowhere to write; the page says so.
    const byBot = targets.filter((t) => t.remind === 'bot' && t.telegram_id !== null);

    await this.push.enqueue(
      byPush.map((t) => ({
        user_id: t.user_id,
        kind: 'habits',
        payload: habitsMessage(),
        dedupe_key: `habits:${today}:${t.user_id}`,
        expires_at: bishkekTime(addDays(today, 1), 0).toISOString()
      }))
    );

    for (let i = 0; i < byBot.length; i += 500) {
      const { error } = await this.supabase.client.from('bot_reminders').upsert(
        byBot.slice(i, i + 500).map((t) => ({
          chat_id: t.telegram_id,
          fire_at: new Date().toISOString(),
          kind: 'habits',
          // The bot drops it if it only gets round to sending on another day.
          payload: { day: today },
          dedupe_key: `habits:${today}:${t.telegram_id}`
        })),
        { onConflict: 'dedupe_key', ignoreDuplicates: true }
      );
      if (error) throw error;
    }
    if (targets.length) this.logger.log(`Habit reminders: ${byPush.length} by push, ${byBot.length} by the bot`);
  }

  private async targets(today: string): Promise<Target[]> {
    const rows: Target[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.supabase.client
        .rpc('habits_to_remind', { p_day: today })
        .order('user_id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      const page = (data ?? []) as Target[];
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }
}
