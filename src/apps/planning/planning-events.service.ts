import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PlanningConstants as C } from './planning.constants.js';
import { PlanningResponseCodes as Codes } from './planning.response-codes.js';
import {
  eventSlotError,
  type EventSlot,
  type PlanningFrame,
} from './planning-rules.js';
import {
  eventNotFound,
  planningBadRequest,
  planningConflict,
  planningNotFound,
} from './planning-errors.js';
import { planningEventSelect } from './planning.selects.js';
import type {
  CreatePlanningEventDto,
  DetachPlanningEventDto,
  UpdatePlanningEventDto,
} from './dto/planning-event.dto.js';

const eventData = (planningId: string, dto: CreatePlanningEventDto) => ({
  planningId,
  days: dto.days,
  startMinute: dto.startMinute,
  endMinute: dto.endMinute,
  title: dto.title,
  categoryId: dto.categoryId ?? null,
  location: dto.location ?? null,
  description: dto.description ?? null,
});

@Injectable()
export class PlanningEventsService {
  constructor(private prisma: PrismaService) {}

  async create(
    ownerId: string,
    planningId: string,
    dto: CreatePlanningEventDto,
  ) {
    const planning = await this.findOwnedPlanning(ownerId, planningId);
    await this.assertCategoryInPlanning(planningId, dto.categoryId);
    this.assertSlot(dto, planning);
    await this.assertBlocksLimit(this.prisma, planningId, dto.days.length);

    return this.prisma.planningEvent.create({
      data: eventData(planningId, dto),
      select: planningEventSelect,
    });
  }

  async update(
    ownerId: string,
    planningId: string,
    eventId: string,
    dto: UpdatePlanningEventDto,
  ) {
    const planning = await this.findOwnedPlanning(ownerId, planningId);
    const event = await this.prisma.planningEvent.findFirst({
      where: { id: eventId, planningId },
      select: { days: true, startMinute: true, endMinute: true },
    });
    if (!event) throw eventNotFound();

    await this.assertCategoryInPlanning(planningId, dto.categoryId);
    this.assertSlot(
      {
        days: dto.days ?? event.days,
        startMinute: dto.startMinute ?? event.startMinute,
        endMinute: dto.endMinute ?? event.endMinute,
      },
      planning,
    );
    if (dto.days) {
      await this.assertBlocksLimit(
        this.prisma,
        planningId,
        dto.days.length - event.days.length,
      );
    }

    return this.prisma.planningEvent.update({
      where: { id: eventId },
      data: dto,
      select: planningEventSelect,
    });
  }

  // Atomic: the day never leaves the series without its replacement
  async detach(
    ownerId: string,
    planningId: string,
    eventId: string,
    dto: DetachPlanningEventDto,
  ) {
    const planning = await this.findOwnedPlanning(ownerId, planningId);

    return this.prisma.$transaction(async (tx) => {
      // Concurrent detaches of the same series must not overwrite each other's days
      await tx.$queryRaw`SELECT 1 FROM "planning"."events" WHERE "id" = ${eventId}::uuid FOR UPDATE`;
      const series = await tx.planningEvent.findFirst({
        where: { id: eventId, planningId },
        select: { days: true },
      });
      if (!series) throw eventNotFound();
      if (!series.days.includes(dto.day)) {
        throw planningBadRequest(Codes.PLANNING_EVENT_DAY_NOT_IN_SERIES);
      }
      if (series.days.length === 1) {
        throw planningBadRequest(Codes.PLANNING_EVENT_NOT_A_SERIES);
      }

      await this.assertCategoryInPlanning(planningId, dto.event.categoryId);
      this.assertSlot(dto.event, planning);
      await this.assertBlocksLimit(tx, planningId, dto.event.days.length - 1);

      const updated = await tx.planningEvent.update({
        where: { id: eventId },
        data: { days: series.days.filter((d) => d !== dto.day) },
        select: planningEventSelect,
      });
      const event = await tx.planningEvent.create({
        data: eventData(planningId, dto.event),
        select: planningEventSelect,
      });
      return { series: updated, event };
    });
  }

  async remove(ownerId: string, planningId: string, eventId: string) {
    await this.findOwnedPlanning(ownerId, planningId);
    const { count } = await this.prisma.planningEvent.deleteMany({
      where: { id: eventId, planningId },
    });
    if (count === 0) throw eventNotFound();
    return { message: 'Event deleted', code: Codes.PLANNING_EVENT_DELETED };
  }

  async clear(ownerId: string, planningId: string) {
    await this.findOwnedPlanning(ownerId, planningId);
    const { count } = await this.prisma.planningEvent.deleteMany({
      where: { planningId },
    });
    return {
      message: 'Planning cleared',
      code: Codes.PLANNING_CLEARED,
      params: { count },
    };
  }

  private async findOwnedPlanning(ownerId: string, planningId: string) {
    const planning = await this.prisma.planning.findFirst({
      where: { id: planningId, ownerId },
      select: {
        firstDay: true,
        dayCount: true,
        startMinute: true,
        endMinute: true,
      },
    });
    if (!planning) throw planningNotFound();
    return planning;
  }

  private assertSlot(slot: EventSlot, planning: PlanningFrame) {
    const error = eventSlotError(slot, planning);
    if (error) throw planningBadRequest(error.code, error.params);
  }

  // The limit counts displayed blocks: one per day of each event
  private async assertBlocksLimit(
    db: Prisma.TransactionClient,
    planningId: string,
    added: number,
  ) {
    if (added <= 0) return;
    const events = await db.planningEvent.findMany({
      where: { planningId },
      select: { days: true },
    });
    const total = events.reduce((sum, e) => sum + e.days.length, 0);
    if (total + added > C.MAX_EVENTS_PER_PLANNING) {
      throw planningConflict(Codes.PLANNING_LIMIT_EVENTS, {
        max: C.MAX_EVENTS_PER_PLANNING,
      });
    }
  }

  private async assertCategoryInPlanning(
    planningId: string,
    categoryId: string | null | undefined,
  ) {
    if (!categoryId) return;
    const category = await this.prisma.planningCategory.findFirst({
      where: { id: categoryId, planningId },
      select: { id: true },
    });
    if (!category) {
      throw planningBadRequest(Codes.PLANNING_CATEGORY_NOT_IN_PLANNING);
    }
  }
}
