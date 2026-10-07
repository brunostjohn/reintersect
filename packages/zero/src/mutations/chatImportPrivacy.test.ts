import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, HashMap, HashSet } from "effect";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { confirmGroupPrivacy, privacyCounts } from "#mutations/chatImportPrivacy";

const channels = HashMap.fromIterable(
  [
    { id: "general", kind: "text", isPrivate: false },
    { id: "leads", kind: "text", isPrivate: true },
    { id: "hiring", kind: "text", isPrivate: true },
    { id: "offsite", kind: "privateThread", isPrivate: true },
  ].map((channel) => [channel.id, channel] as const),
);

const teams = [
  { id: "team-open", visibility: "public" as const },
  { id: "team-closed", visibility: "private" as const },
];

const create = (visibility: "public" | "private") => ({ _tag: "create" as const, visibility });

const group = (
  channelIds: ReadonlyArray<string>,
  target: ReturnType<typeof create> | { readonly _tag: "existing"; readonly teamId: string },
  widenedChannelIds: ReadonlyArray<string> = [],
) => ({ groupId: `group-${channelIds.join("-")}`, channelIds, widenedChannelIds, target });

const confirm = (
  groups: ReadonlyArray<ReturnType<typeof group>>,
  folds: ReadonlyArray<{ readonly channelId: string; readonly groupId: string }> = [],
  generalGroupIds: ReadonlyArray<string> = [],
) =>
  confirmGroupPrivacy({
    groups,
    folds,
    channelsById: channels,
    teams,
    generalGroupIds: HashSet.fromIterable(generalGroupIds),
  });

const generalOnly = Exit.fail(
  new InvalidArgumentException({
    message: "The General Circle stays public and only takes channels everyone may read.",
    argumentName: "groups",
  }),
);

