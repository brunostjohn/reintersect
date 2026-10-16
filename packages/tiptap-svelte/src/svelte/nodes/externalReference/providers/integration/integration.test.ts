// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { Component } from "svelte";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { referenceDetailsOfRecord } from "@reintersect/effect/schema";
import { Option } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectorRecordOfRow } from "#svelte/nodes/externalReference/connectorRow.ts";
import IntegrationBlockBody from "./IntegrationBlockBody.svelte";
import IntegrationBlockTitle from "./IntegrationBlockTitle.svelte";
import IntegrationCard from "./IntegrationCard.svelte";
import IntegrationChipIcon from "./IntegrationChipIcon.svelte";
import { integrationReferenceProvider } from "./index";
import {
  INTEGRATION_STORY_APP,
  INTEGRATION_STORY_DEPLOYMENT,
  INTEGRATION_STORY_LONG,
  INTEGRATION_STORY_RUNBOOK,
  integrationAttrsOf,
  integrationRecordOf,
  integrationStoryApps,
  integrationStoryFailed,
  integrationStoryRunning,
  integrationStoryWithheld,
} from "./integrationStoryFixtures";

vi.mock("@reintersect/ui/isMobile", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsPhone: () => ({ current: false }),
}));
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTimestamp: () => ({ time: "2h ago" }),
}));

const APP_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/integration-app-adapter");

const EXTERNAL_REFERENCE_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/external-reference-adapter");

const DISPLAY_URL = "deploys.example.com/acme/web/dpl_notFound";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

interface RenderOptions {
  readonly app?: boolean;
  readonly settingsHref?: string;
}

const contextOf = ({ app = true, settingsHref }: RenderOptions) => {
  const context = new Map<unknown, unknown>();
  const adapter: Partial<ExternalReferenceAdapter> = { settingsHref: () => settingsHref };

  if (app) context.set(APP_CONTEXT_KEY, integrationStoryApps(INTEGRATION_STORY_APP));
  context.set(EXTERNAL_REFERENCE_CONTEXT_KEY, adapter);

  return context;
};

const render = <Props extends Record<string, unknown>>(
  Target: Component<Props>,
  props: Props,
  options: RenderOptions = {},
) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(Target, { target, props, context: contextOf(options) }));
  flushSync();

  return target;
};

const textOf = (target: HTMLElement) => target.textContent?.replace(/\s+/gu, " ").trim() ?? "";

const NOT_FOUND = integrationStoryWithheld("notFound");

const FORBIDDEN = integrationStoryWithheld("forbidden");

const UNAUTHORIZED = integrationStoryWithheld("unauthorized");

