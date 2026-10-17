<script lang="ts">
  import type { IntegrationManifestMessageAction } from "$lib/components/editor/adapters/integrationManifest";
  import type { IntegrationMessageActionResult } from "$lib/components/editor/adapters/integrationMessageActionContext";
  import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
  import LinkIcon from "@lucide/svelte/icons/link";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { provideIntegrationMessageActionRunner } from "$lib/components/editor/adapters/integrationMessageActionContext";
  import IntegrationMessageActionItems from "./IntegrationMessageActionItems.svelte";

  type StoryOutcome = "replied" | "rejected";

  type StoryCircle = "workspace" | "connect" | "loading";

  type StoryDevCopy = "none" | "live" | "offline";

  interface Props {
    outcome?: StoryOutcome;
    empty?: boolean;
    many?: boolean;
    circle?: StoryCircle;
    devCopy?: StoryDevCopy;
  }

  const {
    outcome = "replied",
    empty = false,
    many = false,
    circle = "workspace",
    devCopy = "none",
  }: Props = $props();

  const app = (
    overrides: Pick<InstalledIntegrationApp, "installId" | "appId" | "name" | "slug">,
    messageActions: ReadonlyArray<IntegrationManifestMessageAction>,
  ): InstalledIntegrationApp => ({
    ...overrides,
    iconAssetId: null,
    dev: false,
    versionId: `${overrides.appId}-v1`,
    manifest: Option.some({
      blocks: [],
      references: [],
      messageActions,
      commands: [],
      events: [],
    }),
  });

  const TRACKER = app(
    { installId: "install_linear", appId: "app_tracker", name: "Acme Tracker", slug: "tracker" },
    [
      { id: "file-ticket", label: "File a ticket" },
      { id: "link-ticket", label: "Link to an existing ticket", context: "thread" },
    ],
  );

  const DEPLOYS = app(
    { installId: "install_deploys", appId: "app_deploys", name: "Acme Deploys", slug: "deploys" },
    [{ id: "summarize", label: "Summarize for the release notes", context: "conversation" }],
  );

  const CRM = app({ installId: "install_crm", appId: "app_crm", name: "Acme CRM", slug: "crm" }, [
    { id: "log-note", label: "Log as a customer note" },
    { id: "open-deal", label: "Open a deal from this", context: "conversation" },
  ]);

  const RESULTS: Record<StoryOutcome, IntegrationMessageActionResult> = {
    replied: {
      invocationId: "invocation_story",
      outcome: { status: "completed", replyId: "reply_story" },
    },
    rejected: { outcome: { status: "failed", reason: "missing" } },
  };

  setIsPhoneContext();
  const circleView = untrack(() =>
    circle === "loading"
      ? { current: undefined, details: UNKNOWN }
      : { current: { id: "circle-story", external: circle === "connect" }, details: COMPLETE },
  );
  const installedApps = untrack(() => {
    if (empty) return [];

    const published = many ? [TRACKER, DEPLOYS, CRM] : [TRACKER, DEPLOYS];
    const deploysDev = {
      ...DEPLOYS,
      installId: "install_deploys_dev",
      dev: true,
      invocable: devCopy === "live",
    };

    return devCopy === "none" ? published : [deploysDev, ...published];
  });

  setStoryZero(() => circleView);
  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: installedApps, connectors: [] })),
  );
  provideIntegrationMessageActionRunner(() => Promise.resolve(RESULTS[untrack(() => outcome)]));
</script>

<main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
  <div class="mx-auto w-full max-w-[704px] rounded-lg border bg-muted/50">
    <DropdownContextMenu.Root dropdownOpen>
      <DropdownContextMenu.Area class="flex flex-col gap-2 px-3 py-4 sm:px-4">
        <div class="flex items-center gap-1.5">
          <span class="size-6 shrink-0 rounded-full bg-muted"></span>
          <p class="text-sm font-medium leading-none">Morgan Lee</p>
          <span class="ml-auto"><DropdownContextMenu.Button /></span>
        </div>
        <p class="text-base">The checkout page drops the coupon when the plan changes.</p>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content>
        <DropdownContextMenu.Item closeOnSelect onSelect={() => undefined}>
          <LinkIcon class="mr-2 size-4" />
          Copy link
        </DropdownContextMenu.Item>
        <IntegrationMessageActionItems
          messageId="reply_story"
          postId="post_story"
          teamSlug="product"
          replyParentId="reply_story"
          writable
        />
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  </div>
  <Toaster />
</main>
