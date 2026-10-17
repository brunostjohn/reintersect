// i18n-ignore-file: story fixture content standing in for agent chat data
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { turnStateFixture } from "$lib/story/turnStateFixtures";

export type ChatStoryState =
  | "loading"
  | "populated"
  | "replying"
  | "noSummary"
  | "unavailable"
  | "error"
  | "longTitle"
  | "fallback";

export const CHAT_STORY_ID = "agentreplychatstory";

export const CHAT_STORY_POST_ID = "agentreplychatstorypost";

export const CHAT_STORY_TITLE = "Billing migration rollout";

export const CHAT_STORY_LONG_TITLE =
  "Billing migration rollout for the EU workspaces, including the freeze window, the rollback owner and the customer notice";

export const CHAT_STORY_SUMMARY = "Picking the EU freeze window and who owns the rollback.";

export const CHAT_STORY_STARTER = "Maya";

export const CHAT_STORY_MESSAGE_COUNT = 14;

const LAST_ACTIVITY_MS = 2 * 60_000;

interface StoryPersonOptions {
  key: string;
  firstName: string;
  lastName: string;
}

const person = ({ key, firstName, lastName }: StoryPersonOptions) => ({
  id: `member-${key}`,
  user: {
    id: `user-${key}`,
    name: `${firstName} ${lastName}`,
    firstName,
    lastName,
    image: null,
  },
});

const MAYA = person({ key: "maya", firstName: CHAT_STORY_STARTER, lastName: "Okafor" });
const THEO = person({ key: "theo", firstName: "Theo", lastName: "Martin" });
const RUI = person({ key: "rui", firstName: "Rui", lastName: "Costa" });

const turn = (fields: { readonly ongoingStreamId?: string }) =>
  turnStateFixture({ id: CHAT_STORY_ID, messageCount: CHAT_STORY_MESSAGE_COUNT, ...fields });

const row = (now: number, overrides: Record<string, unknown>) => ({
  id: CHAT_STORY_ID,
  memberId: MAYA.id,
  purpose: "chat",
  title: CHAT_STORY_TITLE,
  lastMessageAt: now - LAST_ACTIVITY_MS,
  ...turn({}),
  initiatedFromPostId: CHAT_STORY_POST_ID,
  initiatedFromReplyId: "agentreplychatstoryroot",
  deletedAt: null,
  member: MAYA,
  participants: [MAYA, THEO, RUI].map((member, index) => ({
    id: `agentreplychatstoryparticipant${index}`,
    memberId: member.id,
    conversationId: CHAT_STORY_ID,
    lastParticipatedAt: now - index * 60_000,
    member,
  })),
  summaries: [
    {
      id: "agentreplychatstorysummary",
      memberAgentConversationId: CHAT_STORY_ID,
      summary: CHAT_STORY_SUMMARY,
      deletedAt: null,
    },
  ],
  ...overrides,
});

const chatRow = (state: ChatStoryState, now: number) => {
  switch (state) {
    case "loading":
    case "error":
    case "unavailable":
    case "fallback":
      return undefined;
    case "populated":
      return row(now, {});
    case "replying":
      return row(now, {
        ...turn({ ongoingStreamId: "agentreplychatstorystream" }),
        lastMessageAt: now,
      });
    case "noSummary":
      return row(now, { summaries: [] });
    case "longTitle":
      return row(now, { title: CHAT_STORY_LONG_TITLE });
  }
};

const chatDetails = (state: ChatStoryState) => {
  switch (state) {
    case "loading":
      return UNKNOWN;
    case "error":
      return ERRORED;
    default:
      return COMPLETE;
  }
};

interface ChatStoryViewOptions {
  state: ChatStoryState;
  now: number;
}

export const chatStoryView = ({ state, now }: ChatStoryViewOptions) => ({
  current: chatRow(state, now),
  details: chatDetails(state),
});