describe("integration reference provider", () => {
  it("types a reference by its kind and falls back to a generic noun", () => {
    expect(integrationReferenceProvider.typeLabel(integrationAttrsOf(INTEGRATION_STORY_LONG))).toBe(
      "support ticket",
    );
    expect(
      integrationReferenceProvider.typeLabel({
        provider: "integration",
        identifier: "not-an-identifier",
        url: "https://deploys.example.com/",
        title: null,
      }),
    ).toBe("item");
  });

  it("labels granted details by title and keeps withheld details untitled", () => {
    expect(integrationReferenceProvider.detailLabel(INTEGRATION_STORY_DEPLOYMENT)).toBe(
      "web v2.4.0 to production",
    );
    expect(
      integrationReferenceProvider.detailLabel({ ...INTEGRATION_STORY_DEPLOYMENT, title: " " }),
    ).toBe("deploys.example.com/acme/web/dpl_9xk2");
    expect(integrationReferenceProvider.detailLabel(NOT_FOUND)).toBe("");
  });

  it("identifies a pasted reference by its address and never by the app's title", () => {
    expect(integrationReferenceProvider.detailIdentity(INTEGRATION_STORY_DEPLOYMENT)).toEqual({
      identifier: INTEGRATION_STORY_DEPLOYMENT.identifier,
      url: INTEGRATION_STORY_DEPLOYMENT.url,
      title: "deploys.example.com/acme/web/dpl_9xk2",
    });
    expect(integrationReferenceProvider.detailIdentity(NOT_FOUND)).toEqual({
      identifier: NOT_FOUND.identifier,
      url: NOT_FOUND.url,
      title: DISPLAY_URL,
    });
  });

  it("titles a chip from the node, then the address, and marks withheld references", () => {
    const chip = (details: IntegrationReferenceDetails | undefined, title: string | null) =>
      integrationReferenceProvider.chip({
        attrs: integrationAttrsOf(details ?? NOT_FOUND, title),
        details,
        state: undefined,
      });

    expect(chip(INTEGRATION_STORY_DEPLOYMENT, "Deploy")).toEqual({
      text: "Deploy",
      pill: undefined,
    });
    expect(chip(undefined, null)).toEqual({ text: DISPLAY_URL, pill: undefined });
    expect(chip(NOT_FOUND, null)).toEqual({ text: DISPLAY_URL, pill: "Not found" });
    expect(chip(FORBIDDEN, "Q3 access review")).toEqual({
      text: "Q3 access review",
      pill: "Restricted",
    });
    expect(chip(UNAUTHORIZED, null).pill).toBe("Not connected");
  });

  it.each([
    INTEGRATION_STORY_DEPLOYMENT,
    INTEGRATION_STORY_RUNBOOK,
    INTEGRATION_STORY_LONG,
    integrationStoryRunning("dpl_building"),
    integrationStoryFailed("dpl_failed"),
    NOT_FOUND,
  ])("reads story fixture %# back from its stored row", (details) => {
    const record = connectorRecordOfRow(integrationRecordOf(details));

    expect(Option.getOrUndefined(referenceDetailsOfRecord(record))).toEqual(details);
  });

  it("words card copy with the reference kind", () => {
    expect(
      integrationReferenceProvider.cardCopy(integrationAttrsOf(INTEGRATION_STORY_DEPLOYMENT)),
    ).toEqual({
      objectName: "Deployment",
      inaccessible: "This deployment isn’t available to this workspace.",
      removed: "This deployment is no longer available.",
      removedSettings: false,
    });
  });
});

describe("IntegrationCard", () => {
  it("shows the app, subtitle, title, summary, status and freshness", () => {
    const target = render(IntegrationCard, { details: INTEGRATION_STORY_DEPLOYMENT });
    const text = textOf(target);

    expect(text).toContain("Acme Deploys");
    expect(text).toContain("acme/web on main, by Ada Lovelace");
    expect(text).toContain("web v2.4.0 to production");
    expect(text).toContain("Promoted after a clean canary");
    expect(text).toContain("Ready");
    expect(text).toContain("Updated 2h ago");
    expect(target.querySelector("[data-app-mark='icon']")).not.toBeNull();
    expect(
      [...target.querySelectorAll("a")]
        .find((link) => link.textContent?.includes("Open in"))
        ?.getAttribute("href"),
    ).toBe(INTEGRATION_STORY_DEPLOYMENT.url);
  });

  it("names the kind and a plain open link when the app is unknown", () => {
    const target = render(IntegrationCard, { details: INTEGRATION_STORY_RUNBOOK }, { app: false });
    const text = textOf(target);

    expect(text).toContain("Runbook");
    expect(text).not.toContain("Acme Deploys");
    expect(text).toContain("Open");
    expect(target.querySelector("[data-app-mark='fallback']")).not.toBeNull();
  });

  it.each([
    [NOT_FOUND, "This deployment wasn’t found. It may have been moved or deleted."],
    [FORBIDDEN, "This deployment is restricted, so its details aren’t shared with this workspace."],
    [UNAUTHORIZED, "Reintersect isn’t connected to Acme Deploys right now."],
  ])("shows a calm notice and the address for %#", (details, notice) => {
    const target = render(IntegrationCard, { details });
    const text = textOf(target);

    expect(text).toContain(notice);
    expect(target.querySelector("[data-integration-card-title]")?.textContent?.trim()).toBe(
      `deploys.example.com/acme/web/dpl_${details.access}`,
    );
    expect(target.querySelector("[role='alert']")).toBeNull();
  });

  it("links an admin to settings and asks a member to find an admin", () => {
    const admin = render(
      IntegrationCard,
      { details: UNAUTHORIZED },
      { settingsHref: "/settings/workspace/integrations" },
    );
    const member = render(IntegrationCard, { details: UNAUTHORIZED });

    expect(
      [...admin.querySelectorAll("a")]
        .find((link) => link.textContent?.includes("Check the connection"))
        ?.getAttribute("href"),
    ).toBe("/settings/workspace/integrations");
    expect(textOf(member)).toContain("Ask a workspace admin to check the connection.");
  });
});

