import type { beforeHandleAwarenessPayload } from "@hocuspocus/server";
import type { CollabHostContext, CollabPresence } from "#collab/host/hocuspocus";
import { Array, Option, Schema, Struct } from "effect";

const ClientCaretColorSchema = Schema.Struct({
  user: Schema.Struct({ color: Schema.String.pipe(Schema.pattern(/^#[0-9a-fA-F]{6}$/)) }),
});

interface BoundStateOptions {
  readonly state: Record<string, unknown>;
  readonly memberId: string;
  readonly presence: CollabPresence;
}

export const boundAwarenessState = ({ state, memberId, presence }: BoundStateOptions) => ({
  ...Struct.omit(state, "user", "mirror"),
  user: {
    kind: "member",
    memberId,
    name: presence.name,
    avatarUrl: presence.avatarUrl,
    ...Option.match(Schema.decodeUnknownOption(ClientCaretColorSchema)(state), {
      onNone: () => ({}),
      onSome: ({ user }) => ({ color: user.color }),
    }),
  },
});

export const bindConnectionAwareness = ({
  connection,
  context,
  states,
}: beforeHandleAwarenessPayload<CollabHostContext>) => {
  if (connection === undefined) return;

  const identity = Option.all({
    memberId: Option.fromNullable(context?.memberId),
    presence: Option.fromNullable(context?.presence),
  });

  Array.forEach(Array.fromIterable(states.entries()), ([clientId, state]) =>
    Option.match(identity, {
      onNone: () => states.delete(clientId),
      onSome: (bound) => states.set(clientId, boundAwarenessState({ state, ...bound })),
    }),
  );
};
