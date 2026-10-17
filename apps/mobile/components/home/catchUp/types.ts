import type { ConversationType } from "@reintersect/database/browser";
import type {
  ActivitySubjectKind,
  ConversationPhase,
  HomeBriefAgentKind,
  HomeBriefSection,
} from "@reintersect/effect/schema";
import type { ActorIdentity } from "@/components/chat/model/actorIdentityTypes";

export interface HomeCircleRef {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
}

export type HomeCircles = ReadonlyMap<string, HomeCircleRef>;

export interface HomeLine {
  readonly id: string;
  readonly text: string;
  readonly sure: boolean;
  readonly subjectKind: ActivitySubjectKind;
  readonly phase: ConversationPhase | null;
  readonly circle: HomeCircleRef | null;
  readonly href: string | null;
  readonly agentKind: HomeBriefAgentKind | null;
  readonly participantIds: ReadonlyArray<string>;
  readonly messageCount: number;
  readonly messageIds: ReadonlyArray<string>;
}

export interface HomeBriefGroup {
  readonly section: HomeBriefSection;
  readonly lines: ReadonlyArray<HomeLine>;
}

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
}
