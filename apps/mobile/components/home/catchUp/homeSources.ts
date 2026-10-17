import type { ConversationType } from "@reintersect/database/browser";
import type { ActorIdentity, ActorSource } from "@/components/chat/model/actorIdentityTypes";
import type { MemberSource } from "@/components/chat/model/rowSources";
import type { HomeCircleRef, HomeSourceFace, HomeSourceView } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  agentConversationPath,
  chatMessagePath,
  formatAgentMessagePermalinkHash,
  replyPath,
} from "@reintersect/effect/schema";
import { Match } from "effect";
import { contentText } from "@/components/chat/model/rowContent";
import { chatAuthor, memberAuthor } from "@/components/chat/model/rowLabels";
import { agentKindName } from "@/lib/agents/agentKind";

type SourceCircle = Pick<HomeCircleRef, "id" | "slug">;

interface MessagePlace {
  readonly postId?: string | null;
  readonly repliesToId?: string | null;
  readonly team?: SourceCircle | null;
  readonly streamEntry?: { readonly id: string } | null;
}

interface SourceMessage {
  readonly kind: "message";
  readonly id: string;
  readonly at: number;
  readonly authorMemberId: string | null;
  readonly content: unknown;
  readonly row: MessagePlace & { readonly author?: ActorSource | null };
}

interface SourceUserMessage {
  readonly kind: "userMessage";
  readonly id: string;
  readonly at: number;
  readonly authorMemberId: string;
  readonly content: unknown;
  readonly row: {
    readonly conversationId: string;
    readonly userMessageId?: string | null;
    readonly userMessage?: { readonly author?: MemberSource | null } | null;
  };
}

interface SourceAgentReply {
  readonly kind: "agentReply";
  readonly id: string;
  readonly at: number;
  readonly agentKind: ConversationType | null;
  readonly text: string | null;
  readonly outcome: "complete" | "failed" | null;
  readonly row: {
    readonly conversationId: string;
    readonly assistantMessageId?: string | null;
  };
}

export type HomeSourceInput = SourceMessage | SourceUserMessage | SourceAgentReply;

export interface HomeSourceContext {
  readonly viewerId: string;
  readonly circle: SourceCircle | null;
}

const faceOf = (identity: ActorIdentity): HomeSourceFace =>
  identity.kind === "agent"
    ? { kind: "agent", agentKind: "reintersect" }
    : { kind: "actor", identity };

interface CircleMessageHrefOptions {
  readonly id: string;
  readonly place: MessagePlace;
  readonly circle: SourceCircle | null;
}

const circleMessageHref = ({ id, place, circle }: CircleMessageHrefOptions) => {
  const team = place.team ?? circle;

  if (!team) return null;
  if (!place.postId || place.streamEntry) {
    return chatMessagePath({ messageId: id, teamSlug: team.slug });
  }

  return replyPath({
    postId: place.postId,
    replyId: id,
    parentReplyId: place.repliesToId,
    teamSlug: team.slug,
  });
};

const agentMessageHref = (conversationId: string, messageId: string | null | undefined) => {
  const chat = agentConversationPath({ conversationId });

  return messageId ? `${chat}${formatAgentMessagePermalinkHash(messageId)}` : chat;
};

export const homeSourceViewOf = (
  row: HomeSourceInput,
  { viewerId, circle }: HomeSourceContext,
): HomeSourceView =>
  Match.value(row).pipe(
    Match.discriminatorsExhaustive("kind")({
      message: ({ id, at, authorMemberId, content, row: raw }) => {
        const author = chatAuthor({
          actor: raw.author,
          fallbackId: authorMemberId ?? id,
          viewerId,
        });

        return {
          id,
          at,
          face: faceOf(author.identity),
          name: author.shortName,
          text: contentText(content),
          machine: author.identity.kind === "agent",
          failed: false,
          href: circleMessageHref({ id, place: raw, circle }),
        };
      },
      userMessage: ({ id, at, authorMemberId, content, row: raw }) => {
        const author = memberAuthor(raw.userMessage?.author, {
          memberId: authorMemberId,
          viewerId,
        });

        return {
          id,
          at,
          face: faceOf(author.identity),
          name: author.shortName,
          text: contentText(content),
          machine: false,
          failed: false,
          href: agentMessageHref(raw.conversationId, raw.userMessageId),
        };
      },
      agentReply: ({ id, at, agentKind, text, outcome, row: raw }) => ({
        id,
        at,
        face: { kind: "agent" as const, agentKind },
        name: agentKind === null ? m.home_brief_source_agent() : agentKindName(agentKind),
        text: text ?? "",
        machine: true,
        failed: outcome === "failed",
        href: agentMessageHref(raw.conversationId, raw.assistantMessageId),
      }),
    }),
  );
