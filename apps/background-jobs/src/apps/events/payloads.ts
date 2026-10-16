import type { ActorIdentityRow } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { CircleEventType, EventCircle, EventInstall, QueuedAppEvent } from "./types";
import {
  REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH,
  REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH,
} from "@reintersect/api/apps";
import { getOpenInWorkspacePermalink } from "@reintersect/effect/schema";
import { AppLifecycleEventSchema, enqueueAppLifecycleDelivery } from "@reintersect/effect/services";
import { actorIdentity, appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, Schema } from "effect";

const ELLIPSIS = "…";

const truncate = (max: number) => (text: string) =>
  text.length <= max ? text : `${text.slice(0, max - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;

export const eventTitle = truncate(REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH);

export const eventText = truncate(REINTERSECT_APP_EVENT_TEXT_MAX_LENGTH);

export const eventCircle = (circle: EventCircle) => ({
  circleId: circle.id,
  circleName: eventTitle(circle.name),
});

export const eventAuthor = (actor: ActorIdentityRow) => {
  const identity = actorIdentity(actor);

  return {
    id: identity.id,
    kind: identity.kind,
    memberId: Option.getOrNull(identity.memberId),
    displayName: eventTitle(identity.name),
  };
};

export const workspaceLink = (circle: EventCircle, path: string) =>
  getOpenInWorkspacePermalink({ origin: appUrl, workspaceId: circle.orgId, path });

export const projectedText = (
  type: Parameters<typeof convertToPlainText>[0],
  content: JSONContent,
) =>
  convertToPlainText(type, content).pipe(
    Effect.catchTag("ConvertToTextError", () =>
      Effect.logWarning("Could not project app event text", { type }).pipe(Effect.as("")),
    ),
  );

interface QueueAppEventOptions {
  readonly installs: ReadonlyArray<EventInstall>;
  readonly type: CircleEventType;
  readonly data: unknown;
}

export const queueAppEvent = Effect.fn("appEvents.queue")(function* ({
  installs,
  type,
  data,
}: QueueAppEventOptions) {
  if (!Array.isNonEmptyReadonlyArray(installs)) return Array.empty<QueuedAppEvent>();

  const event = Schema.decodeUnknownOption(AppLifecycleEventSchema)({ type, data });

  if (Option.isNone(event)) {
    yield* Effect.logWarning("Dropped an app event whose payload does not match its schema", {
      type,
    });

    return Array.empty<QueuedAppEvent>();
  }

  return Array.map(installs, ({ id }): QueuedAppEvent => ({ installId: id, event: event.value }));
});

export const enqueueAppEvents = (events: ReadonlyArray<QueuedAppEvent>) =>
  Effect.forEach(events, enqueueAppLifecycleDelivery, { discard: true });
