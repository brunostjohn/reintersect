import { Array, Effect, Option } from "effect";
import { ActivityItemsBackfill } from "./activityItems";
import { AgentConversationStateBackfill } from "./agentConversationState";
import { AgentTranscriptsBackfill } from "./agentTranscripts";
import { AppStreamActivityBackfill } from "./appStreamActivity";
import { AppStreamLogBackfill } from "./appStreamLog";
import { CircleChatSurfacesBackfill } from "./circleChatSurfaces";
import { CircleLinkLatestSharesBackfill } from "./circleLinkLatestShares";
import { ConnectCircleKindAlignBackfill } from "./connectCircleKindAlign";
import { DmUploadLinksBackfill } from "./dmUploadLinks";
import { EncryptionKeyRotationBackfill } from "./encryptionKeyRotation";
import { EveryoneCirclesBackfill } from "./everyoneCircles";
import {
  FailedVideoIngestsBackfill,
  ImageTransformBackfill,
  PageRenderBackfill,
  VideoFileNodesBackfill,
} from "./media";
import { MemberPresenceBackfill } from "./memberPresence";
import { MemberSortNameBackfill } from "./memberSortName";
import { AgentMemoryBackfill } from "./memory";
import { PostCountsBackfill } from "./postCounts";
import { PublicCirclePeekRowsBackfill } from "./publicCirclePeekRows";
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
] as const;

export const findBackfill = (id: string) =>
  Array.findFirst(BACKFILLS, (definition) => definition.id === id).pipe(
    Option.match({
      onNone: () => Effect.fail(new BackfillNotFound({ message: "Unknown backfill." })),
      onSome: Effect.succeed,
    }),
  );
