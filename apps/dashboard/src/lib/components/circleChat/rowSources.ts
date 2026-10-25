import type { ConversationStatusCause } from "@reintersect/effect/schema";
import type { CircleChatCardRow, CircleChatStreamRow } from "@reintersect/zero";
import type { ConversationTurnStateSource, PostCountsSource } from "@reintersect/zero/helpers";
import type { InvokedBySource } from "$lib/components/circleChat/apps/invocations/invokedBy";
import type { VoiceMemoSource } from "$lib/components/circleChat/tray/types";
import type { HostedBlockRelations } from "$lib/components/editor/adapters/integrationBlockRows";
import type { ExternalWaitSource } from "$lib/components/persons/types";
import type { TeamReactionActorSource } from "$lib/components/reactions/reactionActors";
import type { ActorSource, ActorUser } from "$lib/identity/actorIdentity";
import type { TrayFileSource } from "./rowContent";

type StreamMessageRow = NonNullable<CircleChatStreamRow["message"]>;
type AnchorPostRow = NonNullable<CircleChatStreamRow["post"]>;
type CallRow = NonNullable<CircleChatStreamRow["call"]>;
type CallParticipantRow = CallRow["participants"][number];
type ProactiveRow = NonNullable<StreamMessageRow["proactive"]>;
type HintRow = NonNullable<StreamMessageRow["hint"]>;
type HintSourceRow = HintRow["sources"][number];
type DecisionRow = NonNullable<ProactiveRow["decision"]>;
type CircleStatusRow = NonNullable<CircleChatCardRow["circleStatus"]>;
type StatusChangeRow = CircleChatCardRow["statusChanges"][number];
type PostRow = NonNullable<CircleChatCardRow["post"]>;
type CardMemberRow = CircleChatCardRow["members"][number];

export interface RowContext {
  readonly viewerId: string;
  readonly teamSlug: string;
}

export interface CardContext extends RowContext {
  readonly now?: number | undefined;
}

export interface MemberSource {
  readonly id: string;
  readonly userId?: string | null;
  readonly user?: ActorUser | null;
}

export interface CardSource
  extends Pick<
    CircleChatCardRow,
    | "id"
    | "titleText"
    | "titleSource"
    | "phase"
    | "engaged"
    | "circleStatusId"
    | "phaseSource"
    | "phaseChangedAt"
    | "whereStands"
    | "lastMessageAt"
    | "createdAt"
    | "agreedStatement"
    | "agreedMessageId"
    | "agreedAt"
  > {
  readonly waitingOnRoom?: boolean | undefined;
  readonly circleStatus?:
    | (Pick<CircleStatusRow, "id" | "label" | "state"> & Partial<Pick<CircleStatusRow, "icon">>)
    | undefined;
}

export interface CitedSource
  extends Pick<StreamMessageRow, "id" | "content" | "createdAt" | "authorId"> {
  readonly author?: ActorSource | undefined;
}

export interface StatusChangeSource
  extends Pick<
    StatusChangeRow,
    "id" | "fromPhase" | "toPhase" | "toStatusId" | "source" | "waitingOnMemberIds" | "createdAt"
  > {
  readonly cause?: ConversationStatusCause | null | undefined;
  readonly waitingOnRoom?: boolean | undefined;
  readonly toStatus?: Pick<CircleStatusRow, "id" | "label" | "state"> | undefined;
  readonly actorMember?: MemberSource | undefined;
  readonly whyMessage?: CitedSource | undefined;
  readonly card?: { readonly externalWaits: ReadonlyArray<ExternalWaitSource> } | undefined;
}

export interface ReplySource extends CitedSource {
  readonly streamEntry?: { readonly id: string } | undefined;
}

export interface CircleRefSource {
  readonly slug: string;
  readonly name: string;
  readonly emoji?: string | null;
}

export interface ProactiveDecisionSource extends Pick<DecisionRow, "id" | "titleText" | "postId"> {
  readonly post?: { readonly team?: CircleRefSource | undefined } | undefined;
}

export interface ProactiveRelatedSource extends Pick<CardSource, "id" | "titleText"> {
  readonly team?: CircleRefSource | undefined;
}

export interface ProactiveSource
  extends Pick<
    ProactiveRow,
    "id" | "kind" | "citations" | "dismissedAt" | "feedback" | "relatedPostId"
  > {
  readonly decision?: ProactiveDecisionSource | undefined;
}

export interface HintMessageSource extends Pick<HintSourceRow, "memoryId"> {
  readonly message?: CitedSource | undefined;
}

