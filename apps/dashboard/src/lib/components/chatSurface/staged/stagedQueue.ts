import type { StagedEntry, StagedEntryFile, StagedTarget } from "./types";
import { Array, Duration, Option, Order, pipe, Record } from "effect";
import { needsFileDetails } from "$lib/components/circleChat/composer/chatUploadNodes";

export const STAGED_QUEUE_WINDOW = Duration.seconds(20);

export interface StagedQueuePlacement {
  readonly queue: string;
  readonly behind: string;
}

interface QueuePlacementOptions {
  readonly entries: ReadonlyArray<StagedEntry>;
  readonly target: StagedTarget;
  readonly now: number;
}

interface ExpiringQueuesOptions {
  readonly entries: ReadonlyArray<StagedEntry>;
  readonly sentBefore: number;
  readonly isRunning: (messageId: string) => boolean;
}

export const byQueueOrder = Order.mapInput(Order.number, ({ order }: StagedEntry) => order);

const byPendingFirst = Order.mapInput(
  Order.boolean,
  ({ state }: StagedEntry) => state !== "pending",
);

export const destinationKey = (target: StagedTarget) =>
  target.kind === "circle"
    ? `circle:${target.teamId}:${target.postId ?? ""}`
    : `direct:${target.toMemberId}`;

const isPending = ({ state }: StagedEntry) => state === "pending";

const holdsQueue = ({ state }: StagedEntry) => state !== "gone";

const chainHead = (members: ReadonlyArray<StagedEntry>) =>
  Array.head(Array.sort(members, Order.combine(byPendingFirst, byQueueOrder)));

export const queuePlacement = ({ entries, target, now }: QueuePlacementOptions) => {
  const destination = destinationKey(target);
  const held = Array.filter(
    entries,
    (entry) => holdsQueue(entry) && destinationKey(entry.target) === destination,
  );

  return pipe(
    held,
    Array.filter(({ sentAt }) => now - sentAt < Duration.toMillis(STAGED_QUEUE_WINDOW)),
    Array.sort(byQueueOrder),
    Array.last,
    Option.flatMap(({ queue }) =>
      pipe(
        chainHead(Array.filter(held, (entry) => entry.queue === queue)),
        Option.map(({ messageId }): StagedQueuePlacement => ({ queue, behind: messageId })),
      ),
    ),
  );
};

export const waitsInQueue = (entry: StagedEntry, entries: ReadonlyArray<StagedEntry>) =>
  Array.some(
    entries,
    (other) =>
      other.messageId !== entry.messageId &&
      holdsQueue(other) &&
      other.queue === entry.queue &&
      other.order < entry.order,
  );

export const queueMembers = (queue: string, entries: ReadonlyArray<StagedEntry>) =>
  pipe(
    entries,
    Array.filter((entry) => entry.queue === queue && isPending(entry)),
    Array.sort(byQueueOrder),
  );

export const nextInQueue = (queue: string, entries: ReadonlyArray<StagedEntry>) =>
  Array.head(queueMembers(queue, entries));

export const isFileReady = ({ kind, node, uploadedId, details }: StagedEntryFile) =>
  node !== undefined ||
  (uploadedId !== undefined && (details !== undefined || !needsFileDetails(kind)));

export const isEntryUploaded = ({ files }: StagedEntry) => Array.every(files, isFileReady);

export const isUnconfirmed = ({ confirmedAt }: StagedEntry) => confirmedAt === undefined;

export const awaitsServerRow = (entry: StagedEntry) =>
  isUnconfirmed(entry) && isEntryUploaded(entry);

export const queueBehind = (entry: StagedEntry, entries: ReadonlyArray<StagedEntry>) =>
  pipe(
    chainHead(
      Array.filter(
        entries,
        (other) =>
          other.messageId !== entry.messageId && holdsQueue(other) && other.queue === entry.queue,
      ),
    ),
    Option.map(({ messageId }) => messageId),
  );

export const expiringQueues = ({ entries, sentBefore, isRunning }: ExpiringQueuesOptions) =>
  pipe(
    entries,
    Array.filter(holdsQueue),
    Array.groupBy(({ queue }) => queue),
    Record.values,
    Array.map((members) =>
      pipe(
        members,
        Array.sort(byQueueOrder),
        Array.takeWhile(
          (entry, index) =>
            entry.sentAt < sentBefore &&
            (entry.state === "failed" ||
              ((index > 0 || isUnconfirmed(entry)) && !isRunning(entry.messageId))),
        ),
      ),
    ),
  );

export const hasPendingVideo = ({ files }: StagedEntry) =>
  Array.some(files, ({ kind, node }) => kind === "video" && node === undefined);
