<script module lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { postCountsFixture } from "$lib/story/turnStateFixtures";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";
  import ContextQuoteCardPlayground from "./ContextQuoteCardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context quote card",
    component: ContextQuoteCard,
  });

  const APP = "https://app.reintersect.com";
  const RECAP = `${APP}/circles/launch/conversation/post-1/call/call-1/summary`;
  const PRIVATE_RECAP = `${APP}/circles/board/conversation/post-9/call/call-9/summary`;
  const LOADING_RECAP = `${APP}/circles/launch/conversation/post-2/call/call-2/summary`;
  const CONVERSATION = `${APP}/circles/launch/conversation/post-12`;
  const STARTED_AT = Date.parse("2026-09-24T09:00:00.000Z");
  const TEAM = { emoji: "🚀", name: "Launch", slug: "launch" };
  const SETTLED = "Ship the importer Thursday at ten percent";
  const QUOTE = "Ship it Thursday to ten percent, then watch the error rate before we widen it.";

  const titleDoc = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  const callDetails: ExternalReferenceDetails = {
    provider: "reintersect",
    kind: "call",
    access: "full",
    identifier: "call-1",
    url: RECAP,
    title: "Call",
    description: null,
    postId: "post-1",
    circleId: "circle-1",
  };

  const privateCallDetails: ExternalReferenceDetails = {
    provider: "reintersect",
    kind: "call",
    access: "restricted",
    identifier: "call-9",
    url: PRIVATE_RECAP,
    title: "Call",
    description: null,
  };

  const conversationDetails: ExternalReferenceDetails = {
    provider: "reintersect",
    kind: "post",
    access: "full",
    identifier: "post-12",
    url: CONVERSATION,
    title: "Conversation",
    description: null,
    circleId: "circle-1",
    circleName: TEAM.name,
    circleSlug: TEAM.slug,
    circleEmoji: TEAM.emoji,
    authorMemberId: "member-ada",
    authorName: "Ada Lovelace",
    replyCount: 6,
    createdAt: "2026-09-22T09:00:00.000Z",
    lastActivityAt: "2026-09-24T15:30:00.000Z",
    decision: null,
  };

  const callRow = {
    id: "call-1",
    postId: "post-1",
    status: "ended",
    title: "Importer rollout review",
    startedAt: STARTED_AT,
    scheduledFor: null,
    durationSeconds: 1860,
    summary: {
      schemaVersion: 2,
      headline: "The importer launches Thursday at ten percent",
      overview: { text: "The team settled the rollout.", cites: ["s1"] },
      purposes: ["decide"],
      counterpart: null,
      nextSteps: [],
      topics: [],
    },
    liveHeadline: null,
    post: { id: "post-1", title: titleDoc("Importer rollout") },
    team: TEAM,
  };

  const conversationRow = {
    id: "post-12",
    teamId: "circle-1",
    title: titleDoc("Importer rollout plan"),
    content: titleDoc("Where the rollout steps and the error budget live."),
    createdAt: STARTED_AT,
    ...postCountsFixture({ id: "post-12", commentCount: 6 }),
    author: {
      id: "member-ada",
      kind: "member",
      member: {
        id: "member-ada",
        userId: "user-ada",
        user: { name: "Ada Lovelace", image: null, email: "ada@reintersect.com" },
      },
    },
    team: TEAM,
  };

  const openCard = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.hover(within(canvasElement).getByRole("link", { name: SETTLED }));
    await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "What was said" },
      { timeout: 3000 },
    );
  };
</script>

<Story asChild name="Call citation" play={openCard}>
  <ContextQuoteCardPlayground
    text={SETTLED}
    quote={QUOTE}
    href={RECAP}
    details={callDetails}
    rows={{ "calls.reference": callRow }}
  />
</Story>

<Story asChild name="Call citation at one turn" play={openCard}>
  <ContextQuoteCardPlayground
    text={SETTLED}
    quote={QUOTE}
    href={`${RECAP}?source=citation&segment=14`}
  />
</Story>

<Story asChild name="Conversation citation" play={openCard}>
  <ContextQuoteCardPlayground
    text={SETTLED}
    quote={QUOTE}
    href={CONVERSATION}
    details={conversationDetails}
    rows={{ "posts.reference": conversationRow }}
  />
</Story>

<Story asChild name="Reply link" play={openCard}>
  <ContextQuoteCardPlayground text={SETTLED} quote={QUOTE} href={`${CONVERSATION}#reply-reply-3`} />
</Story>

<Story asChild name="Link the primitive cannot classify" play={openCard}>
  <ContextQuoteCardPlayground text={SETTLED} quote={QUOTE} href={`${APP}/circles/launch`} />
</Story>

<Story asChild name="Private call" play={openCard}>
  <ContextQuoteCardPlayground
    text={SETTLED}
    quote={QUOTE}
    href={PRIVATE_RECAP}
    details={privateCallDetails}
  />
</Story>

<Story asChild name="Reference still loading" play={openCard}>
  <ContextQuoteCardPlayground text={SETTLED} quote={QUOTE} href={LOADING_RECAP} />
</Story>
