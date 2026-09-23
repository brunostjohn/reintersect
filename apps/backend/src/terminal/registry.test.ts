import { describe, expect, it } from "@effect/vitest";
import { PANEL_TAB_LIMIT } from "@reintersect/zero/mutations";
import { Array, Deferred, Effect, Exit, Scope } from "effect";
import { TerminalRegistry } from "#terminal/registry";

const admission = (tabId: string, connectionId = `${tabId}-connection`) => ({
  conversationId: "conversation-1",
  memberId: "member-1",
  tabId,
  connectionId,
});

describe("terminal registry", () => {
  it.effect("supersedes the previous socket for the same tab", () =>
    Effect.gen(function* () {
      const registry = yield* TerminalRegistry;
      const first = yield* Scope.make();
      const second = yield* Scope.make();

      const previous = yield* registry.admit(admission("tab-1", "a")).pipe(Scope.extend(first));
      const current = yield* registry.admit(admission("tab-1", "b")).pipe(Scope.extend(second));

      expect(yield* Deferred.isDone(previous)).toBe(true);
      expect(yield* Deferred.isDone(current)).toBe(false);
    }).pipe(Effect.provide(TerminalRegistry.Default)),
  );

  it.effect("rejects sockets past the per-conversation tab limit", () =>
    Effect.gen(function* () {
      const registry = yield* TerminalRegistry;
      const scope = yield* Scope.make();

      yield* Effect.forEach(Array.range(1, PANEL_TAB_LIMIT), (index) =>
        registry.admit(admission(`tab-${index}`)).pipe(Scope.extend(scope)),
      );
      const rejected = yield* registry
        .admit(admission("tab-extra"))
        .pipe(Effect.scoped, Effect.flip);
      const otherConversation = yield* registry
        .admit({ ...admission("tab-other"), conversationId: "conversation-2" })
        .pipe(Effect.scoped, Effect.exit);

      expect(rejected._tag).toBe("TerminalCapacityError");
      expect(Exit.isSuccess(otherConversation)).toBe(true);
    }).pipe(Effect.provide(TerminalRegistry.Default)),
  );

  it.effect("frees a slot when a socket closes but keeps the socket that superseded it", () =>
    Effect.gen(function* () {
      const registry = yield* TerminalRegistry;
      const superseded = yield* Scope.make();
      const kept = yield* Scope.make();

      yield* registry
        .admit(admission("tab-1", "old"))
        .pipe(Scope.extend(superseded), Effect.asVoid);
      yield* registry.admit(admission("tab-1", "new")).pipe(Scope.extend(kept), Effect.asVoid);
      yield* Scope.close(superseded, Exit.void);
      yield* Effect.forEach(Array.range(2, PANEL_TAB_LIMIT), (index) =>
        registry.admit(admission(`tab-${index}`)).pipe(Scope.extend(kept)),
      );

      const full = yield* registry.admit(admission("tab-extra")).pipe(Effect.scoped, Effect.flip);

      yield* Scope.close(kept, Exit.void);

      const reopened = yield* registry
        .admit(admission("tab-extra"))
        .pipe(Effect.scoped, Effect.exit);

      expect(full._tag).toBe("TerminalCapacityError");
      expect(Exit.isSuccess(reopened)).toBe(true);
    }).pipe(Effect.provide(TerminalRegistry.Default)),
  );
});
