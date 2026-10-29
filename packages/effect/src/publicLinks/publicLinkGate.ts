import type { PublicLinkGateCircle, PublicLinkGateTarget } from "./types";
import { Match } from "effect";

interface CanSharePubliclyOptions {
  readonly flagOn: boolean;
  readonly workspaceEnabled: boolean;
  readonly target: PublicLinkGateTarget;
}

interface SourceTarget {
  readonly circle: PublicLinkGateCircle;
  readonly unsupported: boolean;
}

interface OwnedTarget {
  readonly ownerMemberId: string;
  readonly viewerMemberId: string;
}

const inOwnCircle = ({ circle, unsupported }: SourceTarget) =>
  !(circle.external || circle.connected || unsupported);

const ownedByViewer = ({ ownerMemberId, viewerMemberId }: OwnedTarget) =>
  ownerMemberId === viewerMemberId;

interface ChatTarget extends SourceTarget {
  readonly chatSurface: boolean;
}

const inOwnChatCircle = ({ chatSurface, ...source }: ChatTarget) =>
  chatSurface && inOwnCircle(source);

type StoryTarget = Extract<PublicLinkGateTarget, { readonly kind: "story" }>;

const shareableStory = ({ audience, circle, ownerMemberId, viewerMemberId, closed }: StoryTarget) =>
  !closed &&
  audience !== "pair" &&
  (circle === null || !(circle.external || circle.connected)) &&
  (ownerMemberId === null || ownerMemberId === viewerMemberId);

export const canSharePublicly = ({ flagOn, workspaceEnabled, target }: CanSharePubliclyOptions) =>
  flagOn &&
  workspaceEnabled &&
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: inOwnCircle,
      decision: inOwnCircle,
      agentChat: ownedByViewer,
      passport: ownedByViewer,
      chatMessage: inOwnChatCircle,
      chatConversation: inOwnChatCircle,
      story: shareableStory,
    }),
  );
