<script lang="ts">
  import type { MessageDisplay, ViewerHandoff, WhyDisplay } from "$lib/components/replica/types";
  import type { PersonId, StoryMessage } from "$lib/story/types";
  import AgentChip from "$lib/components/replica/base/AgentChip.svelte";
  import AuthorAvatar from "$lib/components/replica/base/AuthorAvatar.svelte";
  import Grow from "$lib/components/replica/base/Grow.svelte";
  import { arrivalOpen, arrivalStyle } from "$lib/components/replica/base/motion";
  import FileCard from "$lib/components/replica/files/FileCard.svelte";
  import ReplyHint from "$lib/components/replica/machine/ReplyHint.svelte";
  import RunCard from "$lib/components/replica/machine/RunCard.svelte";
  import PullRequestCard from "$lib/components/replica/references/PullRequestCard.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CONVERSATIONS, HINT, PULL_REQUEST, RUN, SHEETS } from "$lib/story/fixtures";
  import ConversationTag from "./ConversationTag.svelte";
  import { authorName } from "./entries";
  import MessageBody from "./MessageBody.svelte";
  import Reactions from "./Reactions.svelte";
  import ReplyLine from "./ReplyLine.svelte";

  interface Props {
    message: StoryMessage;
    display: MessageDisplay;
    compact: boolean;
    elapsedMs: number;
    viewer: PersonId;
    handoff?: ViewerHandoff | null;
    showTag?: boolean;
    why?: WhyDisplay | null;
    dimStyle?: string;
  }

  const {
    message,
    display,
    compact,
    elapsedMs,
    viewer,
    handoff = null,
    showTag = true,
    why = null,
    dimStyle,
  }: Props = $props();

  const grouped = $derived(display.grouped);
  const conversation = $derived(
    message.conversation === null ? null : CONVERSATIONS[message.conversation],
  );
  const tag = $derived(
    conversation && display.tag && showTag ? { conversation, ...display.tag } : null,
  );
  const hint = $derived(display.hint && HINT.messageId === message.id ? display.hint : null);
  const sheet = $derived(message.attachment ? SHEETS[message.attachment] : null);
  const attachment = $derived(
    sheet && display.attachment ? { sheet, ...display.attachment } : null,
  );
  const tagWhy = $derived(compact ? null : why);
  const reactionProgress = $derived(
    Math.max(0, ...display.reactions.map(({ progress }) => progress)),
  );
</script>

<Grow progress={arrivalOpen(display.progress)} class={tagWhy ? "relative z-30" : "relative"}>
  <div class="relative" style={arrivalStyle(display.progress)}>
    <div class="relative" style={dimStyle}>
      <div
        class="relative isolate"
        data-chat-message={message.id}
        data-demo={TARGETS.message(message.id)}
      >
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 -z-10 bg-[#773aed]/[0.09] dark:bg-[#a48bfa]/[0.12]"
          style:opacity={display.flash}
          data-chat-row-flash=""
        ></span>

        {#if tag?.hover}
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 -z-10 bg-muted/30"
            style:opacity={tag.hover}
            data-chat-row-hover=""
          ></span>
        {/if}

        <div class={["block px-4 pb-0.5", grouped ? "pt-0.5" : "pt-2"]}>
          {#if message.replyTo}
            <ReplyLine replyTo={message.replyTo} {compact} />
          {/if}

          <div class="flex gap-3">
            <div class="relative w-8 shrink-0">
              {#if !grouped}
                <AuthorAvatar author={message.author} size={32} />
              {/if}
            </div>

            <div class="min-w-0 flex-1">
              {#if !grouped}
                <div class={["flex min-w-0 items-center gap-2", !compact && "pr-48"]}>
                  <p class="truncate text-sm font-semibold leading-5">
                    {authorName(message.author)}
                  </p>
                  <span class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
                    {#if message.author.kind === "reintersect"}
                      <AgentChip />
                    {/if}
                    <p
                      class={[
                        "shrink-0 leading-none text-muted-foreground",
                        compact ? "text-[0.65rem]" : "text-xs",
                      ]}
                      data-chat-timestamp=""
                    >
                      <time>{message.time}</time>
                    </p>
                  </span>
                  {#if tag}
                    <ConversationTag
                      messageId={message.id}
                      title={tag.conversation.title}
                      phase={tag.phase}
                      from={tag.from}
                      phaseProgress={tag.phaseProgress}
                      placement="header"
                      progress={tag.progress}
                      hover={tag.hover}
                      why={tagWhy}
                    />
                  {/if}
                </div>
              {/if}

              <div class="flex min-w-0 items-start gap-2">
                <div class="min-w-0 flex-1 break-words">
                  <MessageBody
                    {message}
                    {viewer}
                    {handoff}
                    referenceHover={display.referenceHover}
                  />
                </div>

                {#if grouped && tag}
                  <ConversationTag
                    messageId={message.id}
                    title={tag.conversation.title}
                    phase={tag.phase}
                    from={tag.from}
                    phaseProgress={tag.phaseProgress}
                    placement="line"
                    progress={tag.progress}
                    hover={tag.hover}
                    why={tagWhy}
                  />
                {/if}
              </div>

              {#if display.pullRequest}
                <PullRequestCard
                  pullRequest={PULL_REQUEST}
                  progress={display.pullRequest.progress}
                />
              {/if}

              {#if display.run}
                <div class="mt-3">
                  <RunCard run={RUN} display={display.run} {elapsedMs} />
                </div>
              {/if}

              {#if attachment}
                <div
                  class="@container/tray mt-1.5 flex w-full max-w-md flex-col items-start gap-1.5"
                  data-chat-tray=""
                >
                  <ul class="grid w-full grid-cols-2 gap-1.5 @[26rem]/tray:grid-cols-3">
                    <li class="min-w-0 [&>*]:w-full">
                      <FileCard sheet={attachment.sheet} ready={attachment.ready} />
                    </li>
                  </ul>
                </div>
              {/if}

              {#if hint}
                <ReplyHint
                  hint={HINT}
                  progress={hint.progress}
                  highlight={hint.highlight}
                  class="mt-1"
                />
              {/if}

              {#if reactionProgress > 0}
                <Grow progress={arrivalOpen(reactionProgress)}>
                  <div style={arrivalStyle(reactionProgress)}>
                    <Reactions reactions={display.reactions} />
                  </div>
                </Grow>
              {/if}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</Grow>
