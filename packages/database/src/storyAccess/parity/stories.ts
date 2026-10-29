import type { StoryParityCircleAgentReader, StoryParityPerson } from "#storyAccess/parity/readers";
import type { StoryAudienceRow } from "#storyAccess/types";
import {
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import {
  STORY_PARITY_CHAT_ID,
  STORY_PARITY_CIRCLE_CHAT_ID,
  STORY_PARITY_ELSEWHERE_CHAT_ID,
  STORY_PARITY_PRIVATE_CIRCLE_ID,
  STORY_PARITY_PUBLIC_CHAT_ID,
  STORY_PARITY_PUBLIC_CIRCLE_ID,
} from "#storyAccess/parity/ids";

export interface StoryParityStory {
  readonly name: string;
  readonly row: StoryAudienceRow;
  readonly mergedIntoStoryId: string | null;
  readonly readers: ReadonlyArray<StoryParityPerson>;
  readonly circleAgentReaders: ReadonlyArray<StoryParityCircleAgentReader>;
}

type AudienceColumns = Pick<StoryAudienceRow, "audienceKind"> &
  Partial<Omit<StoryAudienceRow, "id" | "organizationId" | "audienceKind">>;

interface ParityStoryOptions {
  readonly name: string;
  readonly audience: AudienceColumns;
  readonly readers: ReadonlyArray<StoryParityPerson>;
  readonly circleAgentReaders?: ReadonlyArray<StoryParityCircleAgentReader>;
  readonly organizationId?: string;
  readonly mergedIntoStoryId?: string;
}

const storyParityId = (name: string) => `story-parity-${name}`;

const parityStory = ({
  name,
  audience,
  readers,
  circleAgentReaders = [],
  organizationId = REINTERSECT_ORG_ID,
  mergedIntoStoryId,
}: ParityStoryOptions): StoryParityStory => ({
  name,
  row: {
    id: storyParityId(name),
    organizationId,
    audienceTeamId: null,
    audiencePairAId: null,
    audiencePairBId: null,
    audienceAgentConversationId: null,
    audienceMemberId: null,
    ...audience,
  },
  mergedIntoStoryId: mergedIntoStoryId ?? null,
  readers,
  circleAgentReaders,
});

export const STORY_PARITY_STORIES: ReadonlyArray<StoryParityStory> = [
  parityStory({
    name: "workspace",
    audience: { audienceKind: "workspace" },
    readers: ["bruno", "fabia", "austin", "namelessReaderZeroRefuses"],
    circleAgentReaders: ["personless", "personlessGranted"],
  }),
  parityStory({
    name: "merged-private-circle",
    audience: { audienceKind: "circle", audienceTeamId: STORY_PARITY_PRIVATE_CIRCLE_ID },
    readers: ["bruno", "fabia"],
    circleAgentReaders: ["personlessGranted"],
    mergedIntoStoryId: storyParityId("workspace"),
  }),
  parityStory({
    name: "private-circle",
    audience: { audienceKind: "circle", audienceTeamId: STORY_PARITY_PRIVATE_CIRCLE_ID },
    readers: ["bruno", "fabia"],
    circleAgentReaders: ["personlessGranted"],
  }),
  parityStory({
    name: "public-circle",
    audience: { audienceKind: "circle", audienceTeamId: STORY_PARITY_PUBLIC_CIRCLE_ID },
    readers: ["bruno"],
    circleAgentReaders: ["personless", "personlessGranted"],
  }),
  parityStory({
    name: "pair",
    audience: {
      audienceKind: "pair",
      audiencePairAId: BRUNO_MEMBER_ID,
      audiencePairBId: FABIA_MEMBER_ID,
    },
    readers: ["bruno", "fabia"],
  }),
  parityStory({
    name: "pair-with-inactive",
    audience: {
      audienceKind: "pair",
      audiencePairAId: BRUNO_MEMBER_ID,
      audiencePairBId: BRUNO_RE_MEMBER_ID,
    },
    readers: ["bruno"],
  }),
  parityStory({
    name: "pair-missing-partner",
    audience: { audienceKind: "pair", audiencePairAId: BRUNO_MEMBER_ID },
    readers: [],
  }),
  parityStory({
    name: "agent-chat",
    audience: { audienceKind: "agentChat", audienceAgentConversationId: STORY_PARITY_CHAT_ID },
    readers: ["bruno", "fabia"],
  }),
  parityStory({
    name: "circle-shared-agent-chat",
    audience: {
      audienceKind: "agentChat",
      audienceAgentConversationId: STORY_PARITY_CIRCLE_CHAT_ID,
    },
    readers: ["bruno", "fabia", "austin"],
    circleAgentReaders: ["personlessGranted"],
  }),
  parityStory({
    name: "public-circle-shared-agent-chat",
    audience: {
      audienceKind: "agentChat",
      audienceAgentConversationId: STORY_PARITY_PUBLIC_CHAT_ID,
    },
    readers: ["bruno", "fabia"],
    circleAgentReaders: ["personless", "personlessGranted"],
  }),
  parityStory({
    name: "agent-chat-in-other-workspace",
    audience: {
      audienceKind: "agentChat",
      audienceAgentConversationId: STORY_PARITY_ELSEWHERE_CHAT_ID,
    },
    readers: [],
  }),
  parityStory({
    name: "member",
    audience: { audienceKind: "member", audienceMemberId: BRUNO_MEMBER_ID },
    readers: ["bruno"],
  }),
  parityStory({
    name: "inactive-member",
    audience: { audienceKind: "member", audienceMemberId: BRUNO_RE_MEMBER_ID },
    readers: [],
  }),
  parityStory({
    name: "other-workspace",
    audience: { audienceKind: "workspace" },
    readers: ["elsewhere"],
    organizationId: SANDBOX_ORG_ID,
  }),
];
