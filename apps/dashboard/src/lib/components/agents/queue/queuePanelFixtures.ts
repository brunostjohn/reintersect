import type { QueuedMessageItem } from "$lib/components/agents/hooks";
import type { ConversationTodo } from "$lib/components/agents/model";
import { generateNKeysBetween } from "jittered-fractional-indexing";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface FixtureAuthor {
  readonly memberId: string;
  readonly firstName: string;
  readonly lastName: string;
}

const BRUNO: FixtureAuthor = { memberId: "member-bruno", firstName: "Bruno", lastName: "St John" };
const FABIA: FixtureAuthor = { memberId: "member-fabia", firstName: "Fabia", lastName: "Marsh" };
const AUSTIN: FixtureAuthor = { memberId: "member-austin", firstName: "Austin", lastName: "Reed" };

interface QueuedFixtureOptions {
  readonly id: string;
  readonly text: string;
  readonly position: string;
  readonly author?: FixtureAuthor;
  readonly status?: "Pending" | "Claimed";
}

export const queuedFixture = ({
  id,
  text,
  position,
  author = BRUNO,
  status = "Pending",
}: QueuedFixtureOptions) =>
  ({
    id,
    conversationId: "conversation-playground",
    authorId: author.memberId,
    kind: "Queued",
    status,
    content: doc(text),
    position,
    eventId: null,
    claimId: null,
    claimedAt: null,
    consumedAt: null,
    drainAttempts: 0,
    attachmentIds: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    author: {
      id: author.memberId,
      user: { firstName: author.firstName, lastName: author.lastName, image: null },
    },
  }) as unknown as QueuedMessageItem;

export const queueFixtures: ReadonlyArray<QueuedMessageItem> = [
  queuedFixture({ id: "queued-1", text: "How do I set up the project?", position: "a1" }),
  queuedFixture({
    id: "queued-2",
    text: "What is the roadmap for Q4?",
    position: "a2",
    author: FABIA,
  }),
  queuedFixture({
    id: "queued-3",
    text: "Update the default logo to the new mark and re-export every favicon size.",
    position: "a3",
    author: AUSTIN,
  }),
  queuedFixture({ id: "queued-4", text: "Please generate a changelog.", position: "a4" }),
];

export const longQueueFixtures: ReadonlyArray<QueuedMessageItem> = [
  ...queueFixtures,
  ...generateNKeysBetween("a4", null, 8, { jitterBits: 0 }).map((position, index) =>
    queuedFixture({
      id: `queued-extra-${index}`,
      text: `Follow-up question number ${index + 5} that someone stacked up while the agent was busy.`,
      position,
      author: index % 2 === 0 ? FABIA : BRUNO,
    }),
  ),
];

export const sendingQueueFixtures: ReadonlyArray<QueuedMessageItem> = [
  queuedFixture({
    id: "queued-sending",
    text: "How do I set up the project?",
    position: "a1",
    status: "Claimed",
  }),
  ...queueFixtures.slice(1),
];

export const longTodoFixtures: ReadonlyArray<ConversationTodo> = [
  { id: "long-todo-1", title: "Audit the auth flows", status: "completed" },
  { id: "long-todo-2", title: "Migrate the session store", status: "completed" },
  { id: "long-todo-3", title: "Wire up refresh rotation", status: "in_progress" },
  { id: "long-todo-4", title: "Backfill the audit log", status: "pending" },
  { id: "long-todo-5", title: "Add revocation endpoints", status: "pending" },
  { id: "long-todo-6", title: "Update the SDK examples", status: "pending" },
  { id: "long-todo-7", title: "Write the migration guide", status: "pending" },
  { id: "long-todo-8", title: "Announce the rollout window", status: "pending" },
];

export const todoFixtures: ReadonlyArray<ConversationTodo> = [
  {
    id: "todo-1",
    title: "Write project documentation",
    description: "Complete the README and API docs",
    status: "completed",
  },
  { id: "todo-2", title: "Implement authentication", status: "in_progress" },
  {
    id: "todo-3",
    title: "Fix bug #42",
    description: "Resolve crash on settings page",
    status: "pending",
  },
  { id: "todo-4", title: "Refactor queue logic", status: "pending" },
  { id: "todo-5", title: "Ship the release notes", status: "pending" },
];
