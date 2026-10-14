import type { ConversationType } from "@reintersect/database/browser";
import type { MemberSource } from "$lib/components/circleChat/rowSources";
import type { ActorIdentity, ActorSource } from "$lib/identity/actorIdentity";
import type { HomeCircleRef, HomeTarget } from "./homeLines";
import { m } from "@reintersect/copy/messages";
import {
  agentConversationPath,
  chatMessagePath,
  formatAgentMessagePermalinkHash,
  replyPath,
} from "@reintersect/effect/schema";
import { Match } from "effect";
import { agentKindName } from "$lib/components/agents/composer/agentKind";
import { contentText } from "$lib/components/circleChat/rowContent";
import { chatAuthor, memberAuthor } from "$lib/components/circleChat/rowLabels";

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

export type HomeSourceFace =
  | { readonly kind: "actor"; readonly identity: ActorIdentity }
  | { readonly kind: "agent"; readonly agentKind: ConversationType | null };

export interface HomeSourceView {
  readonly id: string;
  readonly at: number;
  readonly face: HomeSourceFace;
  readonly name: string;
  readonly text: string;
  readonly machine: boolean;
  readonly failed: boolean;
  readonly href: string | null;
  readonly target: HomeTarget | null;
}

export interface HomeSourceContext {
  readonly viewerId: string;
  readonly circle: SourceCircle | null;
}

const faceOf = (identity: ActorIdentity): HomeSourceFace =>
  identity.kind === "agent"
    ? { kind: "agent", agentKind: "reintersect" }
    : { kind: "actor", identity };

interface CircleMessageLinkOptions {
  readonly id: string;
  readonly place: MessagePlace;
  readonly circle: SourceCircle | null;
}

const circleMessageLink = ({ id, place, circle }: CircleMessageLinkOptions) => {
  const team = place.team ?? circle;

  if (!team) return { href: null, target: null };
  if (!place.postId || place.streamEntry) {
    return {
      href: chatMessagePath({ messageId: id, teamSlug: team.slug }),
      target: { kind: "chatMessage" as const, teamId: team.id, messageId: id },
    };
  }

  return {
    href: replyPath({
      postId: place.postId,
      replyId: id,
      parentReplyId: place.repliesToId,
      teamSlug: team.slug,
    }),
    target: { kind: "conversation" as const, teamId: team.id, postId: place.postId, replyId: id },
  };
};

const agentMessageLink = (conversationId: string, messageId: string | null | undefined) => {
  const chat = agentConversationPath({ conversationId });

  return {
    href: messageId ? `${chat}${formatAgentMessagePermalinkHash(messageId)}` : chat,
    target: { kind: "agent" as const, conversationId },
  };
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
          ...circleMessageLink({ id, place: raw, circle }),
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
          ...agentMessageLink(raw.conversationId, raw.userMessageId),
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
        ...agentMessageLink(raw.conversationId, raw.assistantMessageId),
      }),
    }),
  );
