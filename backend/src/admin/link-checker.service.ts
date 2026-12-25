import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { checkLink } from '../common/check-link';
import { EventRow, mapEvent } from '../common/mappers';
import { SupabaseService } from '../supabase/supabase.service';

const PARALLEL = 8;
/** A site that may only be down for now is reported from the second failure in a row. */
const FAILS_TO_REPORT = 2;

interface LinkRow {
  url: string;
  problem: string | null;
  fails: number;
  ignored: boolean;
}

export interface BrokenLink {
  label: string;
  url: string;
  problem: string;
}

/** Telegram and Instagram are left out: they answer the same for pages that do not exist. */
export function eventLinks(event: ReturnType<typeof mapEvent>): { label: string; url: string }[] {
  const links = [
    { label: 'Регистрация', url: event.registrationUrl },
    ...event.extraLinks.map((l) => ({ label: l.title || 'Ссылка', url: l.url })),
    { label: 'Организатор', url: event.organizerUrl }
  ];
  return links.filter((l, i): l is { label: string; url: string } => !!l.url && links.findIndex((x) => x.url === l.url) === i);
}

@Injectable()
export class LinkCheckerService {
  private readonly logger = new Logger(LinkCheckerService.name);
  private running: Promise<void> | null = null;

  constructor(private readonly supabase: SupabaseService) {}

  @Cron('30 19 * * *') // 01:30 in Asia/Bishkek
  async daily() {
    try {
      await this.run();
    } catch (e) {
      this.logger.error(`Link check failed: ${e instanceof Error ? e.message : JSON.stringify(e)}`);
    }
  }

  /** Checks every link of the published events; a second call joins the one under way. */
  run(): Promise<void> {
    this.running ??= this.checkAll().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Broken links by url. */
  async broken(): Promise<Map<string, string>> {
    const rows = await this.rows();
    return new Map(
      rows.filter((r) => r.problem && r.fails >= FAILS_TO_REPORT && !r.ignored).map((r) => [r.url, r.problem!])
    );
  }

  async ignore(url: string) {
    const { error } = await this.supabase.client.from('event_link_checks').update({ ignored: true }).eq('url', url);
    if (error) throw error;
  }

  private async rows(): Promise<LinkRow[]> {
    const { data, error } = await this.supabase.client.from('event_link_checks').select('url, problem, fails, ignored');
    if (error) throw error;
    return data as LinkRow[];
  }

  private async checkAll() {
    const db = this.supabase.client;
    const { data, error } = await db.from('events').select('*').eq('archived', false).eq('is_past', false);
    if (error) throw error;
    const urls = new Set((data as EventRow[]).flatMap((e) => eventLinks(mapEvent(e)).map((l) => l.url)));
    const before = new Map((await this.rows()).map((r) => [r.url, r]));

    const queue = [...urls];
    const checked: (LinkRow & { checked_at: string })[] = [];
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let url = queue.pop(); url !== undefined; url = queue.pop()) {
          const problem = await checkLink(url);
          const old = before.get(url);
          checked.push({
            url,
            problem: problem?.text ?? null,
            fails: !problem ? 0 : problem.sure ? FAILS_TO_REPORT : (old?.fails ?? 0) + 1,
            ignored: !!problem && (old?.ignored ?? false),
            checked_at: new Date().toISOString()
          });
        }
      })
    );
    if (checked.length) {
      const { error: saveError } = await db.from('event_link_checks').upsert(checked);
      if (saveError) throw saveError;
    }
    // One by one: many long urls would not fit into one request.
    for (const url of before.keys()) {
      if (urls.has(url)) continue;
      const { error: deleteError } = await db.from('event_link_checks').delete().eq('url', url);
      if (deleteError) throw deleteError;
    }
  }
}
