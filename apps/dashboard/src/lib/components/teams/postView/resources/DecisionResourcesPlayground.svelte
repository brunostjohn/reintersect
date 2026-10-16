<script lang="ts">
  import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
  import type { DecisionResource } from "./types";
  import { provenanceMark } from "@reintersect/tiptap/isomorphic";
  import {
    MaybeStaticContent,
    READ_ONLY_RICH_TEXT_CONFIG,
    setRichContentInteractive,
  } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import DecisionResources from "./DecisionResources.svelte";

  interface StoryResource {
    readonly provider: Exclude<ConnectorResourceProviderValue, "Reintersect" | "Integration">;
    readonly externalRef: string;
    readonly url: string;
    readonly title: string;
    readonly citationCount?: number;
    readonly coverage?: "complete" | "partial" | null;
    readonly unavailableReason?: string | null;
    readonly statements?: readonly { text: string; quote: string }[];
    readonly state?: string;
    readonly stateType?: string;
    readonly stateColor?: string;
    readonly synced?: boolean;
  }

  interface Props {
    resources?: readonly StoryResource[];
    open?: boolean;
    interactive?: boolean;
  }

  const DECISION_ID = "decision-resources-story";
  const POST_ID = "post-resources-story";
  const SYNCED_AT = Date.UTC(2026, 8, 17, 9);
  const DETAIL_TAGS = {
    Github: "github",
    Granola: "granola",
    Linear: "linear",
    Web: "web",
  } as const;

  let { resources = [], open = $bindable(), interactive = false }: Props = $props();

  setIsPhoneContext();
  setRichContentInteractive(() => interactive);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "decision-resources-story",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    destroyView: () => undefined,
    materialize: () => ({
      current: undefined,
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });

  let contentElement = $state<HTMLDivElement>();

  const storyRow = (resource: StoryResource, index: number): DecisionResource => ({
    id: `decision-resource-story-${index}`,
    decisionId: DECISION_ID,
    connectorResourceId: resource.synced === false ? null : `connector-resource-story-${index}`,
    label: resource.title,
    url: resource.url,
    organizationId: "organization-story",
    provider: resource.provider,
    externalRef: resource.externalRef,
    citationCount:
      resource.citationCount ?? new Set(resource.statements?.map(({ quote }) => quote)).size,
    coverage: resource.coverage === undefined ? "complete" : resource.coverage,
    unavailableReason: resource.unavailableReason ?? null,
    rank: index + 1,
    resource:
      resource.synced === false
        ? undefined
        : {
            id: `connector-resource-story-${index}`,
            organizationId: "organization-story",
            provider: resource.provider,
            externalRef: resource.externalRef,
            url: resource.url,
            title: resource.title,
            description: "",
            state: resource.state ?? null,
            authorLogin: null,
            authorName: null,
            authorAvatarUrl: null,
            externalCreatedAt: null,
            externalUpdatedAt: null,
            details: {
              _tag: DETAIL_TAGS[resource.provider],
              folderIds: [],
              stateType: resource.stateType,
              stateColor: resource.stateColor,
            },
            syncedAt: SYNCED_AT + index,
            resolveAttemptedAt: null,
            resolveAttempts: 0,
            goneAt: null,
            restricted: false,
            webPageId: null,
            createdAt: SYNCED_AT + index,
            updatedAt: SYNCED_AT + index,
          },
  });

  const rows = $derived(resources.map(storyRow));
  const document = $derived({
    type: "doc",
    content: resources.flatMap((resource) =>
      (resource.statements ?? []).map(({ text, quote }) => ({
        type: "paragraph",
        content: [
          {
            type: "text",
            text,
            marks: provenanceMark([
              {
                kind: "resource",
                provider: DETAIL_TAGS[resource.provider],
                ref: resource.externalRef,
                label: resource.title,
                url: resource.url,
                part: { partId: "body", kind: "body", url: null, author: null, bot: false },
                quote,
                via: null,
              },
            ]),
          },
        ],
      })),
    ),
  });
</script>

<Tooltip.Provider>
  <main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
    <div class="mx-auto max-w-2xl rounded-xl border bg-card px-4 py-3 [container-type:inline-size]">
      <div bind:this={contentElement}>
        <MaybeStaticContent
          content={document}
          memoKey={JSON.stringify(document)}
          type="decisions"
          config={READ_ONLY_RICH_TEXT_CONFIG}
        />
      </div>
      <DecisionResources
        decisionId={DECISION_ID}
        postId={POST_ID}
        resources={rows}
        {document}
        {contentElement}
        bind:open
      />
    </div>
  </main>
</Tooltip.Provider>
