import type { ComponentProps } from "svelte";
import type TeamsForm from "./TeamsForm.svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import TeamsFormHarness from "./TeamsFormHarness.test.svelte";

type FormProps = ComponentProps<typeof TeamsForm>;

interface MutationRequest {
  readonly mutator: { readonly mutatorName: string };
  readonly args: Record<string, unknown>;
}

vi.mock("$app/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$app/navigation")>()),
  goto: vi.fn(),
}));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/forms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$app/forms")>()),
  applyAction: vi.fn(async () => undefined),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const SESSION = { memberId: "member-me", orgId: "org-1", userId: "user-me" };
const SUCCESS = { type: "success" as const };

afterEach(() => {
  cleanup();
});

const setup = (formProps: FormProps = {}) => {
  const mutateRaw = vi.fn((_request: MutationRequest) => ({
    client: Promise.resolve(SUCCESS),
    server: Promise.resolve(SUCCESS),
  }));
  const context = new Map<unknown, unknown>([
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: SESSION,
        current: { preload: vi.fn(() => ({ cleanup: vi.fn(), complete: Promise.resolve() })) },
        destroyView: vi.fn(),
        materialize: () => ({
          current: undefined,
          details: { type: "complete" },
          destroy: vi.fn(),
          updateTTL: vi.fn(),
        }),
        mutateRaw,
      },
    ],
    [Symbol.for("zero-mutation-reporter"), () => undefined],
  ]);

  render(TeamsFormHarness, { props: { formProps }, context });

  return mutateRaw;
};

const kindRadios = () =>
  within(
    screen.getByRole("radiogroup", { name: m.sidebar_circles_form_kind_label() }),
  ).getAllByRole("radio");

const createCircleNamed = async (name: string) => {
  const create = screen.getByRole("button", { name: m.sidebar_circles_form_create() });

  await fireEvent.input(screen.getByLabelText(m.common_forms_name()), {
    target: { value: name },
  });
  await vi.waitFor(() => expect(create.hasAttribute("disabled")).toBe(false));
  await fireEvent.click(create);
};

const sentArgs = async (mutateRaw: ReturnType<typeof setup>) => {
  await vi.waitFor(() => expect(mutateRaw).toHaveBeenCalledOnce());

  return mutateRaw.mock.lastCall?.[0].args;
};

describe("TeamsForm type choice", () => {
  it("offers Chat and Conversations only above Visibility, with Chat chosen", () => {
    setup({ kindChoice: true });

    const groups = screen.getAllByRole("radiogroup");
    const [chat, conversationsOnly] = kindRadios();

    expect(groups).toHaveLength(2);
    expect(groups[0]).toBe(
      screen.getByRole("radiogroup", { name: m.sidebar_circles_form_kind_label() }),
    );
    expect(groups[1]).toBe(
      screen.getByRole("radiogroup", { name: m.sidebar_circles_form_visibility_label() }),
    );
    expect(kindRadios().map((radio) => radio.dataset.value)).toStrictEqual(["chat", "posts"]);
    expect(chat?.textContent).toContain(m.circle_chat_settings_kind_title({ kind: "chat" }));
    expect(chat?.textContent).toContain(m.sidebar_circles_form_kind_description({ kind: "chat" }));
    expect(conversationsOnly?.textContent).toContain(
      m.circle_chat_settings_kind_title({ kind: "posts" }),
    );
    expect(conversationsOnly?.textContent).toContain(
      m.sidebar_circles_form_kind_description({ kind: "posts" }),
    );
    expect(chat?.getAttribute("aria-checked")).toBe("true");
    expect(conversationsOnly?.getAttribute("aria-checked")).toBe("false");
  });

  it("creates a chat circle when the choice is left alone", async () => {
    const mutateRaw = setup({ kindChoice: true });

    await createCircleNamed("Research");

    expect(await sentArgs(mutateRaw)).toMatchObject({
      name: "Research",
      slug: "research",
      visibility: "public",
      external: false,
      kind: "chat",
    });
  });

  it("creates the kind the person picked", async () => {
    const mutateRaw = setup({ kindChoice: true });

    const conversationsOnly = screen.getByRole("radio", {
      name: new RegExp(`^${m.circle_chat_settings_kind_title({ kind: "posts" })}`),
    });

    await fireEvent.click(conversationsOnly);
    expect(conversationsOnly.getAttribute("aria-checked")).toBe("true");
    await createCircleNamed("Research");

    expect(await sentArgs(mutateRaw)).toMatchObject({ slug: "research", kind: "posts" });
  });

  it.each([
    { name: "a circle", formProps: {}, external: false },
    { name: "an external circle", formProps: { external: true }, external: true },
  ])(
    "shows no type and sends no kind for $name without the choice",
    async ({ formProps, external }) => {
      const mutateRaw = setup(formProps);

      expect(
        screen.queryByRole("radiogroup", { name: m.sidebar_circles_form_kind_label() }),
      ).toBeNull();
      expect(
        screen.getByRole("radiogroup", { name: m.sidebar_circles_form_visibility_label() }),
      ).toBeTruthy();
      await createCircleNamed("Research");

      const args = await sentArgs(mutateRaw);

      expect(args).toMatchObject({ slug: "research", visibility: "public", external });
      expect(args).not.toHaveProperty("kind");
    },
  );
});
