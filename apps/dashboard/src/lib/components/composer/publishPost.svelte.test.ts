// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostPublisherHarness from "./PostPublisherHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  create: vi.fn((args: unknown) => args),
  mutate: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { post: { create: mocks.create } },
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/components/zero", () => ({ useZero: () => ({ mutate: mocks.mutate }) }));
vi.mock("$lib/utils", () => ({ dev: false }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));

interface MutationOutcome {
  type: "complete" | "error";
  error?: unknown;
}

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHarness = () => {
  const harness = mount(PostPublisherHarness, { target: document.body });
  mounted.push(harness);
  harness.setTitle("A useful title");
  harness.setContent("A useful body");
  flushSync();
  return harness;
};

const deferMutation = () => {
  const client = Promise.withResolvers<MutationOutcome>();
  const server = Promise.withResolvers<MutationOutcome>();
  mocks.mutate.mockReturnValue({ client: client.promise, server: server.promise });
  return { client, server };
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("createPostPublisher", () => {
  it("exposes client acceptance without waiting for the server", async () => {
    const mutation = deferMutation();
    const harness = mountHarness();
    const publication = harness.publish("draft-id");

    expect(publication).toBeDefined();
    if (!publication) return;

    expect(publication.path).toMatch(
      /^\/circles\/circle-slug\/conversation\/a-useful-title-[a-z0-9]{8}$/,
    );
    expect(publication.postId).toMatch(/^a-useful-title-[a-z0-9]{8}$/);
    expect(harness.isPending()).toBe(true);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.any(Object),
        draftId: "draft-id",
        id: publication.postId,
        teamSlug: "circle-slug",
        title: expect.any(Object),
      }),
    );

    const serverSettled = vi.fn();
    void publication.server.then(serverSettled);
    mutation.client.resolve({ type: "complete" });

    expect(await publication.client).toBe(true);
    expect(serverSettled).not.toHaveBeenCalled();
    expect(harness.isPending()).toBe(true);

    mutation.server.resolve({ type: "complete" });
    expect(await publication.server).toBe(true);
    expect(harness.isPending()).toBe(false);
  });

  it("reports client rejection and allows another attempt", async () => {
    const firstMutation = deferMutation();
    const harness = mountHarness();
    const publication = harness.publish();
    if (!publication) throw new Error("Expected publication");

    firstMutation.client.resolve({ type: "error", error: new Error("offline") });

    expect(await publication.client).toBe(false);
    expect(harness.isPending()).toBe(false);
    expect(mocks.toastError).toHaveBeenCalledWith("This conversation couldn’t be posted.", {
      description: "Please try again.",
    });

    deferMutation();
    expect(harness.publish()).toBeDefined();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
  });

  it("reports a late server rejection once", async () => {
    const mutation = deferMutation();
    const harness = mountHarness();
    const publication = harness.publish();
    if (!publication) throw new Error("Expected publication");

    mutation.client.resolve({ type: "complete" });
    expect(await publication.client).toBe(true);

    mutation.server.resolve({ type: "error", error: new Error("rejected") });
    expect(await publication.server).toBe(false);
    expect(mocks.capture).toHaveBeenCalledOnce();
    expect(mocks.toastError).toHaveBeenCalledOnce();
  });

  it("does not start a second publication while one is pending", () => {
    deferMutation();
    const harness = mountHarness();

    expect(harness.publish()).toBeDefined();
    expect(harness.publish()).toBeUndefined();
    expect(mocks.mutate).toHaveBeenCalledOnce();
  });
});