export interface HintSource extends Pick<HintRow, "id" | "status" | "answer" | "citations"> {
  readonly sources?: ReadonlyArray<HintMessageSource> | undefined;
}

export interface RunSource extends ConversationTurnStateSource {
  readonly id: string;
  readonly purpose: string;
  readonly title: string | null;
  readonly memberId: string;
  readonly createdAt: number;
  readonly lastRespondedAt: number | null;
  readonly member?: MemberSource | undefined;
}

export interface MessageSource
  extends HostedBlockRelations,
    Pick<
      StreamMessageRow,
      | "id"
      | "content"
      | "postId"
      | "replyToMessageId"
      | "filing"
      | "createdAt"
      | "editedAt"
      | "authorId"
    > {
  readonly updatedAt?: number;
  readonly saidAt?: number | null | undefined;
  readonly author?: ActorSource | undefined;
  readonly reactions: ReadonlyArray<TeamReactionActorSource>;
  readonly attachments: ReadonlyArray<TrayFileSource>;
  readonly voiceMemos?: ReadonlyArray<VoiceMemoSource> | undefined;
  readonly replyToMessage?: ReplySource | undefined;
  readonly proactive?: ProactiveSource | undefined;
  readonly hint?: HintSource | undefined;
  readonly continuedInConversations?: ReadonlyArray<RunSource> | undefined;
  readonly appInvocationResult?: InvokedBySource | null | undefined;
}

export interface AnchorSource
  extends Pick<AnchorPostRow, "id" | "content" | "authorId">,
    PostCountsSource {
  readonly author?: ActorSource | undefined;
  readonly card?: StreamCardSource | undefined;
  readonly reactions: ReadonlyArray<TeamReactionActorSource>;
}

export interface CallParticipantSource {
  readonly id: string;
  readonly kind?: CallParticipantRow["kind"];
  readonly memberId?: string | null;
  readonly personId?: string | null;
  readonly deviceParticipantId?: string | null;
  readonly firstJoinedAt?: number | null;
  readonly voiceResolution?: CallParticipantRow["voiceResolution"];
}

export interface CallSource
  extends Pick<
    CallRow,
    | "id"
    | "postId"
    | "title"
    | "status"
    | "scheduledFor"
    | "startedAt"
    | "durationSeconds"
    | "endReason"
    | "processingStatus"
    | "origin"
    | "liveHeadline"
    | "summary"
    | "createdById"
  > {
  readonly createdBy?: MemberSource | undefined;
  readonly post?: Pick<PostRow, "title" | "aiGeneratedTitle"> | null | undefined;
  readonly participants: ReadonlyArray<CallParticipantSource>;
}

export interface StreamSource extends Pick<CircleChatStreamRow, "id" | "kind" | "createdAt"> {
  readonly message?: MessageSource | undefined;
  readonly post?: AnchorSource | undefined;
  readonly call?: CallSource | undefined;
}

export interface PaneEventSource {
  readonly id: string;
  readonly reply?: (MessageSource & { readonly streamEntry?: { readonly id: string } }) | undefined;
}

export interface CardMemberSource
  extends Pick<CardMemberRow, "memberId" | "participant" | "waitingOn"> {
  readonly member?: MemberSource | undefined;
}

export interface CardSummarySource extends CardSource, Pick<CircleChatCardRow, "lineShown"> {
  readonly members: ReadonlyArray<CardMemberSource>;
  readonly externalWaits?: ReadonlyArray<ExternalWaitSource> | undefined;
  readonly post?:
    | (Pick<PostRow, "id" | "authorId" | "currentDecisionId" | "liveCallId"> &
        PostCountsSource & {
          readonly author?: ActorSource | undefined;
          readonly subscribers?: ReadonlyArray<{ readonly hasUnreadActivity: boolean }>;
        })
    | undefined;
}

export interface CardDetailSource extends CardSummarySource {
  readonly statusChanges: ReadonlyArray<StatusChangeSource>;
}

export interface NudgeSource extends CardSource {
  readonly agreedMessage?: CitedSource | undefined;
  readonly post?: { readonly nudgeDismissals: ReadonlyArray<unknown> } | undefined;
}

export interface StreamCardSource extends CardSource {
  readonly members?: ReadonlyArray<CardMemberSource>;
  readonly externalWaits?: ReadonlyArray<ExternalWaitSource> | undefined;
  readonly statusChanges?: ReadonlyArray<StatusChangeSource>;
}
