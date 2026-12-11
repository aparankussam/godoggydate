// web/components/packHost/hostDraft.ts
// What the host has chosen so far. The page owns it; the host components get it as props.

import { packDayTitle } from '../../../shared/packDayPlans';
import type { PackDayPlan } from '../../../shared/packDayPlans';
import { PACK_DAY_LIMITS } from '../../../shared/packDay';
import type { PackDayFormat } from '../../../shared/packDay';

export interface HostDraft {
  format: PackDayFormat;
  localDate: string | null;
  localTime: string;
  durationMinutes: number;
  capacity: number;
  placeName: string;
  title: string;
  titleEdited: boolean;
}

export const EMPTY_DRAFT: HostDraft = {
  format: 'pack-walk',
  localDate: null,
  localTime: '09:00',
  durationMinutes: PACK_DAY_LIMITS.defaultDurationMinutes,
  capacity: PACK_DAY_LIMITS.defaultCapacity,
  placeName: '',
  title: '',
  titleEdited: false,
};

/** Applies a change and keeps the written title in step until the host edits it. */
export function patchDraft(draft: HostDraft, patch: Partial<HostDraft>, dogName: string): HostDraft {
  const next = { ...draft, ...patch };
  if (next.titleEdited) return next;
  if (!next.localDate) return { ...next, title: '' };
  return { ...next, title: packDayTitle({ dogName, format: next.format, localDate: next.localDate, localTime: next.localTime }) };
}

export function draftFromPlan(plan: PackDayPlan, placeName: string, dogName: string): HostDraft {
  return patchDraft(
    { ...EMPTY_DRAFT, format: plan.format, localDate: plan.localDate, localTime: plan.localTime, durationMinutes: plan.durationMinutes, capacity: plan.capacity, placeName },
    {},
    dogName,
  );
}
