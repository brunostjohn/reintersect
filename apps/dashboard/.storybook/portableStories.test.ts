import { composeStories, type composeStory } from "@storybook/sveltekit";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as agentLabel from "$lib/components/agents/composer/AgentLabel.stories.svelte";
import * as agentMenu from "$lib/components/agents/composer/AgentMenu.stories.svelte";
import * as attachmentRail from "$lib/components/agents/composer/AttachmentRail.stories.svelte";
import * as bottomAccessories from "$lib/components/agents/composer/BottomAccessories.stories.svelte";
import * as noModelProvider from "$lib/components/agents/composer/NoModelProvider.stories.svelte";
import * as conversationMobileTopbar from "$lib/components/agents/conversation/ConversationMobileTopbar.stories.svelte";
import * as conversationTopbar from "$lib/components/agents/conversation/ConversationTopbar.stories.svelte";
import * as backgroundCommandStep from "$lib/components/agents/harness/BackgroundCommandStep.stories.svelte";
import * as harnessCoverage from "$lib/components/agents/harness/HarnessCoverage.stories.svelte";
import * as harnessDetailStep from "$lib/components/agents/harness/HarnessDetailStep.stories.svelte";
import * as harnessToolActivity from "$lib/components/agents/harness/HarnessToolActivity.stories.svelte";
import * as subagentGroupActivity from "$lib/components/agents/harness/SubagentGroupActivity.stories.svelte";
import * as subagentStep from "$lib/components/agents/harness/SubagentStep.stories.svelte";
import * as agentCallLinks from "$lib/components/agents/mdx/AgentCallLinks.stories.svelte";
import * as mdxAssetRef from "$lib/components/agents/mdx/components/MdxAssetRef.stories.svelte";
import * as mdxGallery from "$lib/components/agents/mdx/components/MdxGallery.stories.svelte";
import * as mdxImage from "$lib/components/agents/mdx/components/MdxImage.stories.svelte";
import * as mdxVideo from "$lib/components/agents/mdx/components/MdxVideo.stories.svelte";
import * as mdxVideoMoment from "$lib/components/agents/mdx/components/MdxVideoMoment.stories.svelte";
import * as messageAttachments from "$lib/components/agents/messages/MessageAttachments.stories.svelte";
import * as messageAttachmentVideo from "$lib/components/agents/messages/MessageAttachmentVideo.stories.svelte";
import * as activityTab from "$lib/components/agents/panel/activity/ActivityTab.stories.svelte";
import * as subagentTab from "$lib/components/agents/panel/activity/SubagentTab.stories.svelte";
import * as browserTab from "$lib/components/agents/panel/browser/BrowserTab.stories.svelte";
import * as conversationPanel from "$lib/components/agents/panel/ConversationPanel.stories.svelte";
import * as conversationPanelDrawer from "$lib/components/agents/panel/ConversationPanelDrawer.stories.svelte";
import * as panelTabStrip from "$lib/components/agents/panel/PanelTabStrip.stories.svelte";
import * as commandTerminalTab from "$lib/components/agents/panel/terminal/CommandTerminalTab.stories.svelte";
import * as terminalKeyBar from "$lib/components/agents/panel/terminal/TerminalKeyBar.stories.svelte";
import * as terminalTab from "$lib/components/agents/panel/terminal/TerminalTab.stories.svelte";
import * as agentErrorCard from "$lib/components/agents/parts/AgentErrorCard.stories.svelte";
import * as assetReadGroupActivity from "$lib/components/agents/parts/AssetReadGroupActivity.stories.svelte";
import * as queueRunning from "$lib/components/agents/queue/QueueRunning.stories.svelte";
import * as agentKindChip from "$lib/components/agents/rows/AgentKindChip.stories.svelte";
import * as shareConversationPopover from "$lib/components/agents/sharing/ShareConversationPopover.stories.svelte";
import * as sharedAccessDialog from "$lib/components/agents/sharing/SharedAccessDialog.stories.svelte";
import * as doItButton from "$lib/components/calls/echo/DoItButton.stories.svelte";
import * as guestEntry from "$lib/components/calls/guest/GuestEntry.stories.svelte";
import * as guestLobby from "$lib/components/calls/guest/GuestLobby.stories.svelte";
import * as callChat from "$lib/components/calls/panel/CallChat.stories.svelte";
import * as callChatMessage from "$lib/components/calls/panel/CallChatMessage.stories.svelte";
import * as callChatSystemLine from "$lib/components/calls/panel/CallChatSystemLine.stories.svelte";
import * as callEmojiPicker from "$lib/components/calls/panel/CallEmojiPicker.stories.svelte";
import * as callContextTab from "$lib/components/calls/panel/context/CallContextTab.stories.svelte";
import * as contextAgendaRow from "$lib/components/calls/panel/context/ContextAgendaRow.stories.svelte";
import * as contextBackground from "$lib/components/calls/panel/context/ContextBackground.stories.svelte";
import * as contextItemRow from "$lib/components/calls/panel/context/ContextItemRow.stories.svelte";
import * as contextNow from "$lib/components/calls/panel/context/ContextNow.stories.svelte";
import * as contextQuoteCard from "$lib/components/calls/panel/context/ContextQuoteCard.stories.svelte";
import * as contextRelated from "$lib/components/calls/panel/context/ContextRelated.stories.svelte";
import * as contextRelatedRow from "$lib/components/calls/panel/context/ContextRelatedRow.stories.svelte";
import * as contextStillOpen from "$lib/components/calls/panel/context/ContextStillOpen.stories.svelte";
import * as contextThisCall from "$lib/components/calls/panel/context/ContextThisCall.stories.svelte";
import * as tickBloom from "$lib/components/calls/panel/context/TickBloom.stories.svelte";
import * as callPreview from "$lib/components/calls/preview/CallPreview.stories.svelte";
import * as doorwayCatchUp from "$lib/components/calls/preview/DoorwayCatchUp.stories.svelte";
import * as recapDebrief from "$lib/components/calls/recap/debrief/RecapDebrief.stories.svelte";
import * as recapChat from "$lib/components/calls/recap/RecapChat.stories.svelte";
import * as recapDocument from "$lib/components/calls/recap/RecapDocument.stories.svelte";
import * as recapShareDialog from "$lib/components/calls/recap/RecapShareDialog.stories.svelte";
import * as recapTranscriptQuotes from "$lib/components/calls/recap/RecapTranscriptQuotes.stories.svelte";
import * as callStage from "$lib/components/calls/stage/CallStage.stories.svelte";
import * as callControlBar from "$lib/components/calls/stage/ControlBar.stories.svelte";
import * as endCallDialog from "$lib/components/calls/stage/EndCallDialog.stories.svelte";
import * as callEchoLine from "$lib/components/calls/stage/live/CallEchoLine.stories.svelte";
import * as catchUpNotice from "$lib/components/calls/stage/live/CatchUpNotice.stories.svelte";
import * as onTheRecordCard from "$lib/components/calls/stage/live/OnTheRecordCard.stories.svelte";
import * as recordTrimHandle from "$lib/components/calls/stage/live/RecordTrimHandle.stories.svelte";
import * as rewindSheet from "$lib/components/calls/stage/live/RewindSheet.stories.svelte";
import * as participantTile from "$lib/components/calls/stage/ParticipantTile.stories.svelte";
import * as callPipView from "$lib/components/calls/stage/pip/CallPipView.stories.svelte";
import * as statusStrip from "$lib/components/calls/stage/StatusStrip.stories.svelte";
import * as stepOutPicker from "$lib/components/calls/stage/StepOutPicker.stories.svelte";
import * as identity from "$lib/components/identity/Identity.stories.svelte";
import * as notificationItem from "$lib/components/notifications/NotificationItem.stories.svelte";
import * as onboardingFlows from "$lib/components/onboarding/story/OnboardingFlow.stories.svelte";
import * as commandPalette from "$lib/components/palette/CommandPalette.stories.svelte";
import * as fileThumb from "$lib/components/palette/FileThumb.stories.svelte";
import * as paletteRow from "$lib/components/palette/PaletteRow.stories.svelte";
import * as reactionChip from "$lib/components/reactions/ReactionChip.stories.svelte";
import * as archiveDaySeparator from "$lib/components/slackArchive/ArchiveDaySeparator.stories.svelte";
import * as archiveFeed from "$lib/components/slackArchive/ArchiveFeed.stories.svelte";
import * as archiveFileCard from "$lib/components/slackArchive/ArchiveFileCard.stories.svelte";
import * as archiveMessageRow from "$lib/components/slackArchive/ArchiveMessageRow.stories.svelte";
import * as archiveReactions from "$lib/components/slackArchive/ArchiveReactions.stories.svelte";
import * as archiveRowSkeleton from "$lib/components/slackArchive/ArchiveRowSkeleton.stories.svelte";
import * as archiveThreadReplies from "$lib/components/slackArchive/ArchiveThreadReplies.stories.svelte";
import * as archiveToolbar from "$lib/components/slackArchive/ArchiveToolbar.stories.svelte";
import * as jumpToDate from "$lib/components/slackArchive/JumpToDate.stories.svelte";
import * as slackArchiveEntry from "$lib/components/slackArchive/SlackArchiveEntry.stories.svelte";
import * as slackArchiveHeaderEntry from "$lib/components/slackArchive/SlackArchiveHeaderEntry.stories.svelte";
import * as slackOriginLine from "$lib/components/slackArchive/SlackOriginLine.stories.svelte";
import * as announcePanel from "$lib/components/slackImport/announce/AnnouncePanel.stories.svelte";
import * as circlesPanel from "$lib/components/slackImport/circles/CirclesPanel.stories.svelte";
import * as circlesWorkbench from "$lib/components/slackImport/circles/CirclesWorkbench.stories.svelte";
import * as connectPanel from "$lib/components/slackImport/connect/ConnectPanel.stories.svelte";
import * as readScopeList from "$lib/components/slackImport/connect/ReadScopeList.stories.svelte";
import * as snapshotWorking from "$lib/components/slackImport/connect/SnapshotWorking.stories.svelte";
import * as cantBringList from "$lib/components/slackImport/extras/CantBringList.stories.svelte";
import * as extrasPanel from "$lib/components/slackImport/extras/ExtrasPanel.stories.svelte";
import * as exportInstructions from "$lib/components/slackImport/handoff/ExportInstructions.stories.svelte";
import * as handoffPanel from "$lib/components/slackImport/handoff/HandoffPanel.stories.svelte";
import * as homeCardDone from "$lib/components/slackImport/home/HomeCardDone.stories.svelte";
import * as homeCardFailed from "$lib/components/slackImport/home/HomeCardFailed.stories.svelte";
import * as homeCardProgress from "$lib/components/slackImport/home/HomeCardProgress.stories.svelte";
import * as slackImportHomeCard from "$lib/components/slackImport/home/SlackImportHomeCard.stories.svelte";
import * as peoplePanel from "$lib/components/slackImport/people/PeoplePanel.stories.svelte";
import * as peopleToolbar from "$lib/components/slackImport/people/PeopleToolbar.stories.svelte";
import * as personRow from "$lib/components/slackImport/people/PersonRow.stories.svelte";
import * as slackImportSettingsEntry from "$lib/components/slackImport/settings/SlackImportSettingsEntry.stories.svelte";
import * as slackImportFlows from "$lib/components/slackImport/story/SlackImportFlow.stories.svelte";
import * as exportDropZone from "$lib/components/slackImport/upload/ExportDropZone.stories.svelte";
import * as exportPartRow from "$lib/components/slackImport/upload/ExportPartRow.stories.svelte";
import * as slackWizardProgress from "$lib/components/slackImport/wizard/SlackWizardProgress.stories.svelte";
import * as circleDialog from "$lib/components/teams/addMembersDialog/CircleAddMembersDialog.stories.svelte";
import * as existingMembers from "$lib/components/teams/addMembersDialog/ExistingMembersList.stories.svelte";
import * as memberSearch from "$lib/components/teams/addMembersDialog/MemberSearchInput.stories.svelte";
import * as appConversationPreview from "$lib/components/teams/apps/AppConversationPreview.stories.svelte";
import * as appStreamChip from "$lib/components/teams/apps/AppStreamChip.stories.svelte";
import * as appStreamChipMenu from "$lib/components/teams/apps/AppStreamChipMenu.stories.svelte";
import * as appStreamStrip from "$lib/components/teams/apps/AppStreamStrip.stories.svelte";
import * as appStreamsRow from "$lib/components/teams/apps/AppStreamsRow.stories.svelte";
import * as appStreamsView from "$lib/components/teams/apps/AppStreamsView.stories.svelte";
import * as discussButton from "$lib/components/teams/apps/DiscussButton.stories.svelte";
import * as bookmarkChipsStrip from "$lib/components/teams/bookmarks/BookmarkChipsStrip.stories.svelte";
import * as bookmarkFolderDrawer from "$lib/components/teams/bookmarks/BookmarkFolderDrawer.stories.svelte";
import * as bookmarkIcon from "$lib/components/teams/bookmarks/BookmarkIcon.stories.svelte";
import * as circleBookmarkDialog from "$lib/components/teams/bookmarks/CircleBookmarkDialog.stories.svelte";
import * as circleBookmarks from "$lib/components/teams/bookmarks/CircleBookmarks.stories.svelte";
import * as deleteBookmarkFolderDialog from "$lib/components/teams/bookmarks/DeleteBookmarkFolderDialog.stories.svelte";
import * as circleActions from "$lib/components/teams/CircleActions.stories.svelte";
import * as circleAppStreamNotificationItems from "$lib/components/teams/CircleAppStreamNotificationItems.stories.svelte";
import * as circleBanner from "$lib/components/teams/CircleBanner.stories.svelte";
import * as deletePostDialog from "$lib/components/teams/DeletePostDialog.stories.svelte";
import * as inviteTrigger from "$lib/components/teams/InviteTrigger.stories.svelte";
import * as messageBoardPostPreview from "$lib/components/teams/MessageBoardPostPreview.stories.svelte";
import * as memberDrawer from "$lib/components/teams/membersTable/MemberDrawer.stories.svelte";
import * as mobileMembers from "$lib/components/teams/membersTable/MembersTableMobile.stories.svelte";
import * as appConversationNotice from "$lib/components/teams/postView/AppConversationNotice.stories.svelte";
import * as agentRunCard from "$lib/components/teams/postView/agentRuns/AgentRunCard.stories.svelte";
import * as deleteReplyDialog from "$lib/components/teams/postView/DeleteReplyDialog.stories.svelte";
import * as executeConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.stories.svelte";
import * as postVideoMoments from "$lib/components/teams/postView/PostVideoMomentsPlayground.stories.svelte";
import * as replyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.stories.svelte";
import * as teamSidebar from "$lib/components/teams/TeamSidebar.stories.svelte";
import * as avatarWrapper from "$lib/components/ui/AvatarWrapper.stories.svelte";
import * as orgAvatarWrapper from "$lib/components/ui/OrgAvatarWrapper.stories.svelte";
import * as rowAvatar from "$lib/components/ui/RowAvatar.stories.svelte";
import * as appStreamLogoGrid from "$lib/components/ui/settings/parts/circle/apps/AppStreamLogoGrid.stories.svelte";
import * as appStreamLogoPicker from "$lib/components/ui/settings/parts/circle/apps/AppStreamLogoPicker.stories.svelte";
import * as appStreamUrlDialogs from "$lib/components/ui/settings/parts/circle/apps/AppStreamUrlDialogs.stories.svelte";
import * as circleSettingsApps from "$lib/components/ui/settings/parts/circle/apps/CircleSettingsApps.stories.svelte";
import * as createAppStreamDialog from "$lib/components/ui/settings/parts/circle/apps/CreateAppStreamDialog.stories.svelte";
import * as editAppStreamDialog from "$lib/components/ui/settings/parts/circle/apps/EditAppStreamDialog.stories.svelte";
import * as userRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.stories.svelte";
import * as orgPicker from "$lib/components/ui/sidebar/OrgPickerHeader.stories.svelte";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/"), state: {} } }));
vi.mock("$lib/components/Head.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/UpdatePlease.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
    capture: () => undefined,
  },
}));

