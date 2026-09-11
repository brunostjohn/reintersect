import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface RemoteFormCallbackInput {
  data: { email: string };
  form: HTMLFormElement;
  submit: () => Promise<boolean>;
}

type RemoteFormCallback = (input: RemoteFormCallbackInput) => Promise<void> | void;

const remote = vi.hoisted(() => ({
  enhance: vi.fn(),
  pending: 0,
  submit: vi.fn(),
}));

const waitlistCount = vi.hoisted(() => ({
  current: 814 as number | undefined,
  error: undefined as unknown,
}));

const analytics = vi.hoisted(() => ({
  capture: vi.fn(),
  identify: vi.fn(),
}));

vi.mock("$lib/remote/addToWaitlist.remote", () => ({
  addToWaitlist: { for: () => remote },
}));

vi.mock("$lib/remote/getWaitlistCount.remote", () => ({
  getWaitlistCount: () => waitlistCount,
}));

vi.mock("$lib/analytics", () => analytics);

vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));

const createDeferred = <T>() => {
  const resolver: { current: (value: T) => void } = {
    current: () => undefined,
  };
  const promise = new Promise<T>((promiseResolve) => {
    resolver.current = promiseResolve;
  });

  return { promise, resolve: (value: T) => resolver.current(value) };
};

const helperLine = () => {
  const line = document.querySelector<HTMLElement>("form p[id$='-helper']");
  if (!line) throw new Error("helper line missing");
  return line;
};

const renderWaitlist = async (surface: "hero" | "closing" = "hero") => {
  const { default: Waitlist } = await import("./Waitlist.svelte");
  const view = render(Waitlist, { props: { inputId: `${surface}-email`, surface } });
  const input = (await screen.findByLabelText("Email")) as HTMLInputElement;
  const form = view.container.querySelector("form");

  if (!form) throw new Error("Expected waitlist form");

  return { form, input, view };
};

const submitEmail = async (form: HTMLFormElement, input: HTMLInputElement, email: string) => {
  await fireEvent.input(input, { target: { value: email } });
  await fireEvent.submit(form);
};

beforeEach(() => {
  remote.pending = 0;
  remote.submit.mockResolvedValue(true);
  remote.enhance.mockImplementation((callback: RemoteFormCallback) => ({
    onsubmit: async (event: SubmitEvent) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const email = new FormData(form).get("email");

      await callback({ form, data: { email: String(email) }, submit: remote.submit });
    },
  }));
  waitlistCount.current = 814;
  waitlistCount.error = undefined;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Waitlist", () => {
  it("confirms a hero signup, resets the form, and attributes the committed event", async () => {
    const { form, input } = await renderWaitlist("hero");

    await submitEmail(form, input, "hero@example.com");

    expect(await screen.findByText("You’re on the list.")).toBeTruthy();
    expect(input.value).toBe("");
    expect(within(helperLine()).getByText("814")).toBeTruthy();
    expect(helperLine().textContent).toContain(
      "people on the waitlist. We’re inviting teams gradually.",
    );
    expect(analytics.identify).toHaveBeenCalledExactlyOnceWith("hero@example.com");
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("waitlist_joined", {
      email: "hero@example.com",
      surface: "hero",
    });
  });

  it("attributes a closing signup separately", async () => {
    const { form, input } = await renderWaitlist("closing");

    await submitEmail(form, input, "closing@example.com");

    await screen.findByText("You’re on the list.");
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("waitlist_joined", {
      email: "closing@example.com",
      surface: "closing",
    });
  });

  it("keeps one request active during rapid duplicate submits", async () => {
    const deferred = createDeferred<boolean>();
    remote.submit.mockReturnValue(deferred.promise);
    const { form, input } = await renderWaitlist();

    await fireEvent.input(input, { target: { value: "duplicate@example.com" } });
    const firstSubmit = fireEvent.submit(form);
    const secondSubmit = fireEvent.submit(form);

    expect((await screen.findByRole("status")).textContent).toContain("Joining…");
    expect((screen.getByRole("button", { name: "Joining…" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(remote.submit).toHaveBeenCalledOnce();

    deferred.resolve(true);
    await firstSubmit;
    await secondSubmit;
    expect(await screen.findByText("You’re on the list.")).toBeTruthy();
  });

  it("shows a recoverable error when the remote form rejects validation", async () => {
    remote.submit.mockResolvedValue(false);
    const { form, input } = await renderWaitlist();

    await submitEmail(form, input, "invalid@example.com");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "That didn’t go through. Try again.",
    );
    expect(helperLine().textContent).toContain("That didn’t go through. Try again.");
    expect(helperLine().textContent).not.toContain("people on the waitlist");
    expect(input.value).toBe("invalid@example.com");
    expect(
      (screen.getByRole("button", { name: "Get early access" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it("shows the same recoverable error when submit throws", async () => {
    remote.submit.mockRejectedValue(new Error("network unavailable"));
    const { form, input } = await renderWaitlist();

    await submitEmail(form, input, "retry@example.com");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "That didn’t go through. Try again.",
    );
    expect(input.value).toBe("retry@example.com");
    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it("shows the 509 placeholder while the count is missing or the query errors", async () => {
    waitlistCount.current = undefined;
    waitlistCount.error = new Error("down");

    const { input } = await renderWaitlist();

    expect(input.value).toBe("");
    expect(within(helperLine()).getByText("509")).toBeTruthy();
    expect(helperLine().textContent).toContain(
      "people on the waitlist. We’re inviting teams gradually.",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps a confirmed signup successful when analytics throws", async () => {
    analytics.capture.mockImplementation(() => {
      throw new Error("analytics unavailable");
    });
    const { form, input } = await renderWaitlist();

    await submitEmail(form, input, "analytics@example.com");

    expect(await screen.findByText("You’re on the list.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
