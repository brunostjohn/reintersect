import type { LatestWorkStateOptions } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import {
  CALL_LAST_TIME_LINE_MAX_LENGTH,
  type CallLastTimeLineCall,
  callLastTimeLine,
} from "#calls/lastTimeLine";

const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    memoryExtrasOn: () => EffectModule.succeed(extras.enabled),
  };
});

beforeEach(() => {
  extras.enabled = true;
});

const CALL: CallLastTimeLineCall = {
  id: "call-2",
  organizationId: "org-1",
  postId: "post-1",
  teamId: "team-1",
};

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

interface Stored {
  readonly headline?: string;
  readonly decision?: string;
  readonly workState?: string;
}

const lastTimeTestLayer = ({ headline, decision, workState }: Stored) => {
  const previousCall = vi.fn((_query: unknown) =>
    Effect.succeed(headline === undefined ? null : { summary: { headline } }),
  );
  const postDecision = vi.fn((_query: unknown) =>
    Effect.succeed(decision === undefined ? null : { text: decision }),
  );
  const latestWorkState = vi.fn((_options: LatestWorkStateOptions) =>
    Effect.succeed(Option.map(Option.fromNullable(workState), (text) => ({ text }))),
  );

  return {
    latestWorkState,
    postDecision,
    previousCall,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        call: { findFirst: previousCall },
        agentMemory: { findFirst: postDecision },
      } as never),
      Layer.succeed(AgentMemory, { latestWorkState } as never),
      PosthogTestLayer,
    ),
  };
};

describe("callLastTimeLine", () => {
  it.effect("leads with the previous call's headline on the same conversation", () => {
    const stubs = lastTimeTestLayer({
      headline: "  Ship the annual plan first ",
      decision: "Pricing moves to annual only",
      workState: "Ada is rewriting the pricing page",
    });

    return Effect.gen(function* () {
      const line = yield* callLastTimeLine({ call: CALL, subject: SUBJECT });

      expect(line).toStrictEqual(
        Option.some({ source: "previous_call", text: "Ship the annual plan first" }),
      );
      expect(stubs.previousCall).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            postId: CALL.postId,
            id: { not: CALL.id },
            status: "ended",
            processingStatus: "ready",
          },
        }),
      );
      expect(stubs.postDecision).not.toHaveBeenCalled();
      expect(stubs.latestWorkState).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("falls back to the newest circle decision remembered from the conversation", () => {
    const stubs = lastTimeTestLayer({
      headline: "   ",
      decision: "Pricing moves to annual only",
      workState: "Ada is rewriting the pricing page",
    });

    return Effect.gen(function* () {
      const line = yield* callLastTimeLine({ call: CALL, subject: SUBJECT });

      expect(line).toStrictEqual(
        Option.some({ source: "decision", text: "Pricing moves to annual only" }),
      );
      expect(stubs.postDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: CALL.organizationId,
            scopeKey: `circle:${CALL.teamId}`,
            kind: "decision",
            provenance: { some: { postId: CALL.postId } },
            supersededAt: null,
          }),
        }),
      );
      expect(stubs.latestWorkState).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("falls back to the circle's recent work state readable by the subject", () => {
    const stubs = lastTimeTestLayer({ workState: "Ada is rewriting the pricing page" });

    return Effect.gen(function* () {
      const line = yield* callLastTimeLine({ call: CALL, subject: SUBJECT });

      expect(line).toStrictEqual(
        Option.some({ source: "work_state", text: "Ada is rewriting the pricing page" }),
      );
      expect(stubs.latestWorkState).toHaveBeenCalledWith({
        notBefore: new Date(-30 * 24 * 60 * 60 * 1000),
        scope: { kind: "circle", organizationId: CALL.organizationId, teamId: CALL.teamId },
        subject: SUBJECT,
      });
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("has nothing to say when memory holds nothing", () => {
    const stubs = lastTimeTestLayer({});

    return Effect.gen(function* () {
      expect(yield* callLastTimeLine({ call: CALL, subject: SUBJECT })).toStrictEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("stays silent without reading anything when the extras are off", () => {
    const stubs = lastTimeTestLayer({ headline: "Ship the annual plan first" });

    extras.enabled = false;

    return Effect.gen(function* () {
      expect(yield* callLastTimeLine({ call: CALL, subject: SUBJECT })).toStrictEqual(
        Option.none(),
      );
      expect(stubs.previousCall).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("clips a long line at a word boundary with an ellipsis", () => {
    const words = Array.from({ length: 40 }, (_, index) => `word${index}`).join(" \n ");
    const stubs = lastTimeTestLayer({ headline: words });

    return Effect.gen(function* () {
      const line = yield* callLastTimeLine({ call: CALL, subject: SUBJECT });
      const { text } = Option.getOrThrow(line);

      expect(text.length).toBeLessThanOrEqual(CALL_LAST_TIME_LINE_MAX_LENGTH);
      expect(text.endsWith("…")).toBe(true);
      expect(text).not.toContain("\n");

      const kept = text.slice(0, -1);
      const collapsed = words.replace(/\s+/gu, " ");

      expect(collapsed.startsWith(kept)).toBe(true);
      expect(collapsed.charAt(kept.length)).toBe(" ");
    }).pipe(Effect.provide(stubs.layer));
  });
});