const { networkRequest, storyFetch } = vi.hoisted(() => {
  const fetchRequest = vi.fn((url: string) =>
    Promise.reject(new Error(`Unexpected story network request to ${url}`)),
  );
  const fileRequest = (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);

    return /\/file-preview\/fixtures\/|\/asset\/(file|image)\//.test(url)
      ? Promise.reject(new Error("Story file preview request"))
      : fetchRequest(url);
  };
  vi.stubGlobal("fetch", fileRequest);
  Element.prototype.scrollTo = () => undefined;
  Element.prototype.animate = () => ({ cancel: () => undefined }) as never;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

  return { networkRequest: fetchRequest, storyFetch: fileRequest };
});

const modules = {
  conversationTopbar,
  conversationMobileTopbar,
  conversationPanel,
  conversationPanelDrawer,
  panelTabStrip,
  terminalKeyBar,
  terminalTab,
  commandTerminalTab,
  activityTab,
  subagentTab,
  browserTab,
  mdxImage,
  mdxGallery,
  mdxAssetRef,
  agentErrorCard,
  assetReadGroupActivity,
  harnessToolActivity,
  harnessDetailStep,
  harnessCoverage,
  subagentStep,
  subagentGroupActivity,
  backgroundCommandStep,
  queueRunning,
  mdxVideo,
  mdxVideoMoment,
  agentCallLinks,
  messageAttachments,
  messageAttachmentVideo,
  attachmentRail,
  agentMenu,
  agentLabel,
  noModelProvider,
  bottomAccessories,
  agentKindChip,
  sharedAccessDialog,
  shareConversationPopover,
  reactionChip,
  identity,
  notificationItem,
  commandPalette,
  paletteRow,
  fileThumb,
  circleActions,
  circleBanner,
  circleAppStreamNotificationItems,
  circleBookmarks,
  circleBookmarkDialog,
  deleteBookmarkFolderDialog,
  bookmarkIcon,
  bookmarkChipsStrip,
  bookmarkFolderDrawer,
  replyDropdownContents,
  deleteReplyDialog,
  deletePostDialog,
  appConversationNotice,
  executeConversationDialog,
  agentRunCard,
  appStreamsRow,
  appStreamStrip,
  appStreamChip,
  appStreamChipMenu,
  appStreamsView,
  appConversationPreview,
  discussButton,
  inviteTrigger,
  messageBoardPostPreview,
  teamSidebar,
  postVideoMoments,
  circleDialog,
  existingMembers,
  memberSearch,
  memberDrawer,
  mobileMembers,
  userRow,
  circleSettingsApps,
  createAppStreamDialog,
  appStreamUrlDialogs,
  appStreamLogoGrid,
  editAppStreamDialog,
  appStreamLogoPicker,
  orgPicker,
  callChat,
  callPreview,
  guestEntry,
  guestLobby,
  callControlBar,
  endCallDialog,
  participantTile,
  callEchoLine,
  rewindSheet,
  catchUpNotice,
  doorwayCatchUp,
  statusStrip,
  stepOutPicker,
  contextNow,
  doItButton,
  callChatMessage,
  callChatSystemLine,
  callEmojiPicker,
  callContextTab,
  contextAgendaRow,
  contextQuoteCard,
  contextStillOpen,
  contextItemRow,
  contextThisCall,
  contextRelated,
  contextRelatedRow,
  contextBackground,
  tickBloom,
  recapDocument,
  recapDebrief,
  recapChat,
  recapTranscriptQuotes,
  recapShareDialog,
  onTheRecordCard,
  recordTrimHandle,
  callStage,
  callPipView,
  avatarWrapper,
  orgAvatarWrapper,
  rowAvatar,
  archiveDaySeparator,
  archiveFeed,
  archiveFileCard,
  archiveMessageRow,
  archiveReactions,
  archiveRowSkeleton,
  archiveThreadReplies,
  archiveToolbar,
  jumpToDate,
  slackOriginLine,
  announcePanel,
  circlesPanel,
  circlesWorkbench,
  connectPanel,
  readScopeList,
  snapshotWorking,
  cantBringList,
  extrasPanel,
  exportInstructions,
  handoffPanel,
  homeCardDone,
  homeCardFailed,
  homeCardProgress,
  slackImportHomeCard,
  peoplePanel,
  peopleToolbar,
  personRow,
  slackImportSettingsEntry,
  exportDropZone,
  exportPartRow,
  slackWizardProgress,
  slackArchiveEntry,
  slackArchiveHeaderEntry,
  slackImportFlows,
  onboardingFlows,
} as unknown as Record<string, Parameters<typeof composeStories>[0]>;

