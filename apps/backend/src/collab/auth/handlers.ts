import type { OrgAndMember } from "#middleware/org/definition";
import { Effect, Option } from "effect";
import { changeStoryGate } from "#collab/auth/gateCommand";
import { StoriesCollabRPC } from "#collab/auth/rpc";
import { storySnapshotDoc } from "#collab/auth/snapshot";
import {
  editorIsCurrent,
  type MintCollabTicketOptions,
  mintCollabTicket,
  storyReaderSignature,
} from "#collab/auth/ticketing";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryClientOutdatedError } from "#collab/types";
import { CurrentOrgAndMember } from "#middleware/org/definition";

const readerOf = ({ member, org, user }: OrgAndMember) => ({
  session: { memberId: member.id, orgId: org.id, userId: user.id },
  actor: { memberId: member.id, organizationId: org.id, userId: user.id },
});

export const StoriesCollabRPCLive = StoriesCollabRPC.toLayer(
  Effect.gen(function* () {
    const { fingerprint } = yield* StoryCollabSchema;

    const ticketIfAvailable = (options: MintCollabTicketOptions) =>
      mintCollabTicket(options).pipe(
        Effect.asSome,
        Effect.catchTags({
          StoryOwnerUnavailableError: () => Effect.succeedNone,
          StoryNotFoundError: () => Effect.succeedNone,
        }),
      );

    return {
      StoryCollabTicket: ({ storyId, ...editor }) =>
        Effect.gen(function* () {
          const { session, actor } = readerOf(yield* CurrentOrgAndMember);

          const signature = yield* storyReaderSignature({ session, storyId });

          if (!editorIsCurrent(editor, fingerprint)) {
            return yield* new StoryClientOutdatedError({ storyId });
          }

          return yield* mintCollabTicket({ storyId, actor, signature });
        }),
      StoryViewSnapshot: ({ storyId, ...editor }) =>
        Effect.gen(function* () {
          const { session, actor } = readerOf(yield* CurrentOrgAndMember);

          const signature = yield* storyReaderSignature({ session, storyId });
          const doc = yield* storySnapshotDoc({ storyId, signature });
          const ticket = yield* Effect.if(editorIsCurrent(editor, fingerprint), {
            onTrue: () => ticketIfAvailable({ storyId, actor, signature }),
            onFalse: () => Effect.succeedNone,
          });

          return {
            doc,
            room: Option.getOrNull(Option.map(ticket, ({ room }) => room)),
            token: Option.getOrNull(Option.map(ticket, ({ token }) => token)),
          };
        }),
      StoryGateCommand: ({ storyId, command }) =>
        Effect.gen(function* () {
          const current = yield* CurrentOrgAndMember;

          const { session } = readerOf(current);
          const signature = yield* storyReaderSignature({ session, storyId });

          return yield* changeStoryGate({ storyId, current, signature, command });
        }),
    };
  }),
);
