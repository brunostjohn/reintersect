import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";
import { readFileModelOutput } from "./readFileModelOutput";

const output = {
  path: "/tmp/image.png",
  content: "",
  hash: "hash",
  totalLines: 0,
  truncated: false,
  mediaType: "image/png",
  bytes: 3,
};
const mediaFixture = (failure?: "missing" | "defect") => {
  const calls: Array<{ path: string; repositoryId?: string }> = [];
  const layer = Layer.succeed(CodingWorkspace, {
    filePath: (input: { path: string; repositoryId?: string }) => {
      calls.push(input);
      return Effect.succeed({
        absolute: input.path,
        sandbox: {
          executeCommand: () => Effect.succeed({ exitCode: 0, stdout: "3" }),
          readBinaryFile: () => {
            if (failure === "defect") return Effect.die(new Error("secret=must-not-leak"));
            if (failure === "missing")
              return Effect.fail(
                new CodingActionableError({
                  code: "PATH_NOT_FOUND",
                  message: "File no longer exists.",
                }),
              );
            return Effect.succeed(new Uint8Array([1, 2, 3]));
          },
        },
      });
    },
  } as unknown as CodingWorkspace).pipe(
    Layer.merge(
      Layer.mergeAll(
        Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
        Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
      ),
    ),
  );

  return { calls, layer };
};

describe("ReadFile native result conversion", () => {
  it.scoped("uses sandbox paths for an attachment even when repository context is supplied", () => {
    const fixture = mediaFixture();
    const input = { path: "/mnt/reintersect-attachments/file.png", repositoryId: "repo-1" };
    return Effect.gen(function* () {
      const result = yield* readFileModelOutput({ input, output, inputModalities: ["image"] });
      expect(result.type).toBe("content");
      expect(fixture.calls).toEqual([input]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("returns safe errors instead of terminating result conversion", () => {
    const fixture = mediaFixture("missing");
    return Effect.gen(function* () {
      const result = yield* readFileModelOutput({
        input: { path: output.path },
        output,
        inputModalities: ["image"],
      });
      expect(result.type).toBe("error-text");
      expect(JSON.stringify(result)).toContain("PATH_NOT_FOUND");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("sanitizes unexpected defects at the model-output boundary", () => {
    const fixture = mediaFixture("defect");
    return Effect.gen(function* () {
      const result = yield* readFileModelOutput({
        input: { path: output.path },
        output,
        inputModalities: ["image"],
      });
      expect(result.type).toBe("error-text");
      expect(JSON.stringify(result)).toContain("INTERNAL_FAILURE");
      expect(JSON.stringify(result)).not.toContain("must-not-leak");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("does not read bytes for unsupported modalities or oversized media", () => {
    const fixture = mediaFixture();
    return Effect.gen(function* () {
      const plain = yield* readFileModelOutput({
        input: { path: output.path },
        output,
        inputModalities: [],
      });
      const large = yield* readFileModelOutput({
        input: { path: output.path },
        output: { ...output, bytes: 21 * 1024 * 1024 },
        inputModalities: ["image"],
      });
      expect(plain.type).toBe("json");
      expect(large.type).toBe("error-text");
      expect(fixture.calls).toEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