const composed = Object.fromEntries(
  Object.entries(modules).map(([name, stories]) => [name, composeStories(stories)]),
) as Record<string, Record<string, ReturnType<typeof composeStory>>>;
const cases = Object.entries(composed).flatMap(([group, stories]) =>
  Object.entries(stories).map(([name, story]) => ({ name: `${group}/${name}`, story })),
);

beforeEach(() => {
  vi.stubGlobal("fetch", storyFetch);
});

afterEach(() => {
  cleanup();
  expect(networkRequest).not.toHaveBeenCalled();
});

describe("portable Svelte CSF stories", () => {
  it("extracts at least one story from every fixture module", () => {
    for (const stories of Object.values(composed)) {
      expect(Object.keys(stories).length).toBeGreaterThan(0);
    }
  });

  it.each(cases)("renders $name with its real fixture providers", async ({ story }) => {
    render(story.Component, { props: story.props });
    await tick();
  });

  it("rolls the asset read count while the group grows and settles to plain text", async () => {
    const growing = composed.assetReadGroupActivity.Growing;
    const { container } = render(growing.Component, { props: growing.props });
    await tick();

    expect(container.querySelector(".rolling-number")).not.toBeNull();
    expect(container.textContent).toContain("pages from sample.pdf…");
    cleanup();

    const settled = composed.assetReadGroupActivity.Settled;
    const view = render(settled.Component, { props: settled.props });
    await tick();

    expect(view.container.querySelector(".rolling-number")).toBeNull();
    expect(screen.getByText("Viewed 7 pages from sample.pdf.")).not.toBeNull();
  });

  it("reads a fetched page like our own page read and opens onto its summary", async () => {
    const story = composed.harnessDetailStep.WebPageRead;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(container.textContent).toContain("Read svelte.dev/docs/svelte/$effect.");

    const row = container.querySelector<HTMLElement>("[data-part-activity]");
    if (row) await fireEvent.click(row);

    expect(await screen.findByText("Summary")).not.toBeNull();
    expect(screen.getByText("Prompt")).not.toBeNull();
  });

  it("keeps a harness's bookkeeping out of the chain", async () => {
    const story = composed.harnessCoverage.QuietBookkeeping;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(container.textContent).toContain("Started pnpm dev in the background.");
    expect(container.textContent).not.toContain("ToolSearch");
    expect(container.textContent).not.toContain("TaskOutput");
    expect(container.textContent).not.toContain("b7k2m9q4x.output");
  });

  it("reads Codex's shell reads as reads and its plan as the todo step", async () => {
    const story = composed.harnessCoverage.CodexReadsAndPlan;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(container.textContent).toContain("Updated the todos. 0 of 3 done.");
    expect(container.textContent).not.toContain("sed -n");
    expect(container.textContent).not.toContain("rg -n");
  });

  it("says stopped for tools left running on a turn that ended", async () => {
    const story = composed.harnessCoverage.StoppedTurn;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    const trigger = container.querySelector<HTMLElement>("button");
    if (trigger) await fireEvent.click(trigger);
    await tick();

    expect(container.textContent).toContain("Stopped reading src/lib/retry.ts.");
    expect(container.textContent).toContain("Stopped using LSP.");
    expect(container.textContent).not.toContain("Running");
  });

  it("names every run card step instead of saying Working…", async () => {
    const story = composed.harnessCoverage.RunCardLabels;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(container.querySelectorAll("[data-run-card-label]")).toHaveLength(12);
    expect(container.textContent).not.toContain("Working…");
  });

  it("counts the running subagents in a group of twelve", async () => {
    const story = composed.subagentGroupActivity.TwelveSubagents;
    render(story.Component, { props: story.props });
    await tick();

    expect(screen.getByRole("img", { name: "Running 9 of 12 subagents…" })).not.toBeNull();
  });

  it("freezes a subagent whose turn ended and offers Open only with navigation", async () => {
    const frozen = composed.subagentStep.LiveRunningWithNoLiveTurn;
    const { container } = render(frozen.Component, { props: frozen.props });
    await tick();

    expect(container.textContent).toContain("Still running a subagent to");

    const frozenRow = container.querySelector<HTMLElement>("[data-part-activity]");
    if (frozenRow) await fireEvent.click(frozenRow);

    expect(await screen.findByText("Brief")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^Open subagent: / })).toBeNull();
    cleanup();

    const withOpen = composed.subagentStep.LiveWithOpen;
    const view = render(withOpen.Component, { props: withOpen.props });
    await tick();

    const row = view.container.querySelector<HTMLElement>("[data-part-activity]");
    if (row) await fireEvent.click(row);

    expect(await screen.findByRole("button", { name: "Open subagent: Subagent" })).not.toBeNull();
  });

  it("lists twelve running subagents oldest first and drops the section when nothing runs", async () => {
    const twelve = composed.queueRunning.TwelveRunning;
    const { container } = render(twelve.Component, { props: twelve.props });
    await tick();

    const rows = container.querySelectorAll("[data-running-task]");

    expect(screen.getByRole("button", { name: "12 Running" })).not.toBeNull();
    expect(rows).toHaveLength(12);
    expect(rows[0]?.textContent).toContain("Map the command rows");
    cleanup();

    const idle = composed.queueRunning.NothingRunning;
    const view = render(idle.Component, { props: idle.props });
    await tick();

    expect(view.container.querySelector("[data-running-task]")).toBeNull();
    expect(view.container.textContent).not.toContain("Running");
  });

  it("makes a running row clickable only when navigation offers its action", async () => {
    const withNavigation = composed.queueRunning.WithNavigation;
    render(withNavigation.Component, { props: withNavigation.props });
    await tick();

    expect(
      screen.getByRole("button", { name: "Open subagent: Map the command rows" }),
    ).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Show output: Start the dev server" }),
    ).not.toBeNull();
    cleanup();

    const withoutNavigation = composed.queueRunning.WithoutNavigation;
    render(withoutNavigation.Component, { props: withoutNavigation.props });
    await tick();

    expect(screen.queryByRole("button", { name: /^Open subagent: / })).toBeNull();
  });

  it("offers a fresh session only to a member who can write", async () => {
    const writer = composed.agentErrorCard.FreshSession;
    render(writer.Component, { props: writer.props });
    await tick();

    expect(screen.getByRole("button", { name: "Start fresh session" })).not.toBeNull();
    cleanup();

    const reader = composed.agentErrorCard.FreshSessionReadOnly;
    render(reader.Component, { props: reader.props });
    await tick();

    expect(screen.getByText("Couldn't restore Claude Code's session")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Start fresh session" })).toBeNull();
  });

  it("tells a read-only viewer of an attached command that they can't type", async () => {
    const story = composed.commandTerminalTab.ReadOnlyViewer;
    render(story.Component, { props: story.props });

    expect(await screen.findByText("View only. You need edit access to type here.")).not.toBeNull();
  });

  it("lists running work first in the Activity tab and opens the requested output", async () => {
    const story = composed.activityTab.ClaudeCodeWithOutputOpen;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(
      [...container.querySelectorAll<HTMLElement>("[data-activity-section]")].map(
        (section) => section.dataset.activitySection,
      ),
    ).toStrictEqual(["running", "finished"]);
    expect(
      screen
        .getByRole("button", { name: "Output: pnpm dev --port 3000" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("frames the chosen preview at its page and explains every state without one", async () => {
    const live = composed.browserTab.ShowingAPreview;
    const { container } = render(live.Component, { props: live.props });
    await tick();

    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Page address" }).value).toBe(
      "/checkout?step=2",
    );
    expect(container.querySelector("iframe")?.getAttribute("title")).toBe("Storefront preview");
    expect(container.querySelector("iframe")?.getAttribute("sandbox")).not.toContain(
      "allow-top-navigation",
    );
    cleanup();

    const choosing = composed.browserTab.ChoosingAPreview;
    render(choosing.Component, { props: choosing.props });
    await tick();

    expect(
      within(screen.getByRole("list", { name: "Choose a preview" }))
        .getAllByRole("button")
        .map(({ textContent }) => textContent?.replace(/\s+/gu, " ").trim()),
    ).toStrictEqual(["Storefront :5173", "Docs :4000", "Port 8787 :8787"]);
    cleanup();

    const expectations = [
      [composed.browserTab.NoPreviewsYet, "No previews yet"],
      [composed.browserTab.WaitingForTheApp, "Waiting for the app to answer"],
      [composed.browserTab.SandboxAsleep, "The sandbox is asleep"],
      [composed.browserTab.PreviewGone, "This preview is gone"],
      [composed.browserTab.FailedToLoad, "Couldn't load the previews."],
    ] as const;

    for (const [story, text] of expectations) {
      const rendered = render(story.Component, { props: story.props });
      await tick();

      expect(screen.getByText(text)).not.toBeNull();
      expect(rendered.container.querySelector("iframe")).toBeNull();
      cleanup();
    }
  });

  it("heads a subagent tab with its description and shows the missing state", async () => {
    const completed = composed.subagentTab.Completed;
    render(completed.Component, { props: completed.props });
    await tick();

    expect(
      screen.getByRole("heading", { name: "Audit the billing webhook retries" }),
    ).not.toBeNull();
    cleanup();

    const missing = composed.subagentTab.Missing;
    render(missing.Component, { props: missing.props });
    await tick();

    expect(screen.getByText("Subagent not available")).not.toBeNull();
  });

  it("renders the asset citation chip only once its file resolves", async () => {
    const loading = composed.mdxAssetRef.Loading;
    render(loading.Component, { props: loading.props });
    await tick();

    expect(screen.getByText("Pricing model")).not.toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    const withPage = composed.mdxAssetRef.WithPage;
    render(withPage.Component, { props: withPage.props });
    await tick();

    const chip = screen.getByRole("link", { name: /Q3 board report\.pdf/ });
    expect(chip.getAttribute("href")).toBe("#asset-file-story-p7");
    expect(chip.textContent).toContain("p. 7");
  });

  it("renders joined avatars in member search results when the popover opens", async () => {
    const story = composed.memberSearch.SearchResults;
    render(story.Component, { props: story.props });
    await tick();

    const input = screen.getByPlaceholderText("Search for a teammate...");
    await fireEvent.input(input, { target: { value: "br" } });

    expect(await screen.findByText("Bruno St John")).not.toBeNull();
  });

  it("shows a video post's video inline as a poster instead of a player", async () => {
    const story = composed.messageBoardPostPreview.VideoPost;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    const poster = container.querySelector('[data-type="video"]');
    expect(poster?.getAttribute("data-title")).toBe("Onboarding walkthrough.mp4");
    expect(poster?.textContent).toContain("1:23");
    expect(container.querySelector("[data-video-player]")).toBeNull();
  });

  it("renders the populated menu through the CSF wrapper", async () => {
    const story = composed.circleActions.Populated;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("Add members")).not.toBeNull();
    expect(screen.getByText("Add to favorites")).not.toBeNull();
  });

  it("puts the agent picker beside the model menu on a new conversation", async () => {
    const story = composed.bottomAccessories.PickerOnANewConversation;
    render(story.Component, { props: story.props });

    expect(await screen.findByRole("button", { name: "Agent: Reintersect" })).not.toBeNull();
    expect(await screen.findByRole("button", { name: /^Model: / })).not.toBeNull();
  });

  it("shows a locked harness conversation's agent as a label without its provider icon", async () => {
    const story = composed.bottomAccessories.LockedLabelClaudeCode;
    render(story.Component, { props: story.props });

    expect(await screen.findByText("Claude Code")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^Agent: / })).toBeNull();
    expect(await screen.findByRole("button", { name: "Model: Claude Opus 5.5" })).not.toBeNull();
  });

  it("gates a locked agent the member has not connected", async () => {
    const story = composed.bottomAccessories.GatedOwnConversation;
    render(story.Component, { props: story.props });

    expect(await screen.findByText("This conversation runs on Codex")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Connect OpenAI Codex" })).not.toBeNull();
  });

  it("puts the remembered agent beside its own models in the execute dialog", async () => {
    const story = composed.executeConversationDialog.CodexPicked;
    render(story.Component, { props: story.props });

    const dialog = await screen.findByRole("dialog");

    expect(await within(dialog).findByRole("button", { name: "Agent: Codex" })).not.toBeNull();
    expect(
      await within(dialog).findByRole("button", { name: "Model: GPT-5.6-Sol" }),
    ).not.toBeNull();
  });

  it("starts the execute dialog on Reintersect when the remembered agent is not connected", async () => {
    const story = composed.executeConversationDialog.CodexNeedsConnecting;
    render(story.Component, { props: story.props });

    expect(await screen.findByRole("button", { name: "Agent: Reintersect" })).not.toBeNull();
  });

  it("names the agent on a harness run card", async () => {
    const story = composed.agentRunCard.ClaudeCodeRun;
    const { container } = render(story.Component, { props: story.props });

    await waitFor(() =>
      expect(container.querySelector("[data-agent-kind]")?.textContent).toContain("Claude Code"),
    );
  });

  it.each([
    ["AppConversation", "post", "Deploy bot"],
    ["AppReply", "reply", "Alerts"],
  ])("renders the %s palette row with the app avatar and chip", async (name, kind, author) => {
    const story = composed.paletteRow[name];
    const { container } = render(story.Component, { props: story.props });
    await tick();

    const row = container.querySelector(`[data-result-kind="${kind}"]`);
    expect(row).not.toBeNull();
    expect(row?.querySelector("[data-avatar-root]")).toBeNull();
    expect(row?.textContent).toContain(author);
    expect(within(row as HTMLElement).getByText("App")).not.toBeNull();
  });

  it("renders a member palette row with a Facehash avatar", async () => {
    const story = composed.paletteRow.Conversation;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(container.querySelector('[data-result-kind="post"] [data-avatar-root]')).not.toBeNull();
    expect(screen.queryByText("App")).toBeNull();
  });

  it("lists active app streams in the bell menu and keeps it open on toggle", async () => {
    const story = composed.circleAppStreamNotificationItems.Populated;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("App streams")).not.toBeNull();
    expect(screen.queryByText("Old CI")).toBeNull();

    const sentry = screen.getByRole("menuitemcheckbox", { name: "Sentry alerts" });
    expect(sentry.getAttribute("aria-checked")).toBe("false");

    await fireEvent.click(sentry);

    await waitFor(() => expect(sentry.getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("menuitemcheckbox", { name: "GitHub" })).not.toBeNull();
  });

  it("renders no bell menu apps section while the streams are loading", async () => {
    const story = composed.circleAppStreamNotificationItems.Loading;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("Mute circle")).not.toBeNull();
    expect(screen.queryByText("App streams")).toBeNull();
  });

  it("caps the bell menu at one choose item once a circle has many app streams", async () => {
    const story = composed.circleAppStreamNotificationItems.Many;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("menuitem", { name: /Choose app streams/ })).not.toBeNull();
    expect(screen.queryAllByRole("menuitemcheckbox")).toHaveLength(0);
  });

  it("offers Delete but not Edit to a circle admin who did not write the reply", async () => {
    const story = composed.replyDropdownContents.AdminNotAuthor;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("menuitem", { name: "Delete reply" })).not.toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Edit reply" })).toBeNull();
  });

  it("holds the Move to circle button disabled while the promotion is pending", async () => {
    const story = composed.discussButton.Pending;
    render(story.Component, { props: story.props });
    await tick();

    const button = screen.getByRole("button", { name: "Move to circle" });
    await fireEvent.click(button);

    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(true));
  });

  it("links the app streams row with its unseen count", async () => {
    const story = composed.appStreamsRow.SixStreamsTwelveNew;
    render(story.Component, { props: story.props });
    await tick();

    const link = await screen.findByRole("link", { name: "App streams, 12 new" });
    expect(link.getAttribute("href")).toBe("/circles/product/app-streams");
    expect(within(link).getByText("App streams")).not.toBeNull();
    expect(within(link).getByText("+4")).not.toBeNull();
  });

  it("renders no app streams row while the streams are loading", async () => {
    const story = composed.appStreamsRow.Loading;
    render(story.Component, { props: story.props });
    await tick();

    expect(screen.queryByRole("link")).toBeNull();
  });

  it("filters app streams from the strip chips", async () => {
    const story = composed.appStreamStrip.Populated;
    render(story.Component, { props: story.props });
    await tick();

    const all = screen.getByRole("button", { name: "All" });
    const github = screen.getByRole("button", { name: /^GitHub(?!.*options)/ });
    expect(all.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.click(github);
    expect(github.getAttribute("aria-pressed")).toBe("true");
    expect(all.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Show all" })).not.toBeNull();
  });

  it("counts unseen conversations per stream in the populated view", async () => {
    const story = composed.appStreamsView.Populated;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("button", { name: "GitHub 2" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Incidents 1" })).not.toBeNull();
  });

  it("offers the subscription toggle and a settings link in the chip menu", async () => {
    const story = composed.appStreamChipMenu.Subscribed;
    render(story.Component, { props: story.props });
    await tick();

    const subscribed = await screen.findByRole("menuitemcheckbox", { name: "Subscribed" });
    expect(subscribed.getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("menuitemcheckbox")).toHaveLength(1);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
      "Settings",
    ]);
  });

  it("shows an unchecked subscription toggle when unsubscribed", async () => {
    const story = composed.appStreamChipMenu.Unsubscribed;
    render(story.Component, { props: story.props });
    await tick();

    const subscribe = await screen.findByRole("menuitemcheckbox", { name: "Subscribed" });
    expect(subscribe.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("menuitem", { name: "Settings" })).not.toBeNull();
  });

  it("offers admins a way to add the first app stream", async () => {
    const story = composed.appStreamsView.ZeroStreamsAdmin;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("No app streams in this circle.")).not.toBeNull();
    const add = screen.getByRole("link", { name: "Add an app stream" });
    expect(add.getAttribute("href")).toBe("/settings/circle/product/apps?new=1");
  });

  it("shows members the app streams empty state without the add action", async () => {
    const story = composed.appStreamsView.ZeroStreamsMember;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("No app streams in this circle.")).not.toBeNull();
    expect(screen.queryByRole("link", { name: "Add an app stream" })).toBeNull();
  });

  it("tells subscribers when their apps have not posted yet", async () => {
    const story = composed.appStreamsView.NothingYet;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByText("Nothing from your apps yet.")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Show all" })).not.toBeNull();
  });

  it("labels app conversation updates and promotion", async () => {
    const story = composed.appConversationPreview.PopulatedListWithoutVirtualizer;
    render(story.Component, { props: story.props });
    await tick();

    expect(screen.getByText("3 updates")).not.toBeNull();
    expect(screen.getByText("Moved to circle")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "Move to circle" }).length).toBeGreaterThan(0);
  });

  it("shows the stream URL and curl snippet after creating an app stream", async () => {
    const story = composed.createAppStreamDialog.Setup;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("dialog", { name: "Deploys is ready" })).not.toBeNull();
    expect(screen.getByTestId("app-stream-url").textContent).toContain("/hooks/stream-story/");
    expect(screen.getByText(/"body":"Deploy finished"/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Copy URL" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Send a test event" })).toBeNull();
  });

  it("opens the create form with the stream defaults", async () => {
    const story = composed.createAppStreamDialog.Form;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("dialog", { name: "New app stream" })).not.toBeNull();
    expect(screen.getByPlaceholderText("e.g. GitHub")).not.toBeNull();
    expect(screen.queryByRole("radio", { name: /Generic/ })).toBeNull();
    expect(screen.queryByRole("switch", { name: /Remember/ })).toBeNull();
    expect(
      (screen.getByRole("button", { name: "Create stream" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("opens the edit dialog with the stream's saved values", async () => {
    const story = composed.editAppStreamDialog.ToolkitAvatar;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("dialog", { name: "Edit GitHub" })).not.toBeNull();
    expect((screen.getByPlaceholderText("e.g. GitHub") as HTMLInputElement).value).toBe("GitHub");
    expect(screen.queryByRole("radio", { name: /Generic/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove" })).not.toBeNull();
  });

  it("lists seeded logos in the open picker", async () => {
    const story = composed.appStreamLogoPicker.OpenWithResults;
    render(story.Component, { props: story.props });
    await tick();

    expect(await screen.findByRole("button", { name: "Linear" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "GitHub" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("toggles the reaction in the composed story", async () => {
    const story = composed.reactionChip.InteractiveGroups;
    render(story.Component, { props: story.props });
    await tick();

    await fireEvent.click(
      screen.getByRole("button", { name: "Add 👏 reaction. 1 person has reacted." }),
    );
    const reacted = screen.getByRole("button", {
      name: "Remove 👏 reaction. 2 people have reacted.",
    });
    expect(reacted.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.click(reacted);
    expect(
      screen
        .getByRole("button", { name: "Add 👏 reaction. 1 person has reacted." })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("selects and confirms a member through the composed dialog", async () => {
    const story = composed.circleDialog.Populated;
    render(story.Component, { props: story.props });
    await tick();

    await fireEvent.input(screen.getByPlaceholderText("Search for a teammate..."), {
      target: { value: "br" },
    });
    await fireEvent.click(await screen.findByRole("option", { name: "Bruno St John" }));

    expect(screen.getByText("Bruno St John")).not.toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("changes a role and removes a member through the composed existing-members story", async () => {
    const story = composed.existingMembers.Populated;
    render(story.Component, { props: story.props });
    await tick();

    const roleTrigger = screen.getByRole("button", { name: "Member" });
    await fireEvent.keyDown(roleTrigger, { key: "Enter" });
    expect(await screen.findByRole("option", { name: "Admin" })).not.toBeNull();
    await fireEvent.keyDown(roleTrigger, { key: "Home" });
    await fireEvent.keyDown(roleTrigger, { key: "Enter" });

    expect(screen.getByRole("button", { name: "Admin" })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Remove member" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.queryByText("Fabia Becaus")).toBeNull());
  });
});
