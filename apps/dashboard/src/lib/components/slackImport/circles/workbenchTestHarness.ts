import type { CirclesDraft } from "./circlesDraft.svelte";
import type { CirclesDraftSource } from "./types";
import type { WorkbenchStateOptions } from "./workbenchState.svelte";
import { m } from "@reintersect/copy/messages";
import { render, screen, within } from "@testing-library/svelte";
import { afterAll, beforeAll } from "vitest";
import CirclesWorkbenchStory from "./CirclesWorkbenchStory.svelte";
import { STORY_CHANNELS, STORY_GROUPS, STORY_WINDOW_DAYS } from "./circlesStoryFixtures";

export const GENERAL = { kind: "circle", key: "cgroupgeneral000000000001" } as const;

export const ENGINEERING = { kind: "circle", key: "cgroupengineering00000001" } as const;

export const DESIGN = { kind: "circle", key: "cgroupdesign0000000000001" } as const;

export const CUSTOMERS = { kind: "circle", key: "cgroupcustomers000000001" } as const;

export interface MountOptions {
  readonly channels?: CirclesDraftSource["channels"];
  readonly groups?: CirclesDraftSource["groups"];
  readonly initial?: WorkbenchStateOptions;
  readonly editable?: boolean;
}

export const mountWorkbench = ({
  channels = STORY_CHANNELS,
  groups = STORY_GROUPS,
  initial,
  editable,
}: MountOptions = {}) => {
  const held: { draft?: CirclesDraft } = {};

  const { unmount } = render(CirclesWorkbenchStory, {
    source: { groups, channels, windowDays: STORY_WINDOW_DAYS },
    initial,
    editable,
    prepare: (draft: CirclesDraft) => {
      held.draft = draft;
    },
  });

  if (held.draft === undefined) throw new Error("the workbench draft was not created");
  return { draft: held.draft, unmount };
};

export const nav = () => screen.getByRole("listbox", { name: m.slack_import_nav_label() });

export const option = (name: RegExp) => within(nav()).getByRole("option", { name });

export const rowOf = (channel: string) => {
  const row = screen.getByText(channel, { selector: "li span" }).closest("li");

  if (row === null) throw new Error(`no row for ${channel}`);
  return within(row);
};

export const menuPicker = async (name: string) => {
  const search = await screen.findByRole("combobox", { name, hidden: true });
  const surface = search.closest<HTMLElement>('[role="menu"], [role="dialog"]');

  if (surface === null) throw new Error(`no picker surface for ${name}`);

  const picker = within(surface);

  return {
    option: (circle: RegExp) => picker.getByRole("option", { name: circle, hidden: true }),
    queryOption: (circle: RegExp) => picker.queryByRole("option", { name: circle, hidden: true }),
    headings: () =>
      Array.from(surface.querySelectorAll("[data-command-group-heading]"), (heading) =>
        heading.textContent?.trim(),
      ),
  };
};

export const toastText = () =>
  document.querySelector("[data-sonner-toast] [data-title]")?.textContent?.trim();

const VIEWPORT = { offsetHeight: 600, offsetWidth: 900 } as const;

const MEASURED = Object.keys(VIEWPORT) as ReadonlyArray<keyof typeof VIEWPORT>;

export const stubRowViewport = () => {
  beforeAll(() => {
    for (const property of MEASURED) {
      Object.defineProperty(HTMLElement.prototype, property, {
        configurable: true,
        get: () => VIEWPORT[property],
      });
    }
  });

  afterAll(() => {
    for (const property of MEASURED) Reflect.deleteProperty(HTMLElement.prototype, property);
  });
};
