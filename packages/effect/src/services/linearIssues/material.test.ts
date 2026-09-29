import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Exit } from "effect";
import {
  ExternalReferenceNotFound,
  ExternalReferenceWorkspaceMismatch,
} from "#schema/externalReferences/index";
import {
  LINEAR_MATERIAL_OPENING_COMMENTS,
  LINEAR_MATERIAL_RECENT_COMMENTS,
  readLinearIssueMaterial,
} from "./material";

const ACCOUNT = "org_1";

const comment = (index: number, body = `Comment ${index}`) => ({
  id: `c${index}`,
  body,
  url: `https://linear.app/acme/issue/REI-1#comment-c${index}`,
  createdAt: new Date(Date.UTC(2026, 8, 1, 0, index)).toISOString(),
  user: { name: "Dana Whitfield", displayName: "dana" },
  botActor: null,
});

type Comment = ReturnType<typeof comment>;

interface PageOptions {
  readonly opening: readonly Comment[];
  readonly recent?: readonly Comment[];
  readonly description?: string | null;
}

const page = ({ opening, recent = opening, description = "Issue body" }: PageOptions) => ({
  data: {
    organization: { id: ACCOUNT },
    issue: {
      identifier: "REI-1",
      url: "https://linear.app/acme/issue/REI-1",
      title: "Retry the sync",
      description,
      createdAt: "2026-08-30T00:00:00.000Z",
      creator: { name: "Morgan Lee", displayName: null },
      opening: { nodes: opening },
      recent: { nodes: recent },
    },
  },
});

const read = (response: ReturnType<typeof page>) =>
  readLinearIssueMaterial({
    send: () => Effect.succeed(response),
    accountExternalId: ACCOUNT,
    identifier: "REI-1",
  });

const comments = (from: number, to: number) =>
  Array.map(Array.range(from, to), (index) => comment(index));

describe("readLinearIssueMaterial", () => {
  it.effect("combines the body and comments chronologically regardless of provider order", () =>
    Effect.gen(function* () {
      const material = yield* read(
        page({ opening: [comment(3), comment(1), comment(2)], recent: [comment(2), comment(3)] }),
      );

      expect(material.omittedKinds).toEqual([]);
      expect(material.parts.map((part) => part.partId)).toEqual([
        "body",
        "comment:c1",
        "comment:c2",
        "comment:c3",
      ]);
      expect(material.parts[0]).toMatchObject({
        kind: "body",
        author: "Morgan Lee",
        url: "https://linear.app/acme/issue/REI-1",
        text: "Issue body",
      });
      expect(material.parts[1]).toMatchObject({ kind: "comment", author: "dana" });
    }),
  );

  it.effect("keeps both ends of a long thread and reports the omitted middle", () =>
    Effect.gen(function* () {
      const opening = comments(1, LINEAR_MATERIAL_OPENING_COMMENTS);
      const recent = comments(1000, 999 + LINEAR_MATERIAL_RECENT_COMMENTS);

      const material = yield* read(page({ opening, recent }));
      const ids = material.parts.map((part) => part.partId);

      expect(material.omittedKinds).toEqual(["comment"]);
      expect(ids).toHaveLength(1 + opening.length + recent.length);
      expect(ids.at(1)).toBe("comment:c1");
      expect(ids.at(-1)).toBe(`comment:c${999 + LINEAR_MATERIAL_RECENT_COMMENTS}`);
    }),
  );

  it.effect("treats overlapping full windows as the complete thread", () =>
    Effect.gen(function* () {
      const all = comments(1, 150);

      const material = yield* read(
        page({
          opening: all.slice(0, LINEAR_MATERIAL_OPENING_COMMENTS),
          recent: all.slice(-LINEAR_MATERIAL_RECENT_COMMENTS),
        }),
      );

      expect(material.omittedKinds).toEqual([]);
      expect(material.parts).toHaveLength(1 + all.length);
    }),
  );

  it.effect("drops blank bodies and comments instead of emitting empty parts", () =>
    Effect.gen(function* () {
      const material = yield* read(
        page({ opening: [comment(1, "   "), comment(2)], description: null }),
      );

      expect(material.parts.map((part) => part.partId)).toEqual(["comment:c2"]);
    }),
  );

  it.effect("fails typed when the issue is missing or belongs to another workspace", () =>
    Effect.gen(function* () {
      const missing = yield* readLinearIssueMaterial({
        send: () => Effect.succeed({ data: { organization: { id: ACCOUNT }, issue: null } }),
        accountExternalId: ACCOUNT,
        identifier: "REI-1",
      }).pipe(Effect.exit);
      const foreign = yield* readLinearIssueMaterial({
        send: () => Effect.succeed(page({ opening: [] })),
        accountExternalId: "org_other",
        identifier: "REI-1",
      }).pipe(Effect.exit);

      expect(missing).toStrictEqual(
        Exit.fail(
          new ExternalReferenceNotFound({ message: "Issue was not found or is inaccessible" }),
        ),
      );
      expect(foreign).toStrictEqual(
        Exit.fail(
          new ExternalReferenceWorkspaceMismatch({
            message: "Issue belongs to a different Linear workspace",
          }),
        ),
      );
    }),
  );
});
