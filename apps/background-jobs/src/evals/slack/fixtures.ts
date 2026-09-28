import type { ProposalChannel } from "@reintersect/slack-export/proposal";
import type { NamedSlackEvalFixture, SlackEvalChannel } from "#evals/slack/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Order, pipe, Schema } from "effect";
import { EvalCorpusError, readJsonFixture } from "#evals/corpus";

const SnapshotChannelSchema = Schema.Struct({
  slackChannelId: Schema.String.pipe(Schema.pattern(/^[CG][A-Z0-9]+$/)),
  name: Schema.NonEmptyString,
  topic: Schema.String,
  purpose: Schema.String,
  memberCount: Schema.NullOr(Schema.NonNegativeInt),
  memberSlackIds: Schema.Array(Schema.String),
  isArchived: Schema.Boolean,
  isPrivate: Schema.Boolean,
  isGeneral: Schema.Boolean,
  createdAt: Schema.NullOr(Schema.DateFromString),
  newestMessageAt: Schema.optional(Schema.NullOr(Schema.DateFromString)),
});

const SlackEvalFixtureSchema = Schema.Struct({
  workspaceName: Schema.NonEmptyString,
  description: Schema.String,
  channels: Schema.NonEmptyArray(SnapshotChannelSchema),
});

export const toProposalChannel = (channel: SlackEvalChannel): ProposalChannel => ({
  slackChannelId: channel.slackChannelId,
  name: channel.name,
  topic: channel.topic,
  purpose: channel.purpose,
  memberCount: channel.memberCount,
  activeDaysInWindow: null,
  isArchived: channel.isArchived,
  isPrivate: channel.isPrivate,
  isGeneral: channel.isGeneral,
  memberSlackIds: channel.memberSlackIds,
  slackCreatedAtMs: channel.createdAt?.getTime() ?? null,
  newestMessageAtMs: channel.newestMessageAt?.getTime() ?? null,
});

export const readSlackEvalFixtures = Effect.fn("evals.slack.readFixtures")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = pipe(
    yield* fileSystem.readDirectory(directory),
    Array.filter((name) => name.endsWith(".json")),
    Array.sort(Order.string),
  );

  if (!Array.isNonEmptyReadonlyArray(names)) {
    return yield* new EvalCorpusError({ message: `No Slack fixtures found in ${directory}` });
  }

  return yield* Effect.forEach(names, (fileName) =>
    readJsonFixture(path.join(directory, fileName), SlackEvalFixtureSchema).pipe(
      Effect.mapError((cause) => new EvalCorpusError({ message: `${fileName}: ${String(cause)}` })),
      Effect.map(
        (fixture): NamedSlackEvalFixture => ({ name: path.basename(fileName, ".json"), fixture }),
      ),
    ),
  );
});