describe("IntegrationBlockBody", () => {
  it("renders the default card with the app attribution", () => {
    const target = render(IntegrationBlockBody, {
      details: INTEGRATION_STORY_DEPLOYMENT,
      excerpt: undefined,
      now: Date.now(),
    });
    const text = textOf(target);

    expect(target.querySelector("[data-integration-body='card']")).not.toBeNull();
    expect(text).toContain("acme/web on main, by Ada Lovelace");
    expect(text).toContain("Promoted after a clean canary");
    expect(text).toContain("via Acme Deploys");
    expect(text).toContain("Updated 2h ago");
    expect(text).not.toContain("web v2.4.0 to production");
  });

  it("keeps the default card in the custom tree seam until block UI renders it", () => {
    const target = render(IntegrationBlockBody, {
      details: {
        ...INTEGRATION_STORY_DEPLOYMENT,
        block: { type: "uiBlock", attrs: { catalog: 1, summary: "Deployed" }, content: [] },
      } satisfies IntegrationReferenceDetails,
      excerpt: undefined,
      now: Date.now(),
    });

    expect(
      target.querySelector("[data-integration-body='tree'] [data-integration-body='card']"),
    ).not.toBeNull();
  });

  it("shows a withheld notice without stale fields", () => {
    const target = render(
      IntegrationBlockBody,
      { details: FORBIDDEN, excerpt: undefined, now: Date.now() },
      { app: false },
    );
    const text = textOf(target);

    expect(target.querySelector("[data-integration-withheld='forbidden']")).not.toBeNull();
    expect(text).toContain("via an app");
    expect(text).not.toContain("Updated");
  });
});

describe("IntegrationChipIcon", () => {
  it("shows the status, then the object icon, then the app icon", () => {
    const status = render(IntegrationChipIcon, {
      attrs: integrationAttrsOf(INTEGRATION_STORY_DEPLOYMENT),
      details: INTEGRATION_STORY_DEPLOYMENT,
    });
    const icon = render(IntegrationChipIcon, {
      attrs: integrationAttrsOf(INTEGRATION_STORY_DEPLOYMENT),
      details: { ...INTEGRATION_STORY_DEPLOYMENT, status: undefined },
    });
    const app = render(IntegrationChipIcon, {
      attrs: integrationAttrsOf(INTEGRATION_STORY_RUNBOOK),
      details: INTEGRATION_STORY_RUNBOOK,
    });
    const unknown = render(
      IntegrationChipIcon,
      { attrs: integrationAttrsOf(NOT_FOUND), details: NOT_FOUND },
      { app: false },
    );

    expect(status.querySelector("svg")?.getAttribute("class")).toContain("text-tone-success");
    expect(icon.querySelector("[data-integration-icon='rocket']")).not.toBeNull();
    expect(app.querySelector("img")?.getAttribute("src")).toBe(INTEGRATION_STORY_APP.iconUrl);
    expect(unknown.querySelector("[data-app-mark='fallback']")).not.toBeNull();
  });
});

describe("IntegrationBlockTitle", () => {
  const titleOf = (details: ExternalReferenceDetails, fallback: string) =>
    render(IntegrationBlockTitle, {
      details,
      href: details.url ?? "",
      fallback,
    }).textContent?.trim();

  it("prefers the node title over the raw identifier for withheld references", () => {
    expect(titleOf(FORBIDDEN, "Q3 access review")).toBe("Q3 access review");
    expect(titleOf(NOT_FOUND, NOT_FOUND.identifier)).toBe(DISPLAY_URL);
    expect(titleOf(INTEGRATION_STORY_DEPLOYMENT, "ignored")).toBe("web v2.4.0 to production");
  });
});
