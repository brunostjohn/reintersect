import type { CallRingOutcome, MemberChatMessageKind } from "@reintersect/database/zero";
import type { HostedBlock } from "@/components/blocks/host/types";
import type { MemberReactionActorSource } from "@/components/reactions/reactionActors";
import type { DirectAgentReactionSource } from "./directReactions";
import type { TrayFileSource } from "./rowContent";
import type { CallSource, MemberSource } from "./rowSources";
import type { ChatAuthor } from "./types";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { DmAppSystemDataSchema } from "@reintersect/zero/mutations";
import { Option, Schema } from "effect";
import { chatAuthor, memberAuthor } from "./rowLabels";

interface DmAppSource {
  readonly id: string;
  readonly name: string;
  readonly iconAssetId?: string | null;
}

interface DmInvocationSource {
  readonly app?: DmAppSource | null | undefined;
}

export interface DmReplySource {
  readonly id: string;
  readonly kind?: MemberChatMessageKind;
  readonly content: unknown;
  readonly fromMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
  readonly systemData?: unknown;
  readonly appInvocationResult?: DmInvocationSource | null | undefined;
}

export interface DmCallSource
  extends Pick<
    CallSource,
    "status" | "startedAt" | "durationSeconds" | "liveHeadline" | "summary"
  > {
  readonly ringOutcome: CallRingOutcome | null;
}

export interface DmMessageSource {
  readonly id: string;
  readonly kind: MemberChatMessageKind;
  readonly content: unknown;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly editedAt: number | null;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
  readonly toMember?: MemberSource | null | undefined;
  readonly callId: string | null;
  readonly systemData: unknown;
  readonly call?: DmCallSource | null | undefined;
  readonly replyToMessageId: string | null;
  readonly replyToMessage?: DmReplySource | null | undefined;
  readonly attachments: ReadonlyArray<TrayFileSource>;
  readonly reactions: ReadonlyArray<MemberReactionActorSource>;
  readonly agentReactions?: ReadonlyArray<DirectAgentReactionSource> | undefined;
  readonly appInvocationResult?: DmInvocationSource | null | undefined;
  readonly integrationBlocks?: ReadonlyArray<HostedBlock> | undefined;
}

export interface DmRowContext {
  readonly viewerId: string;
}

interface DmAuthorOptions extends Omit<DmReplySource, "id" | "content"> {
  readonly viewerId: string;
}

const decodeAppData = Schema.decodeUnknownOption(DmAppSystemDataSchema);

export const isAppMessage = ({ systemData }: Pick<DmMessageSource, "systemData">) =>
  Option.isSome(decodeAppData(systemData));

const senderAuthor = ({ kind, fromMemberId, fromMember, viewerId }: DmAuthorOptions) =>
  kind === "agent"
    ? chatAuthor({
        actor: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
        fallbackId: CIRCLE_AGENT_ACTOR_ID,
        viewerId,
      })
    : memberAuthor(fromMember, { memberId: fromMemberId, viewerId });

export const dmAuthor = (options: DmAuthorOptions): ChatAuthor =>
  Option.match(decodeAppData(options.systemData), {
    onNone: () => senderAuthor(options),
    onSome: ({ appId, installId }) =>
      chatAuthor({
        actor: {
          id: installId,
          kind: "app",
          appInstall: {
            app: options.appInvocationResult?.app ?? {
              id: appId,
              name: m.chat_app_actions_unknown_app(),
            },
          },
        },
        fallbackId: installId,
        viewerId: options.viewerId,
      }),
  });
