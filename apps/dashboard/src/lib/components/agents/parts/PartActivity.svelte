<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PartActivity } from "$lib/components/agents/parts/activity";
  import BanIcon from "@lucide/svelte/icons/ban";
  import BookDashedIcon from "@lucide/svelte/icons/book-dashed";
  import BookMarkedIcon from "@lucide/svelte/icons/book-marked";
  import BookOpenIcon from "@lucide/svelte/icons/book-open";
  import BotIcon from "@lucide/svelte/icons/bot";
  import BrainIcon from "@lucide/svelte/icons/brain";
  import CameraIcon from "@lucide/svelte/icons/camera";
  import CircleIcon from "@lucide/svelte/icons/circle";
  import CheckCircleIcon from "@lucide/svelte/icons/circle-check";
  import CircleHelpIcon from "@lucide/svelte/icons/circle-help";
  import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
  import Clock3Icon from "@lucide/svelte/icons/clock-3";
  import EyeIcon from "@lucide/svelte/icons/eye";
  import FileCodeIcon from "@lucide/svelte/icons/file-code";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import FolderSearchIcon from "@lucide/svelte/icons/folder-search";
  import GitCommitIcon from "@lucide/svelte/icons/git-commit-horizontal";
  import GitPullRequestIcon from "@lucide/svelte/icons/git-pull-request";
  import GithubIcon from "@lucide/svelte/icons/github";
  import GlobeIcon from "@lucide/svelte/icons/globe";
  import HammerIcon from "@lucide/svelte/icons/hammer";
  import ListTodoIcon from "@lucide/svelte/icons/list-todo";
  import MousePointerClickIcon from "@lucide/svelte/icons/mouse-pointer-click";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import PencilRulerIcon from "@lucide/svelte/icons/pencil-ruler";
  import PlugZapIcon from "@lucide/svelte/icons/plug-zap";
  import SearchIcon from "@lucide/svelte/icons/search";
  import ServerIcon from "@lucide/svelte/icons/server";
  import ShieldQuestionIcon from "@lucide/svelte/icons/shield-question";
  import SmileIcon from "@lucide/svelte/icons/smile";
  import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import UploadIcon from "@lucide/svelte/icons/upload";
  import { Shimmer } from "@reintersect/ui";
  import { AppLogo } from "$lib/components/apps";
  import { ToolkitLogo } from "$lib/components/connections";
  import ShortcodeText from "$lib/components/ui/ShortcodeText.svelte";

  interface Props {
    activity: PartActivity;
    shimmer: boolean;
    suffix?: Snippet;
  }

  const { activity, shimmer, suffix }: Props = $props();
</script>

<span
  data-activity-icon
  class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
>
  {#if activity.icon.type === "alert"}
    <TriangleAlertIcon class="text-destructive size-4 shrink-0" />
  {:else if activity.icon.type === "approval"}
    <ShieldQuestionIcon class="text-foreground size-4 shrink-0" />
  {:else if activity.icon.type === "ban"}
    <BanIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "brain"}
    <BrainIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "bookOpen"}
    <BookOpenIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "bot"}
    <BotIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "camera"}
    <CameraIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "check"}
    <CheckCircleIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "clock"}
    <Clock3Icon class="size-4 shrink-0" />
  {:else if activity.icon.type === "connection"}
    <PlugZapIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "connector"}
    {#if activity.icon.appId && activity.icon.iconAssetId}
      <AppLogo
        appId={activity.icon.appId}
        name={activity.icon.name}
        iconAssetId={activity.icon.iconAssetId}
        class="size-4"
      />
    {:else}
      <ServerIcon class="size-4 shrink-0" />
    {/if}
  {:else if activity.icon.type === "dot"}
    <CircleIcon class="size-2 shrink-0 fill-current" />
  {:else if activity.icon.type === "eye"}
    <EyeIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "file"}
    <FileCodeIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "folderOpen"}
    <FolderOpenIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "folderSearch"}
    <FolderSearchIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "github"}
    <GithubIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "git"}
    <GitCommitIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "globe"}
    <GlobeIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "listTodo"}
    <ListTodoIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "plan"}
    <ClipboardListIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "pullRequest"}
    <GitPullRequestIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "pencil"}
    <PencilIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "pointer"}
    <MousePointerClickIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "questions"}
    <CircleHelpIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "search"}
    <SearchIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "skill"}
    <BookMarkedIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "smile"}
    <SmileIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "terminal"}
    <SquareTerminalIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "toolkit"}
    <ToolkitLogo slug={activity.icon.toolkitSlug} size="sm" />
  {:else if activity.icon.type === "tools"}
    <PencilRulerIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "upload"}
    <UploadIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "workbench"}
    <HammerIcon class="size-4 shrink-0" />
  {:else}
    <BookDashedIcon class="size-4 shrink-0" />
  {/if}
</span>
<span class="flex min-w-0 items-baseline gap-1.5 leading-5">
  <Shimmer
    as="span"
    active={shimmer}
    class="line-clamp-2 min-w-0 text-sm leading-5 break-words tabular-nums"
    title={activity.title}
  >
    {#if activity.labelParts}
      {#each activity.labelParts as segment, index (index)}
        {#if segment.kind === "subject"}
          <span
            data-label-subject
            class="text-foreground/90 font-mono text-[13px] underline decoration-transparent underline-offset-2 transition-colors group-hover/trigger:decoration-primary"
            >{segment.text}</span
          >
        {:else if segment.kind === "phrase"}
          <span data-label-phrase class="text-foreground/90 underline-offset-2"
            >{segment.text}</span
          >
        {:else}
          {segment.text}
        {/if}
      {/each}
    {:else if activity.labelShortcodes}
      <ShortcodeText text={activity.label} />
    {:else}
      {activity.label}
    {/if}
  </Shimmer>
  {@render suffix?.()}
</span>