describe("confirmGroupPrivacy", () => {
  it.effect("stores a group with an unwidened private channel as private", () =>
    Effect.gen(function* () {
      const [mixed] = yield* confirm([group(["general", "leads"], create("public"))]);

      expect(mixed).toMatchObject({
        privateSourceIds: ["leads"],
        widenedChannelIds: [],
        createVisibility: "private",
      });
    }),
  );

  it.effect("keeps a group public only when every private source is widened", () =>
    Effect.gen(function* () {
      const [partly, fully] = yield* confirm([
        group(["leads", "hiring"], create("public"), ["leads"]),
        group(["general", "leads"], create("public"), ["leads"]),
      ]);

      expect(partly?.createVisibility).toBe("private");
      expect(fully).toMatchObject({ createVisibility: "public", widenedChannelIds: ["leads"] });
    }),
  );

  it.effect("counts a folded private channel as a source of the group it folds into", () =>
    Effect.gen(function* () {
      const target = group(["general"], create("public"));
      const [folded] = yield* confirm([target], [{ channelId: "leads", groupId: target.groupId }]);

      expect(folded).toMatchObject({ privateSourceIds: ["leads"], createVisibility: "private" });
    }),
  );

  it.effect("rejects a widen that names a channel which is not a private source", () =>
    Effect.gen(function* () {
      const result = yield* confirm([group(["general"], create("public"), ["general"])]).pipe(
        Effect.exit,
      );

      expect(result).toStrictEqual(
        Exit.fail(
          new InvalidArgumentException({
            message: "Only this Circle's private channels can be widened.",
            argumentName: "groups",
          }),
        ),
      );
    }),
  );

  it.effect("rejects an unwidened private channel in an existing public circle only", () =>
    Effect.gen(function* () {
      const open = { _tag: "existing" as const, teamId: "team-open" };
      const closed = { _tag: "existing" as const, teamId: "team-closed" };

      expect(yield* confirm([group(["leads"], open)]).pipe(Effect.exit)).toStrictEqual(
        Exit.fail(
          new NotAllowedException({
            message: "A private channel can't join a public Circle unless you confirm it.",
          }),
        ),
      );
      expect(yield* confirm([group(["leads"], open, ["leads"])]).pipe(Effect.exit)).toStrictEqual(
        Exit.succeed([
          {
            groupId: "group-leads",
            privateSourceIds: ["leads"],
            privateThreadIds: [],
            widenedChannelIds: ["leads"],
            createVisibility: null,
          },
        ]),
      );
      expect(Exit.isSuccess(yield* confirm([group(["leads"], closed)]).pipe(Effect.exit))).toBe(
        true,
      );
    }),
  );

  it.effect("gives a private thread a private circle of its own and nothing else", () =>
    Effect.gen(function* () {
      const ownCircle = Exit.fail(
        new InvalidArgumentException({
          message: "A private thread gets a private Circle of its own.",
          argumentName: "groups",
        }),
      );
      const [alone] = yield* confirm([group(["offsite"], create("public"))]);

      expect(alone).toMatchObject({ privateThreadIds: ["offsite"], createVisibility: "private" });
      expect(
        yield* confirm([group(["offsite", "general"], create("private"))]).pipe(Effect.exit),
      ).toStrictEqual(ownCircle);
      expect(
        yield* confirm([group(["offsite"], create("public"), ["offsite"])]).pipe(Effect.exit),
      ).toStrictEqual(ownCircle);
      expect(
        yield* confirm([group(["offsite"], { _tag: "existing", teamId: "team-closed" })]).pipe(
          Effect.exit,
        ),
      ).toStrictEqual(ownCircle);
      expect(
        yield* confirm(
          [group(["general"], create("private"))],
          [{ channelId: "offsite", groupId: "group-general" }],
        ).pipe(Effect.exit),
      ).toStrictEqual(
        Exit.fail(
          new InvalidArgumentException({
            message: "A private thread can't fold into a conversation.",
            argumentName: "folds",
          }),
        ),
      );
    }),
  );

  it.effect("counts private channels, widens and private threads for analytics", () =>
    Effect.gen(function* () {
      const privacy = yield* confirm([
        group(["general", "leads"], create("public"), ["leads"]),
        group(["hiring"], create("private")),
        group(["offsite"], create("private")),
      ]);

      expect(privacyCounts(privacy)).toStrictEqual({
        private_channels: 2,
        private_channels_widened: 1,
        circles_widened: 1,
        private_threads_included: 1,
      });
    }),
  );

  it.effect(
    "refuses a General group holding an unwidened private channel or a private thread",
    () =>
      Effect.gen(function* () {
        const open = { _tag: "existing" as const, teamId: "team-open" };
        const general = (channelIds: ReadonlyArray<string>, widened: ReadonlyArray<string> = []) =>
          confirm([group(channelIds, open, widened)], [], [`group-${channelIds.join("-")}`]);

        expect(yield* general(["general", "leads"]).pipe(Effect.exit)).toStrictEqual(generalOnly);
        expect(yield* general(["offsite"]).pipe(Effect.exit)).toStrictEqual(generalOnly);
        expect(yield* general(["general", "leads"], ["leads"]).pipe(Effect.exit)).toStrictEqual(
          Exit.succeed([
            {
              groupId: "group-general-leads",
              privateSourceIds: ["leads"],
              privateThreadIds: [],
              widenedChannelIds: ["leads"],
              createVisibility: null,
            },
          ]),
        );
      }),
  );

  it.effect("refuses to make the General group private, with or without private channels", () =>
    Effect.gen(function* () {
      const closed = { _tag: "existing" as const, teamId: "team-closed" };
      const general = (target: Parameters<typeof group>[1], channelIds: ReadonlyArray<string>) =>
        confirm([group(channelIds, target)], [], [`group-${channelIds.join("-")}`]).pipe(
          Effect.exit,
        );

      expect(yield* general(create("private"), ["general", "leads"])).toStrictEqual(generalOnly);
      expect(yield* general(create("private"), ["general"])).toStrictEqual(generalOnly);
      expect(yield* general(closed, ["general"])).toStrictEqual(generalOnly);
      expect(Exit.isSuccess(yield* general(create("public"), ["general"]))).toBe(true);
    }),
  );

  it.effect("stores each widened channel once", () =>
    Effect.gen(function* () {
      const [widened] = yield* confirm([
        group(["general", "leads"], create("public"), ["leads", "leads"]),
      ]);

      expect(widened).toMatchObject({ createVisibility: "public", widenedChannelIds: ["leads"] });
    }),
  );
});
