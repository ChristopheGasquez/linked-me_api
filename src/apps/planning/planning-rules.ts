import { PlanningResponseCodes as Codes } from './planning.response-codes.js';

export type PlanningFrame = {
  firstDay: number;
  dayCount: number;
  startMinute: number;
  endMinute: number;
};

export type EventSlot = {
  days: number[];
  startMinute: number;
  endMinute: number;
};

export type RuleError = { code: string; params?: object };

// ISO days of the planning in display order; the sequence may wrap past Sunday
export const planningDays = ({
  firstDay,
  dayCount,
}: Pick<PlanningFrame, 'firstDay' | 'dayCount'>): number[] =>
  Array.from({ length: dayCount }, (_, i) => ((firstDay - 1 + i) % 7) + 1);

export const isDayInPlanning = (
  day: number,
  { firstDay, dayCount }: Pick<PlanningFrame, 'firstDay' | 'dayCount'>,
): boolean => (day - firstDay + 7) % 7 < dayCount;

// First broken rule, null when the slot fits the planning
export function eventSlotError(
  slot: EventSlot,
  frame: PlanningFrame,
): RuleError | null {
  if (slot.endMinute <= slot.startMinute) {
    return { code: Codes.PLANNING_EVENT_INVALID_TIME_RANGE };
  }
  const day = slot.days.find((d) => !isDayInPlanning(d, frame));
  if (day !== undefined) {
    return { code: Codes.PLANNING_EVENT_OUTSIDE_DAYS, params: { day } };
  }
  if (
    slot.startMinute < frame.startMinute ||
    slot.endMinute > frame.endMinute
  ) {
    return { code: Codes.PLANNING_EVENT_OUT_OF_RANGE };
  }
  return null;
}
