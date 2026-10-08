import type { WaitlistStreamEvent } from "@reintersect/effect/workspaceAccess";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ResendTest, ResendTestLayer } from "@reintersect/effect/test";
import { signInLink } from "@reintersect/effect/workspaceAccess";
import { Effect, Layer, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { SendYoureInEmail } from "#jobs/sendYoureInEmail";
import { WaitlistStreamScheduling } from "#services/waitlistStreamScheduling";

const environment = vi.hoisted(() => ({ dev: false }));

vi.mock("@reintersect/effect/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/effect/utils")>()),
  get dev() {
    return environment.dev;
  },
}));

const NOW = new Date("2026-10-07T12:00:00.000Z");

const SENDER = {
  id: "user_grace",
  name: "Grace Hopper",
  firstName: "Grace",
  lastName: "Hopper",
  image: null,
  imageTransformedAt: null,
};

interface ScheduledStreamEvent {
  readonly event: WaitlistStreamEvent;
  readonly idempotencyKey: string;
}

interface YoureInTestOptions {
  readonly accepted?: boolean;
  readonly sender?: typeof SENDER | null;
}

const youreInTestLayer = ({ accepted = true, sender = null }: YoureInTestOptions = {}) => {
  const findWaitlist = vi.fn(() =>
    Effect.succeed({ id: "wl_1", accepted, name: "Ana Ruiz", user: { name: "Ana R" } }),
  );
  const updateWaitlist = vi.fn((_: unknown) => Effect.succeed({ id: "wl_1" }));
  const findUser = vi.fn((_: unknown) => Effect.succeed(sender));
  const scheduled: Array<ScheduledStreamEvent> = [];
  const prisma = Layer.succeed(PrismaService, {
    waitlist: { findUnique: findWaitlist, update: updateWaitlist },
    user: { findFirst: findUser },
  } as never);
  const streamScheduling = Layer.succeed(WaitlistStreamScheduling, {
    scheduleEvent: (event, idempotencyKey) =>
      Effect.sync(() => {
        scheduled.push({ event, idempotencyKey });
      }),
  });

  return {
    findWaitlist,
    updateWaitlist,
    findUser,
    scheduled,
    layer: Layer.mergeAll(prisma, streamScheduling, ResendTestLayer),
  };
};

const sentEmail = (payload: unknown) =>
  payload as { readonly html: string; readonly text: string; readonly subject: string };

describe("SendYoureInEmail", () => {
  beforeEach(() => {
    environment.dev = false;
  });

  it.effect("sends the letter, records it and posts it to the stream", () => {
    const { layer, updateWaitlist, scheduled } = youreInTestLayer();

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* TestClock.setTime(NOW.getTime());
      yield* SendYoureInEmail.run({ email: "Ana@Acme.com" }, Option.none());

      const sent = yield* resend.getSentEmails;
      const email = sentEmail(sent[0]?.payload);

      expect(sent).toHaveLength(1);
      expect(sent[0]?.payload).toMatchObject({
        from: "Reintersect <hello@reintersect.com>",
        to: "Ana@Acme.com",
        subject: "You're in on Reintersect",
      });
      expect(email.html).toContain(`href="${signInLink("Ana@Acme.com")}"`);
      expect(email.html).toContain("Create your workspace");
      expect(email.text.replaceAll("\u00a0", " ")).toContain(
        "Hi Ana, your Reintersect access is ready.",
      );
      expect(email.html).not.toContain("—");
      expect(updateWaitlist).toHaveBeenCalledWith({
        where: { id: "wl_1" },
        data: { youreInSentAt: NOW },
      });
      expect(scheduled).toStrictEqual([
        {
          event: { waitlistId: "wl_1", event: { _tag: "youre_in_sent" } },
          idempotencyKey: `waitlist:wl_1:youre_in_sent:${NOW.getTime()}`,
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("shows the Retool caller's face when their email matches a user", () => {
    const { layer, findUser } = youreInTestLayer({ sender: SENDER });

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendYoureInEmail.run(
        { email: "ana@acme.com", senderEmail: "Grace@Reintersect.com" },
        Option.none(),
      );

      const sent = yield* resend.getSentEmails;

      expect(findUser).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { email: { equals: "Grace@Reintersect.com", mode: "insensitive" } },
        }),
      );
      expect(sentEmail(sent[0]?.payload).html).toContain('alt="Grace Hopper"');
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends without a face when the caller has no account", () => {
    const { layer } = youreInTestLayer({ sender: null });

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendYoureInEmail.run(
        { email: "ana@acme.com", senderEmail: "ops@reintersect.com" },
        Option.none(),
      );

      const sent = yield* resend.getSentEmails;

      expect(sent).toHaveLength(1);
      expect(sentEmail(sent[0]?.payload).html).not.toContain('alt="Grace Hopper"');
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends nothing to a person who is no longer approved", () => {
    const { layer, updateWaitlist, scheduled } = youreInTestLayer({ accepted: false });

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendYoureInEmail.run({ email: "ana@acme.com" }, Option.none());

      expect(yield* resend.getSentEmails).toHaveLength(0);
      expect(updateWaitlist).not.toHaveBeenCalled();
      expect(scheduled).toHaveLength(0);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips everything in local development", () => {
    const { layer, findWaitlist, scheduled } = youreInTestLayer();

    environment.dev = true;

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendYoureInEmail.run({ email: "ana@acme.com" }, Option.none());

      expect(yield* resend.getSentEmails).toHaveLength(0);
      expect(findWaitlist).not.toHaveBeenCalled();
      expect(scheduled).toHaveLength(0);
    }).pipe(Effect.provide(layer));
  });
});
