import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { SaveSourceDto } from './dto/source.dto';

interface SourceRow {
  id: string;
  name: string;
  url: string;
  categories: string[];
  region: string;
  languages: string[];
  access: 'auto' | 'manual';
  check_every_days: number;
  note: string;
  enabled: boolean;
  last_checked_at: string | null;
}

function mapSource(r: SourceRow) {
  return {
    id: r.id,
    name: r.name,
    url: r.url,
    categories: r.categories,
    region: r.region,
    languages: r.languages,
    access: r.access,
    checkEveryDays: r.check_every_days,
    note: r.note,
    enabled: r.enabled,
    lastCheckedAt: r.last_checked_at
  };
}

function toRow(dto: SaveSourceDto) {
  return {
    name: dto.name,
    url: dto.url,
    categories: dto.categories,
    region: dto.region,
    languages: dto.languages,
    access: dto.access,
    check_every_days: dto.checkEveryDays,
    note: dto.note,
    ...(dto.enabled === undefined ? {} : { enabled: dto.enabled })
  };
}

@Injectable()
export class SourcesAdminService {
  constructor(private readonly supabase: SupabaseService) {}

  async list() {
    const { data, error } = await this.supabase.client.from('event_sources').select('*').order('name');
    if (error) throw error;
    return (data as SourceRow[]).map(mapSource);
  }

  async create(dto: SaveSourceDto) {
    const { data, error } = await this.supabase.client.from('event_sources').insert(toRow(dto)).select('*').single();
    if (error) this.fail(error);
    return mapSource(data as SourceRow);
  }

  update(id: string, dto: SaveSourceDto) {
    return this.patch(id, toRow(dto));
  }

  setEnabled(id: string, enabled: boolean) {
    return this.patch(id, { enabled });
  }

  markChecked(id: string) {
    return this.patch(id, { last_checked_at: new Date().toISOString() });
  }

  async remove(id: string) {
    const { error } = await this.supabase.client.from('event_sources').delete().eq('id', id);
    if (error) throw error;
  }

  private async patch(id: string, values: Record<string, unknown>) {
    const { data, error } = await this.supabase.client
      .from('event_sources')
      .update(values)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) this.fail(error);
    if (!data) throw new NotFoundException('Источник не найден');
    return mapSource(data as SourceRow);
  }

  private fail(error: { code?: string }): never {
    if (error.code === '23505') throw new ConflictException('Источник с такой ссылкой уже есть');
    throw error;
  }
}
