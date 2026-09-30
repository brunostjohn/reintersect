import type { ComponentProps } from "svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import Actions from "./Actions.test.svelte";

const mocks = vi.hoisted(() => ({
  decisions: { enabled: true, decided: true, pending: false, resolve: vi.fn() },
  executeEnabled: false,
}));

vi.mock("$lib/components/teams/postView/postDecisionState.svelte", () => ({
  usePostDecisionState: () => mocks.decisions,
}));
vi.mock("$lib/components/teams/postView/executeIntent.svelte", () => ({
  useExecuteIntent: () => ({
    enabled: mocks.executeEnabled,
    label: "Execute with Claude",
    pending: false,
    blockedReason: undefined,
  }),
}));
vi.mock("$lib/components/calls/callIntent.svelte", () => ({
  useCallIntent: () => ({ enabled: false }),
}));
vi.mock("$lib/components/zero", () => ({ useZero: () => ({}) }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

afterEach(() => {
  mocks.executeEnabled = false;
});

test.each([
  { decided: false, pending: false, label: "Resolve this conversation" },
  { decided: true, pending: false, label: "Update decision" },
  { decided: true, pending: true, label: "Update decision" },
])("floating action: $label, pending: $pending", async ({ decided, pending, label }) => {
  Object.assign(mocks.decisions, { decided, pending });
  const onResolve = vi.fn();
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(Actions, {
    target,
    props: {
      post: { id: "post", teamId: "circle" } as ComponentProps<typeof Actions>["post"],
      variant: "floating",
      onResolve,
      onExecute: vi.fn(),
    },
  });
  flushSync();

  try {
    const button = target.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    expect(button).not.toBeNull();
    expect(button?.disabled).toBe(pending);
    button?.click();
    expect(onResolve).toHaveBeenCalledTimes(pending ? 0 : 1);
  } finally {
    await unmount(component);
    target.remove();
  }
});

test.each([
  { label: "unpromoted app conversation", appStreamId: "stream", promotedAt: null, shown: false },
  { label: "promoted app conversation", appStreamId: "stream", promotedAt: 1, shown: true },
  { label: "circle conversation", appStreamId: null, promotedAt: null, shown: true },
])("resolve and execute on $label", async ({ appStreamId, promotedAt, shown }) => {
  Object.assign(mocks.decisions, { decided: false, pending: false });
  mocks.executeEnabled = true;
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(Actions, {
    target,
    props: {
      post: { id: "post", teamId: "circle", appStreamId, promotedAt } as ComponentProps<
        typeof Actions
      >["post"],
      variant: "floating",
      onResolve: vi.fn(),
      onExecute: vi.fn(),
    },
  });
  flushSync();

  try {
    const resolve = target.querySelector('button[aria-label="Resolve this conversation"]');
    expect(resolve !== null).toBe(shown);
    const execute = target.querySelector('button[aria-label="Execute with Claude"]');
    expect(execute !== null).toBe(shown);
  } finally {
    await unmount(component);
    target.remove();
  }
});
