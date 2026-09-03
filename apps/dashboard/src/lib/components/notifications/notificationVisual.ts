import { profileName } from "@reintersect/effect/clientUtils";
import { Array, Option, pipe, Schema } from "effect";
import { TrimmedNonEmpty } from "$lib/schemas";

interface NotificationVisualOptions {
  avatar: string | null;
  data: unknown;
}

const ReplyAuthorSchema = Schema.Struct({
  id: TrimmedNonEmpty,
  firstName: Schema.optional(Schema.NullOr(Schema.String)),
  lastName: Schema.optional(Schema.NullOr(Schema.String)),
  avatar: Schema.optional(Schema.NullOr(Schema.String)),
});

const NotificationDataSchema = Schema.Struct({
  workflow: TrimmedNonEmpty,
  workflowVariant: Schema.optional(Schema.Literal("single", "multiple")),
  replyAuthor: Schema.optional(Schema.Union(ReplyAuthorSchema, Schema.Array(ReplyAuthorSchema))),
  replyAuthors: Schema.optional(Schema.Array(ReplyAuthorSchema)),
});

const isReplyWorkflow = (workflow: string | undefined) =>
  workflow === "new-post-activity" ||
  workflow === "new-post-reply" ||
  workflow === "new-post-subreply";

const getReplyAuthors = (value: Schema.Schema.Type<typeof NotificationDataSchema>["replyAuthor"]) =>
  pipe(
    value === undefined ? [] : Array.ensure(value),
    Array.map(({ avatar, firstName, id, lastName }) => ({
      avatar: pipe(Schema.decodeUnknownOption(TrimmedNonEmpty)(avatar), Option.getOrUndefined),
      id,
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
    ? getReplyAuthors(notificationData?.replyAuthors ?? notificationData?.replyAuthor)
    : [];
  const notificationAvatar = pipe(
    Schema.decodeUnknownOption(TrimmedNonEmpty)(avatar),
    Option.getOrUndefined,
  );

  return {
    notificationAvatar,
    replyAuthors,
    workflow,
    workflowVariant: notificationData?.workflowVariant,
  };
};
