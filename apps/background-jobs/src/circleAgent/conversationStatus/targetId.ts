import { Option, pipe, String } from "effect";

const CONVERSATION_REFERENCE_PREFIX = "post:";

interface RequestedConversationIdOptions {
  readonly conversation: string | undefined;
  readonly current: string;
}

export const requestedConversationId = ({
  conversation,
  current,
}: RequestedConversationIdOptions) =>
  pipe(
    Option.fromNullable(conversation),
    Option.map(String.trim),
    Option.map((id) =>
      String.startsWith(CONVERSATION_REFERENCE_PREFIX)(id)
        ? id.slice(CONVERSATION_REFERENCE_PREFIX.length)
        : id,
    ),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => current),
  );
