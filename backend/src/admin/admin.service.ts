import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { randomUUID } from 'crypto';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  AGE_UNKNOWN_LABEL,
  EducationTrackRow,
  EventRow,
  mapEducationTrack,
  mapEvent,
  mapMaterial,
  mapNews,
  mapSubmissionAdmin,
  MaterialRow,
  NewsRow,
  SubmissionAdminRow
} from '../common/mappers';
import { UpdateSubmissionDto } from './dto/update-submission.dto';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { CreateNewsDto } from './dto/create-news.dto';
import { CreateEducationTrackDto } from './dto/create-education-track.dto';
import { UpdateEducationTrackDto } from './dto/update-education-track.dto';
import { CreateMaterialDto } from './dto/create-material.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';

/** What the age columns hold for an event whose organizer does not state the age. */
export const UNKNOWN_AGE = { ageMin: 0, ageMax: 99 };

/** Only the super admin may publish an event without an age; others may keep one already set. */
export function assertMayLeaveAgeUnknown(ageUnknown: boolean | undefined, isSuperAdmin: boolean, already = false) {
  if (ageUnknown && !isSuperAdmin && !already) {
    throw new ForbiddenException('Оставить возраст неуказанным может только главный админ');
  }
}

export function deriveAgeLabel(min: number, max: number, unknown = false): string {
  if (unknown) return AGE_UNKNOWN_LABEL;
  if (min <= 0 && max >= 99) return 'Любой';
  if (min === max) return `${min}`;
  if (max >= 99) return `${min}+`;
  return `${min}–${max}`;
}

