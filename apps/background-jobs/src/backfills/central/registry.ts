import { Array, Effect, Option } from "effect";
import { ActivityItemsBackfill } from "./activityItems";
import { ActivityRowsCatchUpBackfill } from "./activityRowsCatchUp";
import { AgentConversationStateBackfill } from "./agentConversationState";
import { AgentTranscriptsBackfill } from "./agentTranscripts";
import { AppStreamActivityBackfill } from "./appStreamActivity";
import { AppStreamLogBackfill } from "./appStreamLog";
import { CircleChatSurfacesBackfill } from "./circleChatSurfaces";
import { CircleLinkLatestSharesBackfill } from "./circleLinkLatestShares";
import { ConnectCircleKindAlignBackfill } from "./connectCircleKindAlign";
import { ConversationEngagementBackfill } from "./conversationEngagement";
import { DmUploadLinksBackfill } from "./dmUploadLinks";
import { EncryptionKeyRotationBackfill } from "./encryptionKeyRotation";
import { EveryoneCirclesBackfill } from "./everyoneCircles";
import { GithubMachineMemoriesBackfill } from "./githubMachineMemories";
import {
  FailedVideoIngestsBackfill,
  ImageTransformBackfill,
  PageRenderBackfill,
  VideoFileNodesBackfill,
} from "./media";
import { MemberPresenceBackfill } from "./memberPresence";
import { MemberSortNameBackfill } from "./memberSortName";
import { AgentMemoryBackfill } from "./memory";
import { PersonExternalsBackfill } from "./personExternals";
import { PersonMembersBackfill } from "./personMembers";
import { PostCountsBackfill } from "./postCounts";
import { PostReplyHintSourcesBackfill } from "./postReplyHintSources";
import { PrivateCircleMemoryScopesBackfill } from "./privateCircleMemoryScopes";
import { PromiseVagueTextBackfill } from "./promiseVagueText";
import { PublicCirclePeekRowsBackfill } from "./publicCirclePeekRows";
import { QuietSweepRestoreBackfill } from "./quietSweepRestore";
import { StatusChangeWhyCopiesBackfill } from "./statusChangeWhyCopies";
import { TeamHeadBackfill } from "./teamHead";
import { TeamMemberReadStateBackfill } from "./teamMemberReadState";
import { BackfillNotFound } from "./types";
import { UnfiledChatMemoryBackfill } from "./unfiledChatMemory";

export const BACKFILLS = [
  PageRenderBackfill,
  ImageTransformBackfill,
  VideoFileNodesBackfill,
  FailedVideoIngestsBackfill,
  AgentMemoryBackfill,
  AgentTranscriptsBackfill,
  EveryoneCirclesBackfill,
  DmUploadLinksBackfill,
  CircleChatSurfacesBackfill,
  ActivityItemsBackfill,
  ActivityRowsCatchUpBackfill,
  AppStreamLogBackfill,
  UnfiledChatMemoryBackfill,
  ConnectCircleKindAlignBackfill,
  PublicCirclePeekRowsBackfill,
  MemberSortNameBackfill,
  CircleLinkLatestSharesBackfill,
  AgentConversationStateBackfill,
  PostCountsBackfill,
  AppStreamActivityBackfill,
  TeamHeadBackfill,
  TeamMemberReadStateBackfill,
  MemberPresenceBackfill,
  EncryptionKeyRotationBackfill,
  StatusChangeWhyCopiesBackfill,
  PromiseVagueTextBackfill,
  PostReplyHintSourcesBackfill,
  ConversationEngagementBackfill,
  QuietSweepRestoreBackfill,
  GithubMachineMemoriesBackfill,
  PersonMembersBackfill,
  PersonExternalsBackfill,
  PrivateCircleMemoryScopesBackfill,
] as const;

export const findBackfill = (id: string) =>
  Array.findFirst(BACKFILLS, (definition) => definition.id === id).pipe(
    Option.match({
      onNone: () => Effect.fail(new BackfillNotFound({ message: "Unknown backfill." })),
      onSome: Effect.succeed,
    }),
  );
