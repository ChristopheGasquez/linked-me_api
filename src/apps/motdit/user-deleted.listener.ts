import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  UserEvents,
  type UserDeletedEvent,
} from '../../common/events/user-events.js';
import { MotditService } from './motdit.service.js';

@Injectable()
export class MotditUserDeletedListener {
  constructor(private motditService: MotditService) {}

  // suppressErrors: false so a failed purge surfaces as an error instead of
  // leaving orphaned game data silently
  @OnEvent(UserEvents.DELETED, { suppressErrors: false })
  handle({ userId }: UserDeletedEvent) {
    return this.motditService.removeAllOfOwner(userId);
  }
}
