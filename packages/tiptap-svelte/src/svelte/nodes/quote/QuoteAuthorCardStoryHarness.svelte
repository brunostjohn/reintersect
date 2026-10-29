<script module lang="ts">
  import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
  import type { CitationAuthorData, CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { PersonMentionData } from "#svelte/nodes/mention/types.ts";
  import { m } from "@reintersect/copy/messages";
  import { Match } from "effect";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";

  export type QuoteAuthorPersonScenario = "populated" | "loading" | "error" | "unavailable";

  export type QuoteAuthorKind = "member" | "agent";

  const QUOTED_TEXT = "Ship the reply composer on Friday";

  const ANCHOR = { exact: QUOTED_TEXT, prefix: "", suffix: " once QA", start: 0 };

  const ADA: PersonMentionData = {
    name: "Ada Lovelace",
    imageUrl: undefined,
    imageSrcset: undefined,
    href: "/people/member-ada",
    role: "Design lead",
    subtitle: null,
    timeZone: null,
  };

  const AUTHORS: Record<QuoteAuthorKind, CitationAuthorData> = {
    member: { id: "member-ada", kind: "member", name: "Ada Lovelace", imageUrl: undefined },
    agent: {
      id: "reintersect",
      kind: "agent",
      name: m.common_labels_reintersect(),
      imageUrl: undefined,
    },
  };

  const pending = (status: "loading" | "error"): ReactiveQuery<PersonMentionData> => ({
    current: undefined,
    status,
    stale: false,
    error: status === "error" ? new Error("Unavailable") : undefined,
    details: { source: "static" },
  });

  const personQueryFor = (scenario: QuoteAuthorPersonScenario) =>
    Match.value(scenario).pipe(
      Match.when("populated", () => settledQuery(ADA)),
      Match.when("loading", () => pending("loading")),
      Match.when("error", () => pending("error")),
      Match.when("unavailable", () => settledQuery<PersonMentionData>()),
      Match.exhaustive,
    );

  const citationDataFor = (author: CitationAuthorData): CitationDataAdapter => ({
    useCitationSource: () =>
      settledQuery({
        href: "/circles/design/conversation/post-1",
        message: {
          authorId: author.id,
          author,
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: `${QUOTED_TEXT} once QA` }] },
            ],
          },
          createdAt: 1_758_000_000_000,
          editedAt: null,
        },
      }),
  });
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { setMentionDataAdapter } from "#svelte/nodes/mention/dataAdapter.ts";
  import { mentionDataStub } from "#svelte/nodes/mention/mentionDataFixtures.ts";
  import QuoteInteractive from "./QuoteInteractive.svelte";

  interface Props {
    person: QuoteAuthorPersonScenario;
    author?: QuoteAuthorKind;
  }

  const { person, author = "member" }: Props = $props();

  const personQuery = personQueryFor(untrack(() => person));
  const citationData = citationDataFor(AUTHORS[untrack(() => author)]);

  setMentionDataAdapter(mentionDataStub({ usePerson: () => personQuery }));
</script>

{#snippet quotedBody()}
  <p>{QUOTED_TEXT}</p>
{/snippet}

<div class="tiptapEditor max-w-xl p-6 text-base">
  <QuoteInteractive
    data={citationData}
    source={{ kind: "reply", id: "reply-1" }}
    anchor={ANCHOR}
    children={quotedBody}
  />
</div>
