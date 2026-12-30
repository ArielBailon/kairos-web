// Block notifications (35a): which blocks of a day deserve a notification.
// Pure: no Prisma, no clock, no I/O. Scheduling is 35b.

import type { BlockTag } from "@/lib/block-tags";
import { toMinutes } from "@/lib/blocks";

export type TransitionBlock = { startTime: string; activity: string; tag: BlockTag | null };
export type BlockTransition = { key: string; startTime: string; activity: string; tag: BlockTag };

// Stable per day and start time (block ids change when the day is regenerated).
export const blockNotificationKey = (date: string, startTime: string) => `block:${date}:${startTime}`;

// One transition for the first block of each run of the same tag. A block with
// text and no tag never notifies and ends the run, so coming back to the tag
// after it does. Empty blocks are skipped and do not break a run.
export function blockTransitions(date: string, blocks: TransitionBlock[]): BlockTransition[] {
  const ordered = [...blocks].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
  const out: BlockTransition[] = [];
  let previous: BlockTag | null = null;
  for (const { startTime, activity, tag } of ordered) {
    const text = activity.trim();
    if (tag === null && text === "") continue;
    if (tag !== null && tag !== previous) {
      out.push({ key: blockNotificationKey(date, startTime), startTime, activity: text, tag });
    }
    previous = tag;
  }
  return out;
}
