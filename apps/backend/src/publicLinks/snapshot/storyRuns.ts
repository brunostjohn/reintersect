import type { SharedCallTarget } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { StoryAuthorContext } from "./storyPeople";
import type {
  FrozenStoryRun,
  FrozenStoryUnit,
  StoryBlockOwnership,
  StoryCleanFacts,
} from "./types";
import { freezeStoryMemos, STORY_MEMO_FREEZE_SELECT } from "@reintersect/background-jobs";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { sanitizeSharedDocument } from "@reintersect/tiptap/server";
import { Array, DateTime, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { publicChatBody, uploadIds } from "./chatBody";
import { CHAT_FILE_SELECT, publicFileResources } from "./chatMedia";
import { VISIBLE_MESSAGE_WHERE } from "./chatRows";
import { cleanNode } from "./storyClean";
import { storyAuthor } from "./storyPeople";

type RunUnit = Extract<FrozenStoryUnit, { readonly _tag: "Run" }>;

const NO_VIDEOS = { videoIds: HashSet.empty<string>() };

const EMPTY_DOC: JSONContent = { type: "doc", content: [] };

const runsFailure = () => new DbError({ message: "Failed to load the messages a story quotes" });

export interface LoadStoryRunRowsOptions {
  readonly organizationId: string;
  readonly runs: ReadonlyArray<RunUnit>;
}

export const loadStoryRunRows = Effect.fn("publicLinks.snapshot.storyRunRows")(function* ({
  organizationId,
  runs,
}: LoadStoryRunRowsOptions) {
  const db = yield* PrismaService;

  const messageIds = Array.dedupe(Array.flatMap(runs, ({ messageIds: ids }) => ids));
  const teamIds = Array.dedupe(Array.map(runs, ({ teamId }) => teamId));

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return { rows: [], circles: [] };

  const [rows, circles] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findMany({
        where: {
          id: { in: messageIds },
          teamId: { in: teamIds },
          team: { orgId: organizationId },
          uploadStaged: false,
          ...VISIBLE_MESSAGE_WHERE,
        },
        select: {
          id: true,
          teamId: true,
          content: true,
          createdAt: true,
          author: { select: ACTOR_IDENTITY_SELECT },
          attachments: { where: { status: "Uploaded" }, select: CHAT_FILE_SELECT },
          voiceMemos: { select: STORY_MEMO_FREEZE_SELECT },
        },
      }),
      db.team.findMany({
        where: { id: { in: teamIds }, orgId: organizationId },
        select: { id: true, name: true, emoji: true },
      }),
    ],
    { concurrency: 2 },
  );

  return { rows, circles };
}, Effect.mapError(runsFailure));

type StoryRunRows = Effect.Effect.Success<ReturnType<typeof loadStoryRunRows>>;

type StoryRunRow = StoryRunRows["rows"][number];

export interface FreezeStoryRunsOptions {
  readonly runs: ReadonlyArray<RunUnit>;
  readonly loaded: StoryRunRows;
  readonly token: string;
  readonly authors: StoryAuthorContext;
  readonly facts: StoryCleanFacts;
}

export const freezeStoryRuns = ({
  runs,
  loaded,
  token,
  authors,
  facts,
}: FreezeStoryRunsOptions) => {
  const messages = HashMap.fromIterable(Array.map(loaded.rows, (row) => [row.id, row] as const));
  const places = HashMap.fromIterable(
    Array.map(loaded.circles, ({ id, name, emoji }) => [id, { name, emoji }] as const),
  );
  const context = {
    machine: false,
    deletable: false,
    origins: HashMap.empty<string, StoryBlockOwnership>(),
    facts,
  };

  const frozenMessage = (row: StoryRunRow) => {
    const scope = {
      teamId: row.teamId,
      sharedIds: HashSet.empty<string>(),
      calls: HashMap.empty<string, SharedCallTarget>(),
    };
    const referenced = HashSet.fromIterable(uploadIds(row.content));
    const files = Array.filter(row.attachments, ({ id }) => HashSet.has(referenced, id));
    const spoken = freezeStoryMemos({ content: row.content, memos: row.voiceMemos });
    const body = Option.getOrElse(
      Array.head(cleanNode(publicChatBody(spoken.content, NO_VIDEOS), context).nodes),
      () => EMPTY_DOC,
    );

    return {
      files,
      message: {
        id: row.id,
        author: storyAuthor(row.author, authors),
        createdAt: DateTime.unsafeMake(row.createdAt),
        content: sanitizeSharedDocument(scope, body),
        fileIds: Array.map(files, ({ id }) => id),
        ...(Array.isNonEmptyReadonlyArray(spoken.memos) ? { memos: spoken.memos } : {}),
      },
    };
  };

  const frozen = Array.map(runs, (run) => ({
    run,
    messages: Array.filterMap(run.messageIds, (id) =>
      pipe(
        HashMap.get(messages, id),
        Option.filter((row) => row.teamId === run.teamId),
        Option.map(frozenMessage),
      ),
    ),
  }));

  return {
    runs: HashMap.fromIterable(
      Array.map(
        frozen,
        ({ run, messages: shown }) =>
          [
            run.blockId,
            {
              circle: Option.getOrNull(HashMap.get(places, run.teamId)),
              messages: Array.map(shown, ({ message }) => message),
            } satisfies FrozenStoryRun,
          ] as const,
      ),
    ),
    resources: publicFileResources({
      token,
      rows: Array.flatMap(frozen, ({ messages: shown }) =>
        Array.flatMap(shown, ({ files }) => files),
      ),
    }),
  };
};

export const storyRunContents = (loaded: StoryRunRows) =>
  Array.map(loaded.rows, ({ content }) => content);
