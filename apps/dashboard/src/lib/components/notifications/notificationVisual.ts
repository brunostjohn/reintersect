import type { AppAvatar } from "$lib/identity/actorIdentity";
import { profileName } from "@reintersect/effect/clientUtils";
import { Array, Option, pipe, Schema } from "effect";
import { TrimmedNonEmpty } from "$lib/schemas";

interface NotificationVisualOptions {
  avatar: string | null;
  data: unknown;
}

const APP_STREAM_WORKFLOW = "app-stream-activity";

export const INTEGRATION_BLOCK_NOTIFY_WORKFLOW = "integration-block-notify";

const ReplyAuthorSchema = Schema.Struct({
  id: TrimmedNonEmpty,
  kind: Schema.optional(Schema.Literal("member", "app", "imported", "agent", "external")),
  firstName: Schema.optional(Schema.NullOr(Schema.String)),
  lastName: Schema.optional(Schema.NullOr(Schema.String)),
  avatar: Schema.optional(Schema.NullOr(Schema.String)),
});

const NotificationDataSchema = Schema.Struct({
  workflow: TrimmedNonEmpty,
  workflowVariant: Schema.optional(Schema.Literal("single", "multiple")),
  replyAuthors: Schema.optional(Schema.Array(ReplyAuthorSchema)),
});

const AppStreamDataSchema = Schema.Struct({
  workflow: Schema.Literal(APP_STREAM_WORKFLOW),
  appStreamId: TrimmedNonEmpty,
  appStreamName: TrimmedNonEmpty,
  delivery: Schema.Literal("digest", "instant"),
});

const IntegrationBlockDataSchema = Schema.Struct({
  workflow: Schema.Literal(INTEGRATION_BLOCK_NOTIFY_WORKFLOW),
  appId: TrimmedNonEmpty,
  appName: TrimmedNonEmpty,
  appIconAssetId: Schema.optional(Schema.NullOr(Schema.String)),
});

const isReplyWorkflow = (workflow: string | undefined) => workflow === "new-post-activity";

export const toAppAvatar = (url: string | undefined): AppAvatar =>
  url === undefined ? { kind: "glyph" } : { kind: "image", url };

const getReplyAuthors = (
  value: Schema.Schema.Type<typeof NotificationDataSchema>["replyAuthors"],
) =>
  pipe(
    value ?? [],
    Array.map(({ avatar, firstName, id, kind, lastName }) => ({
      avatar: pipe(Schema.decodeUnknownOption(TrimmedNonEmpty)(avatar), Option.getOrUndefined),
      id,
      kind: kind ?? "member",
      name: profileName({ firstName, lastName }),
    })),
  );

export const getNotificationVisual = ({ avatar, data }: NotificationVisualOptions) => {
  const notificationData = pipe(
    Schema.decodeUnknownOption(NotificationDataSchema)(data),
    Option.getOrUndefined,
  );
  const workflow = notificationData?.workflow;
  const replyAuthors = isReplyWorkflow(workflow)
    ? getReplyAuthors(notificationData?.replyAuthors)
    : [];
  const notificationAvatar = pipe(
    Schema.decodeUnknownOption(TrimmedNonEmpty)(avatar),
    Option.getOrUndefined,
  );
  const appStream = pipe(
    Schema.decodeUnknownOption(AppStreamDataSchema)(data),
    Option.map(({ appStreamId, appStreamName, delivery }) => ({
      avatar: toAppAvatar(notificationAvatar),
      delivery,
      id: appStreamId,
      name: appStreamName,
    })),
    Option.getOrUndefined,
  );

  const integrationApp = pipe(
    Schema.decodeUnknownOption(IntegrationBlockDataSchema)(data),
    Option.map(({ appId, appName, appIconAssetId }) => ({
      id: appId,
      name: appName,
      iconAssetId: appIconAssetId || undefined,
    })),
    Option.getOrUndefined,
  );

  return {
    appStream,
    integrationApp,
    notificationAvatar,
    replyAuthors,
    workflow,
    workflowVariant: notificationData?.workflowVariant,
  };
};

export const showsAppIcon = ({
  appStream,
  notificationAvatar,
  replyAuthors,
}: ReturnType<typeof getNotificationVisual>) =>
  notificationAvatar === undefined &&
  (appStream !== undefined ||
    (replyAuthors.length === 1 &&
      replyAuthors[0]?.kind === "app" &&
      replyAuthors[0].avatar === undefined));
