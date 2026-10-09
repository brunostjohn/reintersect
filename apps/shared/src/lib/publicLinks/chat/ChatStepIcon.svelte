<script lang="ts">
  import type { PublicChatStepIcon } from "@reintersect/effect/types/publicLink";
  import BanIcon from "@lucide/svelte/icons/ban";
  import BookMarkedIcon from "@lucide/svelte/icons/book-marked";
  import BookOpenIcon from "@lucide/svelte/icons/book-open";
  import BotIcon from "@lucide/svelte/icons/bot";
  import BrainIcon from "@lucide/svelte/icons/brain";
  import CameraIcon from "@lucide/svelte/icons/camera";
  import CircleIcon from "@lucide/svelte/icons/circle";
  import CheckCircleIcon from "@lucide/svelte/icons/circle-check";
  import CircleHelpIcon from "@lucide/svelte/icons/circle-help";
  import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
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
  import SmileIcon from "@lucide/svelte/icons/smile";
  import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import UploadIcon from "@lucide/svelte/icons/upload";

  const PART_ACTIVITY_ICONS = {
    alert: TriangleAlertIcon,
    ban: BanIcon,
    brain: BrainIcon,
    bookOpen: BookOpenIcon,
    bot: BotIcon,
    camera: CameraIcon,
    check: CheckCircleIcon,
    connection: PlugZapIcon,
    dot: CircleIcon,
    eye: EyeIcon,
    file: FileCodeIcon,
    folderOpen: FolderOpenIcon,
    folderSearch: FolderSearchIcon,
    github: GithubIcon,
    git: GitCommitIcon,
    globe: GlobeIcon,
    listTodo: ListTodoIcon,
    plan: ClipboardListIcon,
    pullRequest: GitPullRequestIcon,
    pencil: PencilIcon,
    pointer: MousePointerClickIcon,
    questions: CircleHelpIcon,
    search: SearchIcon,
    skill: BookMarkedIcon,
    smile: SmileIcon,
    terminal: SquareTerminalIcon,
    toolkit: PlugZapIcon,
    tools: PencilRulerIcon,
    upload: UploadIcon,
    workbench: HammerIcon,
  } satisfies Record<PublicChatStepIcon, typeof SearchIcon>;

  const ICON_CLASS: Partial<Record<PublicChatStepIcon, string>> = {
    alert: "size-4 text-destructive",
    dot: "size-2 fill-current",
  };

  interface Props {
    icon: PublicChatStepIcon;
  }

  const { icon }: Props = $props();

  const Icon = $derived(PART_ACTIVITY_ICONS[icon]);
</script>

<span aria-hidden="true" class="inline-flex h-5 w-4 shrink-0 items-center justify-center">
  <Icon class={ICON_CLASS[icon] ?? "size-4"} />
</span>