export function deriveShortDesc(description: string): string {
  const trimmed = description.trim();
  if (trimmed.length <= 140) return trimmed;
  return `${trimmed.slice(0, 139).trimEnd()}…`;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly push: PushService
  ) {}

  async listSubmissions(status?: string) {
    let query = this.supabase.client.from('submissions').select('*').order('created_at', { ascending: false });
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw error;
    const rows = data as SubmissionAdminRow[];
    const submitters = await this.profilesByIds(rows.map((r) => r.user_id));
    return rows.map((r) => mapSubmissionAdmin(r, submitters.get(r.user_id)));
  }

  /** username/email for each given id — so an admin screen can show who's behind a
   *  submission or a publish. Failures degrade to an empty map rather than 500. */
  private async profilesByIds(ids: string[]) {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map<string, { username: string | null; email: string | null }>();
    if (unique.length === 0) return map;
    const { data, error } = await this.supabase.client
      .from('profiles')
      .select('id, username, email')
      .in('id', unique);
    if (error) return map;
    for (const p of data as { id: string; username: string | null; email: string | null }[]) {
      map.set(p.id, { username: p.username, email: p.email });
    }
    return map;
  }

  /** Who published this card and when — plus, for an event that came from a user's
   *  submission, who applied and when. Surfaced only to the super admin (see
   *  SuperAdminGuard on the controller route). */
  async getEventPublishInfo(id: string) {
    const { data: event, error } = await this.supabase.client
      .from('events')
      .select('created_at, published_by')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!event) throw new NotFoundException('Событие не найдено');

    const { data: submission } = await this.supabase.client
      .from('submissions')
      .select('user_id, created_at')
      .eq('published_event_id', id)
      .maybeSingle();

    const row = event as { created_at: string; published_by: string | null };
    const sub = submission as { user_id: string; created_at: string } | null;
    const profiles = await this.profilesByIds([row.published_by, sub?.user_id].filter(Boolean) as string[]);

    return {
      publishedBy: row.published_by ? profiles.get(row.published_by) ?? null : null,
      publishedAt: row.created_at,
      submission: sub
        ? { submittedBy: profiles.get(sub.user_id) ?? null, submittedAt: sub.created_at }
        : null
    };
  }

  /** Same as above, for news — which has no submission flow. */
  async getNewsPublishInfo(id: string) {
    const { data: news, error } = await this.supabase.client
      .from('news')
      .select('created_at, published_by')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!news) throw new NotFoundException('Новость не найдена');

    const row = news as { created_at: string; published_by: string | null };
    const profiles = row.published_by ? await this.profilesByIds([row.published_by]) : new Map();

    return {
      publishedBy: row.published_by ? profiles.get(row.published_by) ?? null : null,
      publishedAt: row.created_at
    };
  }

  async updateSubmission(id: string, dto: UpdateSubmissionDto) {
    const patch: Record<string, unknown> = {};
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.imageUrl !== undefined) patch.image_url = dto.imageUrl;
    if (dto.category !== undefined) patch.category = dto.category;
    if (dto.themes !== undefined) patch.themes = dto.themes;
    if (dto.modes !== undefined) patch.modes = dto.modes;
    if (dto.ageMin !== undefined) patch.age_min = dto.ageMin;
    if (dto.ageMax !== undefined) patch.age_max = dto.ageMax;
    if (dto.format !== undefined) patch.format = dto.format;
    if (dto.price !== undefined) patch.price = dto.price;
    if (dto.cost !== undefined) patch.cost = dto.cost;
    if (dto.charity !== undefined) patch.charity = dto.charity;
    if (dto.level !== undefined) patch.level = dto.level;
    if (dto.internshipPlace !== undefined) patch.internship_place = dto.internshipPlace;
    if (dto.internshipPay !== undefined) patch.internship_pay = dto.internshipPay;
    if (dto.volunteerKind !== undefined) patch.volunteer_kind = dto.volunteerKind;
    if (dto.eventDate !== undefined) patch.event_date = dto.eventDate;
    if (dto.eventDateEnd !== undefined) patch.event_date_end = dto.eventDateEnd;
    if (dto.eventTime !== undefined) patch.event_time = dto.eventTime;
    if (dto.deadlineDate !== undefined) patch.deadline_date = dto.deadlineDate;
    if (dto.address !== undefined) patch.address = dto.address;
    if (dto.audience !== undefined) patch.audience = dto.audience;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.registrationUrl !== undefined) patch.registration_url = dto.registrationUrl;
    if (dto.extraLinks !== undefined) patch.extra_links = dto.extraLinks;
    if (dto.instagram !== undefined) patch.instagram = dto.instagram;
    if (dto.telegram !== undefined) patch.telegram = dto.telegram;
    if (dto.whatsapp !== undefined) patch.whatsapp = dto.whatsapp;

    const { data, error } = await this.supabase.client
      .from('submissions')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return mapSubmissionAdmin(data as SubmissionAdminRow);
  }

  async publishSubmission(id: string, dto: CreateEventDto, publishedBy: string) {
    const { data: submission, error: subError } = await this.supabase.client
      .from('submissions')
      .select('id, user_id, title')
      .eq('id', id)
      .maybeSingle();
    if (subError) throw subError;
    if (!submission) throw new NotFoundException('Заявка не найдена');

    const event = await this.insertEvent(dto, publishedBy);

    const { error: updateError } = await this.supabase.client
      .from('submissions')
      .update({ status: 'approved', published_event_id: event.id })
      .eq('id', id);
    if (updateError) throw updateError;

    await this.push.submissionDecided({ ...submission, title: event.title }, event.id);
    return event;
  }

  async createEvent(dto: CreateEventDto, publishedBy: string, id?: string) {
    return this.insertEvent(dto, publishedBy, id);
  }

  private async insertEvent(dto: CreateEventDto, publishedBy: string, id: string = randomUUID()) {
    const categories = dto.categories?.length ? dto.categories : dto.category ? [dto.category] : [];
    const { data: event, error: eventError } = await this.supabase.client
      .from('events')
      .insert({
        id,
        title: dto.title,
        category: categories[0] ?? dto.category,
        categories,
        themes: dto.themes ?? [],
        modes: dto.modes ?? [],
        age_min: dto.ageUnknown ? UNKNOWN_AGE.ageMin : dto.ageMin,
        age_max: dto.ageUnknown ? UNKNOWN_AGE.ageMax : dto.ageMax,
        age_label: deriveAgeLabel(dto.ageMin, dto.ageMax, dto.ageUnknown),
        price: dto.price,
        cost: dto.cost || null,
        charity: dto.charity ?? false,
        level: dto.level,
        internship_place: dto.internshipPlace ?? null,
        internship_pay: dto.internshipPay ?? null,
        volunteer_kind: dto.volunteerKind ?? null,
        format: dto.format,
        event_date: dto.eventDate || null,
        event_date_end: dto.eventDateEnd || null,
        event_time: dto.eventTime || null,
        deadline_date: dto.deadlineDate || null,
        place: dto.address ?? '',
        audience: dto.audience || null,
        short_desc: deriveShortDesc(dto.description),
        description: dto.description,
        organizer_name: dto.organizerName || null,
        organizer_url: dto.organizerUrl || null,
        priority: dto.priority ?? 1,
        instagram: dto.instagram || null,
        registration_url: dto.registrationUrl || null,
        extra_links: dto.extraLinks ?? [],
        telegram: dto.telegram || null,
        is_past: false,
        image_url: dto.imageUrl,
        published_by: publishedBy
      })
      .select('*')
      .single();
    if (eventError) throw eventError;
    await this.cache.clear();
    return mapEvent(event as EventRow);
  }

  async updateEvent(id: string, dto: UpdateEventDto, isSuperAdmin: boolean) {
    const patch: Record<string, unknown> = {};
    if (dto.imageUrl !== undefined) patch.image_url = dto.imageUrl;
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.categories !== undefined) {
      patch.categories = dto.categories;
      if (dto.categories.length) patch.category = dto.categories[0];
    } else if (dto.category !== undefined) {
      patch.category = dto.category;
    }
    if (dto.themes !== undefined) patch.themes = dto.themes;
    if (dto.modes !== undefined) patch.modes = dto.modes;
    if (dto.ageMin !== undefined) patch.age_min = dto.ageMin;
    if (dto.ageMax !== undefined) patch.age_max = dto.ageMax;
    if (dto.format !== undefined) patch.format = dto.format;
    if (dto.price !== undefined) patch.price = dto.price;
    if (dto.cost !== undefined) patch.cost = dto.cost || null;
    if (dto.charity !== undefined) patch.charity = dto.charity;
    if (dto.level !== undefined) patch.level = dto.level;
    if (dto.internshipPlace !== undefined) patch.internship_place = dto.internshipPlace;
    if (dto.internshipPay !== undefined) patch.internship_pay = dto.internshipPay;
    if (dto.volunteerKind !== undefined) patch.volunteer_kind = dto.volunteerKind;
    if (dto.eventDate !== undefined) patch.event_date = dto.eventDate || null;
    if (dto.eventDateEnd !== undefined) patch.event_date_end = dto.eventDateEnd || null;
    if (dto.eventTime !== undefined) patch.event_time = dto.eventTime || null;
    if (dto.deadlineDate !== undefined) patch.deadline_date = dto.deadlineDate || null;
    if (dto.address !== undefined) patch.place = dto.address ?? '';
    if (dto.audience !== undefined) patch.audience = dto.audience || null;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.organizerName !== undefined) patch.organizer_name = dto.organizerName || null;
    if (dto.organizerUrl !== undefined) patch.organizer_url = dto.organizerUrl || null;
    if (dto.priority !== undefined) patch.priority = dto.priority;
    if (dto.registrationUrl !== undefined) patch.registration_url = dto.registrationUrl || null;
    if (dto.extraLinks !== undefined) patch.extra_links = dto.extraLinks;
    if (dto.instagram !== undefined) patch.instagram = dto.instagram || null;
    if (dto.telegram !== undefined) patch.telegram = dto.telegram || null;

    if (dto.ageUnknown || dto.ageMin !== undefined || dto.ageMax !== undefined) {
      const { data: current, error: currentError } = await this.supabase.client
        .from('events')
        .select('age_min, age_max, age_label')
        .eq('id', id)
        .single();
      if (currentError) throw currentError;
      const ageMin = dto.ageMin ?? (current as { age_min: number }).age_min;
      const ageMax = dto.ageMax ?? (current as { age_max: number }).age_max;
      const already = (current as { age_label: string }).age_label === AGE_UNKNOWN_LABEL;
      assertMayLeaveAgeUnknown(dto.ageUnknown, isSuperAdmin, already);
      if (dto.ageUnknown) {
        patch.age_min = UNKNOWN_AGE.ageMin;
        patch.age_max = UNKNOWN_AGE.ageMax;
      }
      patch.age_label = deriveAgeLabel(ageMin, ageMax, dto.ageUnknown);
    }
    if (dto.description !== undefined) patch.short_desc = deriveShortDesc(dto.description);

    const { data, error } = await this.supabase.client.from('events').update(patch).eq('id', id).select('*').single();
    if (error) throw error;
    await this.cache.clear();
    return mapEvent(data as EventRow);
  }

  async listArchivedEvents() {
    const { data, error } = await this.supabase.client.from('events').select('*').eq('archived', true).order('title');
    if (error) throw error;
    return (data as EventRow[]).map(mapEvent);
  }

  async archiveEvent(id: string) {
    const { error } = await this.supabase.client.from('events').update({ archived: true }).eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async unarchiveEvent(id: string) {
    const { error } = await this.supabase.client.from('events').update({ archived: false }).eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async moveEventToVoting(id: string) {
    const { error } = await this.supabase.client.from('events').update({ is_past: true, archived: false }).eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async deleteEvent(id: string) {
    await this.supabase.client.from('submissions').update({ published_event_id: null }).eq('published_event_id', id);
    const { error } = await this.supabase.client.from('events').delete().eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async createEducationTrack(dto: CreateEducationTrackDto) {
    const { data, error } = await this.supabase.client
      .from('education_tracks')
      .insert({ id: randomUUID(), title: dto.title, intro: dto.intro ?? '' })
      .select('*')
      .single();
    if (error) throw error;
    await this.cache.clear();
    return mapEducationTrack(data as EducationTrackRow);
  }

  async updateEducationTrack(id: string, dto: UpdateEducationTrackDto) {
    const patch: Record<string, unknown> = {};
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.intro !== undefined) patch.intro = dto.intro;

    const { data, error } = await this.supabase.client
      .from('education_tracks')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    await this.cache.clear();
    return mapEducationTrack(data as EducationTrackRow);
  }

  async deleteEducationTrack(id: string) {
    await this.supabase.client.from('materials').delete().eq('track', id);
    const { error } = await this.supabase.client.from('education_tracks').delete().eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async createMaterial(dto: CreateMaterialDto) {
    const { data, error } = await this.supabase.client
      .from('materials')
      .insert({
        id: randomUUID(),
        track: dto.track,
        title: dto.title,
        meta: dto.meta,
        body: dto.body,
        sort_order: dto.sortOrder ?? 0
      })
      .select('*')
      .single();
    if (error) throw error;
    await this.cache.clear();
    return mapMaterial(data as MaterialRow);
  }

  async updateMaterial(id: string, dto: UpdateMaterialDto) {
    const patch: Record<string, unknown> = {};
    if (dto.track !== undefined) patch.track = dto.track;
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.meta !== undefined) patch.meta = dto.meta;
    if (dto.body !== undefined) patch.body = dto.body;
    if (dto.sortOrder !== undefined) patch.sort_order = dto.sortOrder;

    const { data, error } = await this.supabase.client.from('materials').update(patch).eq('id', id).select('*').single();
    if (error) throw error;
    await this.cache.clear();
    return mapMaterial(data as MaterialRow);
  }

  async deleteMaterial(id: string) {
    const { error } = await this.supabase.client.from('materials').delete().eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async createNews(dto: CreateNewsDto, publishedBy: string) {
    const { data, error } = await this.supabase.client
      .from('news')
      .insert({
        id: randomUUID(),
        title: dto.title,
        event_date: dto.eventDate,
        short_desc: dto.shortDesc,
        image_url: dto.imageUrl ?? null,
        link_title: dto.linkTitle || null,
        link_url: dto.linkUrl || null,
        published_by: publishedBy
      })
      .select('*')
      .single();
    if (error) throw error;
    await this.cache.clear();
    return mapNews(data as NewsRow);
  }

  async deleteNews(id: string) {
    const { error } = await this.supabase.client.from('news').delete().eq('id', id);
    if (error) throw error;
    await this.cache.clear();
  }

  async rejectSubmission(id: string) {
    const { data, error } = await this.supabase.client
      .from('submissions')
      .update({ status: 'rejected' })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    await this.push.submissionDecided(data, null);
    return mapSubmissionAdmin(data as SubmissionAdminRow);
  }

  async analytics() {
    const usersTotal = await this.count('profiles');
    const bannedTotal = await this.count('profiles', { is_banned: true });
    const eventsUpcoming = await this.count('events', { is_past: false });
    const eventsPast = await this.count('events', { is_past: true });
    const favoritesTotal = await this.count('favorites');
    const submissionsPending = await this.count('submissions', { status: 'pending' });
    const submissionsApproved = await this.count('submissions', { status: 'approved' });
    const submissionsRejected = await this.count('submissions', { status: 'rejected' });

    const { data: ratingRows, error: ratingsError } = await this.supabase.client.from('ratings').select('value');
    if (ratingsError) throw ratingsError;
    const ratingValues = ((ratingRows ?? []) as { value: number }[]).map((r) => r.value);
    const ratingsAvg = ratingValues.length ? ratingValues.reduce((a, b) => a + b, 0) / ratingValues.length : null;

    return {
      usersTotal,
      bannedTotal,
      eventsTotal: eventsUpcoming + eventsPast,
      eventsUpcoming,
      eventsPast,
      favoritesTotal,
      ratingsTotal: ratingValues.length,
      ratingsAvg,
      submissions: { pending: submissionsPending, approved: submissionsApproved, rejected: submissionsRejected }
    };
  }

  private async count(table: string, match?: Record<string, unknown>) {
    let query = this.supabase.client.from(table).select('*', { count: 'exact', head: true });
    if (match) query = query.match(match);
    const { count, error } = await query;
    if (error) throw error;
    return count ?? 0;
  }
}
