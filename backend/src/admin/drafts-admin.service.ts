import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SupabaseService } from '../supabase/supabase.service';
import { AdminService, assertMayLeaveAgeUnknown, deriveAgeLabel, deriveShortDesc, UNKNOWN_AGE } from './admin.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';

/** `check` is a note for the admin about what to verify; it never reaches the published event. */
type Payload = Partial<CreateEventDto> & { check?: string };

interface DraftRow {
  id: string;
  payload: Payload;
  source_url: string | null;
}

/** A draft in the shape of a published event, so the same card and form can show it. */
function mapDraft({ id, payload: p, source_url }: DraftRow) {
  const ageMin = p.ageMin ?? 0;
  const ageMax = p.ageMax ?? 0;
  const description = p.description ?? '';
  return {
    id,
    sourceUrl: source_url,
    missing: missingFields(p),
    optional: optionalFields(p),
    check: p.check ?? null,
    event: {
      id,
      title: p.title ?? '',
      category: p.categories?.[0] ?? p.category ?? '',
      categories: p.categories ?? (p.category ? [p.category] : []),
      themes: p.themes ?? [],
      modes: p.modes ?? [],
      ageMin,
      ageMax,
      ageLabel: ageMax ? deriveAgeLabel(ageMin, ageMax, p.ageUnknown) : 'Возраст не указан',
      ageUnknown: p.ageUnknown === true,
      price: p.price ?? null,
      cost: p.cost ?? null,
      charity: p.charity ?? false,
      level: p.level ?? null,
      internshipPlace: p.internshipPlace ?? null,
      internshipPay: p.internshipPay ?? null,
      volunteerKind: p.volunteerKind ?? null,
      format: p.format ?? '',
      eventDate: p.eventDate || null,
      eventDateEnd: p.eventDateEnd || null,
      eventTime: p.eventTime || null,
      deadlineDate: p.deadlineDate || null,
      place: p.address ?? '',
      audience: p.audience ?? null,
      short: deriveShortDesc(description),
      description,
      instagram: p.instagram ?? null,
      registrationUrl: p.registrationUrl ?? null,
      extraLinks: p.extraLinks ?? [],
      organizerName: p.organizerName ?? null,
      organizerUrl: p.organizerUrl ?? null,
      priority: p.priority ?? 1,
      telegram: p.telegram ?? null,
      isPast: false,
      archived: false,
      imageUrl: p.imageUrl ?? null
    }
  };
}

/** Without these a draft cannot be published. */
export function missingFields(p: Payload): string[] {
  const missing: string[] = [];
  if (!p.imageUrl) missing.push('фото');
  if (!p.title?.trim()) missing.push('название');
  if (!p.categories?.length && !p.category) missing.push('категория');
  if (!p.ageMax) missing.push('возраст');
  if (!p.price) missing.push('стоимость');
  if (!p.level) missing.push('уровень');
  if (!p.format) missing.push('формат');
  if (!p.description?.trim()) missing.push('описание');
  return missing;
}

/** Publishing works without these, but the card is less useful. */
export function optionalFields(p: Payload): string[] {
  const empty: string[] = [];
  const online = !!p.modes?.length && !p.modes.includes('offline');
  if (p.ageUnknown) empty.push('возраст (сейчас «не указан»)');
  if (p.categories?.includes('internship') && !p.internshipPlace) empty.push('где стажировка: в Бишкеке или за границей');
  if (p.categories?.includes('internship') && !p.internshipPay) empty.push('оплачивается ли стажировка');
  if (p.categories?.includes('volunteering') && !p.volunteerKind) empty.push('волонтёрство: набор в команду или на один ивент');
  if (!p.eventDate && !p.deadlineDate) empty.push('дата или дедлайн');
  if (!online && !p.address?.trim()) empty.push('место');
  if (!p.registrationUrl && !p.telegram && !p.instagram) empty.push('ссылка на регистрацию');
  if (!p.organizerName?.trim()) empty.push('организатор');
  return empty;
}

@Injectable()
export class DraftsAdminService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly admin: AdminService
  ) {}

  async list() {
    const { data, error } = await this.supabase.client
      .from('event_drafts')
      .select('id, payload, source_url')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data as DraftRow[]).map(mapDraft);
  }

  async update(id: string, dto: UpdateEventDto, isSuperAdmin: boolean) {
    const row = await this.getRow(id);
    assertMayLeaveAgeUnknown(dto.ageUnknown, isSuperAdmin, row.payload.ageUnknown);
    // The JSON round trip drops the fields the request did not send.
    const payload: Payload = { ...row.payload, ...JSON.parse(JSON.stringify(dto)) };
    if (dto.ageUnknown) Object.assign(payload, UNKNOWN_AGE);
    else if (dto.ageMin !== undefined || dto.ageMax !== undefined) payload.ageUnknown = false;
    const { data, error } = await this.supabase.client
      .from('event_drafts')
      .update({ payload })
      .eq('id', id)
      .select('id, payload, source_url')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Черновик не найден');
    return mapDraft(data as DraftRow);
  }

  async publish(id: string, publishedBy: string) {
    const { check: _check, ...payload } = (await this.getRow(id)).payload;
    const missing = missingFields(payload);
    if (missing.length) throw new BadRequestException(`Заполните перед публикацией: ${missing.join(', ')}`);

    const dto = plainToInstance(CreateEventDto, { category: payload.categories?.[0], ...payload });
    const problems = await validate(dto, { whitelist: true });
    if (problems.length) {
      throw new BadRequestException(`Проверьте поля черновика: ${problems.map((e) => e.property).join(', ')}`);
    }

    let event;
    try {
      event = await this.admin.createEvent(dto, publishedBy, id);
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e;
      await this.remove(id);
      throw new ConflictException('Этот черновик уже опубликован');
    }
    await this.remove(id);
    return event;
  }

  async remove(id: string) {
    const { error } = await this.supabase.client.from('event_drafts').delete().eq('id', id);
    if (error) throw error;
  }

  private async getRow(id: string): Promise<DraftRow> {
    const { data, error } = await this.supabase.client
      .from('event_drafts')
      .select('id, payload, source_url')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Черновик не найден');
    return data as DraftRow;
  }
}
