import type {
  ConversationChangeSource,
  Prisma,
  TeamKind,
} from "@reintersect/database/generatedClient";
import type { Effect, Option } from "effect";

export interface SurfacePost {
  readonly id: string;
  readonly teamId: string;
  readonly createdAt: Date;
  readonly fromChat: boolean;
  readonly appStreamId: string | null;
  readonly promotedAt: Date | null;
}

export interface SurfaceTitle {
  readonly titleText: string;
  readonly titleSource: ConversationChangeSource;
}

export interface SurfaceTeam {
  readonly kind: TeamKind;
  readonly chatCapable: boolean;
}

export interface ChatCapablePeer {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly chatChannelKind?: string | null;
  readonly organizationId?: string | null;
  readonly role?: string;
}

export interface ConnectedChatEnabledOptions<E, R> {
  readonly circle: ChatCapableCircle;
  readonly isEnabled: (organizationId: string) => Effect.Effect<boolean, E, R>;
}

export interface ChatCapableCircle {
  readonly connectPeer?: {
    readonly id: string;
    readonly connection?: { readonly peers: ReadonlyArray<ChatCapablePeer> } | null;
  } | null;
}

export interface SurfaceParticipant {
  readonly memberId: string;
  readonly messageCount: number;
  readonly lastMessageAt: Date;
}

export interface ConversationSurfaceRows {
  readonly card: Prisma.ConversationCardCreateManyInput;
  readonly members: ReadonlyArray<Prisma.ConversationMemberCreateManyInput>;
  readonly anchor: Option.Option<Prisma.CircleStreamEntryCreateManyInput>;
}
