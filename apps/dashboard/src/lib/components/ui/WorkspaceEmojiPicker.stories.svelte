<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import WorkspaceEmojiPicker from "./WorkspaceEmojiPicker.svelte";
  import WorkspaceEmojiPickerPlayground from "./WorkspaceEmojiPickerPlayground.svelte";

  const STORY_WORKSPACE_LOGO = `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#18181b"/><circle cx="16" cy="16" r="7" fill="#773aed"/></svg>',
  )}`;

  const { Story } = defineMeta({
    title: "Dashboard/Emoji/Workspace emoji picker",
    component: WorkspaceEmojiPicker,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Populated">
  <WorkspaceEmojiPickerPlayground state="populated">
    <WorkspaceEmojiPicker surface="reaction" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story asChild name="Populated in a circle">
  <WorkspaceEmojiPickerPlayground state="populated">
    <WorkspaceEmojiPicker surface="composer" teamId="team-story-design" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story asChild name="Current circle without emoji hides its section">
  <WorkspaceEmojiPickerPlayground state="populated">
    <WorkspaceEmojiPicker surface="composer" teamId="team-story-launch" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story asChild name="Workspace logo">
  <WorkspaceEmojiPickerPlayground state="populated" logo={STORY_WORKSPACE_LOGO}>
    <WorkspaceEmojiPicker surface="reaction" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story asChild name="Empty">
  <WorkspaceEmojiPickerPlayground state="empty">
    <WorkspaceEmojiPicker surface="reaction" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story asChild name="Loading">
  <WorkspaceEmojiPickerPlayground state="loading">
    <WorkspaceEmojiPicker surface="reaction" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story asChild name="Error">
  <WorkspaceEmojiPickerPlayground state="error">
    <WorkspaceEmojiPicker surface="reaction" onPick={() => undefined} />
  </WorkspaceEmojiPickerPlayground>
</Story>
