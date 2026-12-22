import { Injectable } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { EventsService } from '../events/events.service';
import { QueryEventsDto } from '../events/query-events.dto';
import { ProfileService } from '../profile/profile.service';
import { ageFrom, matchEvent } from './matcher';

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly events: EventsService,
    private readonly profiles: ProfileService
  ) {}

  /** The catalogue under the caller's own filters, narrowed to what suits them. */
  async list(user: User, query: QueryEventsDto) {
    const profile = await this.profiles.getOrCreate(user);
    if (!profile.interests.length) return [];

    const person = { interests: profile.interests, age: ageFrom(profile.birthDate) };
    const hits = (await this.events.list(query)).flatMap((event) => {
      const match = matchEvent(event, person);
      return match ? [{ event, score: match.score }] : [];
    });
    // events.list already sorted by deadline, or by priority then newest. The sort is
    // stable, so that order survives as the tiebreaker between equal scores.
    if (query.sort !== 'deadline') hits.sort((a, b) => b.score - a.score);
    return hits.map((hit) => hit.event);
  }
}
