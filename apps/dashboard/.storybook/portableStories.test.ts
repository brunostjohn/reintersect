import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { describe, expect, it, vi } from "vitest";
import * as agentsAllPage from "$lib/components/agents/all/AgentsAllPage.stories.svelte";
import * as appBuilderToolStep from "$lib/components/agents/appBuilder/AppBuilderToolStep.stories.svelte";
import * as appPreviewCard from "$lib/components/agents/appBuilder/AppPreviewCard.stories.svelte";
import * as appPublishRequestCard from "$lib/components/agents/appBuilder/AppPublishRequestCard.stories.svelte";
import * as toolApprovalCard from "$lib/components/agents/approvals/ToolApprovalCard.stories.svelte";
import * as mcpConnectionCard from "$lib/components/agents/clientTools/createConnection/McpConnectionCard.stories.svelte";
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
import * as actionResult from "$lib/components/agents/integrations/ActionResult.stories.svelte";
import * as insertedBlock from "$lib/components/agents/integrations/InsertedBlock.stories.svelte";
import * as integrationToolStep from "$lib/components/agents/integrations/IntegrationToolStep.stories.svelte";
import * as mcpInputCard from "$lib/components/agents/integrations/McpInputCard.stories.svelte";
import * as pendingIntegrationRequests from "$lib/components/agents/integrations/PendingIntegrationRequests.stories.svelte";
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
import * as agentKindChip from "$lib/components/agents/rows/AgentKindChip.stories.svelte";
import * as shareConversationPopover from "$lib/components/agents/sharing/ShareConversationPopover.stories.svelte";
import * as sharedAccessDialog from "$lib/components/agents/sharing/SharedAccessDialog.stories.svelte";
import * as appLogo from "$lib/components/apps/AppLogo.stories.svelte";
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
import * as archiveDaySeparator from "$lib/components/chatArchive/ArchiveDaySeparator.stories.svelte";
import * as archiveFeed from "$lib/components/chatArchive/ArchiveFeed.stories.svelte";
import * as archiveFileCard from "$lib/components/chatArchive/ArchiveFileCard.stories.svelte";
import * as archiveMessageRow from "$lib/components/chatArchive/ArchiveMessageRow.stories.svelte";
import * as archiveReactions from "$lib/components/chatArchive/ArchiveReactions.stories.svelte";
import * as archiveRowSkeleton from "$lib/components/chatArchive/ArchiveRowSkeleton.stories.svelte";
import * as archiveThreadReplies from "$lib/components/chatArchive/ArchiveThreadReplies.stories.svelte";
import * as archiveToolbar from "$lib/components/chatArchive/ArchiveToolbar.stories.svelte";
import * as chatArchiveEntry from "$lib/components/chatArchive/ChatArchiveEntry.stories.svelte";
import * as chatArchiveHeaderEntry from "$lib/components/chatArchive/ChatArchiveHeaderEntry.stories.svelte";
import * as chatArchivePage from "$lib/components/chatArchive/ChatArchivePage.stories.svelte";
import * as importOriginLine from "$lib/components/chatArchive/ImportOriginLine.stories.svelte";
import * as jumpToDate from "$lib/components/chatArchive/JumpToDate.stories.svelte";
import * as announcePanel from "$lib/components/chatImport/announce/AnnouncePanel.stories.svelte";
import * as partnerInvites from "$lib/components/chatImport/announce/PartnerInvites.stories.svelte";
import * as brandGlyphs from "$lib/components/chatImport/brand/BrandGlyphs.stories.svelte";
import * as circlesCreationFailed from "$lib/components/chatImport/circles/CirclesCreationFailed.stories.svelte";
import * as circlesPanel from "$lib/components/chatImport/circles/CirclesPanel.stories.svelte";
import * as circlesWorkbench from "$lib/components/chatImport/circles/CirclesWorkbench.stories.svelte";
import * as connectPanel from "$lib/components/chatImport/connect/ConnectPanel.stories.svelte";
import * as readScopeList from "$lib/components/chatImport/connect/ReadScopeList.stories.svelte";
import * as snapshotWorking from "$lib/components/chatImport/connect/SnapshotWorking.stories.svelte";
import * as discordAnnouncePanel from "$lib/components/chatImport/discord/announce/DiscordAnnouncePanel.stories.svelte";
import * as discordConnectPanel from "$lib/components/chatImport/discord/connect/DiscordConnectPanel.stories.svelte";
import * as discordExportGuide from "$lib/components/chatImport/discord/connect/DiscordExportGuide.stories.svelte";
import * as discordScopeList from "$lib/components/chatImport/discord/connect/DiscordScopeList.stories.svelte";
import * as discordSnapshotWorking from "$lib/components/chatImport/discord/connect/DiscordSnapshotWorking.stories.svelte";
import * as discordPeoplePanel from "$lib/components/chatImport/discord/people/DiscordPeoplePanel.stories.svelte";
import * as discordPersonRow from "$lib/components/chatImport/discord/people/DiscordPersonRow.stories.svelte";
import * as discordJoinLink from "$lib/components/chatImport/discord/people/JoinLink.stories.svelte";
import * as personEmailDialog from "$lib/components/chatImport/discord/people/PersonEmailDialog.stories.svelte";
import * as discordImportFlows from "$lib/components/chatImport/discord/story/DiscordImportFlow.stories.svelte";
import * as discordWizard from "$lib/components/chatImport/discord/wizard/DiscordWizard.stories.svelte";
import * as discordWizardProgress from "$lib/components/chatImport/discord/wizard/DiscordWizardProgress.stories.svelte";
import * as cantBringList from "$lib/components/chatImport/extras/CantBringList.stories.svelte";
import * as detectedIntegrations from "$lib/components/chatImport/extras/DetectedIntegrations.stories.svelte";
import * as extrasPanel from "$lib/components/chatImport/extras/ExtrasPanel.stories.svelte";
import * as exportInstructions from "$lib/components/chatImport/handoff/ExportInstructions.stories.svelte";
import * as handoffPanel from "$lib/components/chatImport/handoff/HandoffPanel.stories.svelte";
import * as chatImportHomeCard from "$lib/components/chatImport/home/ChatImportHomeCard.stories.svelte";
import * as chatImportSetupSection from "$lib/components/chatImport/home/ChatImportSetupSection.stories.svelte";
import * as homeCardDone from "$lib/components/chatImport/home/HomeCardDone.stories.svelte";
import * as homeCardFailed from "$lib/components/chatImport/home/HomeCardFailed.stories.svelte";
import * as homeCardProgress from "$lib/components/chatImport/home/HomeCardProgress.stories.svelte";
import * as discordJoinPage from "$lib/components/chatImport/join/DiscordJoinPage.stories.svelte";
import * as partnerChannelRow from "$lib/components/chatImport/partners/PartnerChannelRow.stories.svelte";
import * as partnerLogo from "$lib/components/chatImport/partners/PartnerLogo.stories.svelte";
import * as partnersPanel from "$lib/components/chatImport/partners/PartnersPanel.stories.svelte";
import * as peoplePanel from "$lib/components/chatImport/people/PeoplePanel.stories.svelte";
import * as peopleToolbar from "$lib/components/chatImport/people/PeopleToolbar.stories.svelte";
import * as personRow from "$lib/components/chatImport/people/PersonRow.stories.svelte";
import * as sourcePicker from "$lib/components/chatImport/picker/SourcePicker.stories.svelte";
import * as addPeopleDialog from "$lib/components/chatImport/settings/AddPeopleDialog.stories.svelte";
import * as archivesPanel from "$lib/components/chatImport/settings/ArchivesPanel.stories.svelte";
import * as chatImportSettingsEntry from "$lib/components/chatImport/settings/ChatImportSettingsEntry.stories.svelte";
import * as chatImportsSettings from "$lib/components/chatImport/settings/ChatImportsSettings.stories.svelte";
import * as exportPanel from "$lib/components/chatImport/settings/ExportPanel.stories.svelte";
import * as importsPanel from "$lib/components/chatImport/settings/ImportsPanel.stories.svelte";
import * as joinLinkPanel from "$lib/components/chatImport/settings/JoinLinkPanel.stories.svelte";
import * as latestImportPanel from "$lib/components/chatImport/settings/LatestImportPanel.stories.svelte";
import * as latestImportStatus from "$lib/components/chatImport/settings/LatestImportStatus.stories.svelte";
import * as pastImportsPanel from "$lib/components/chatImport/settings/PastImportsPanel.stories.svelte";
import * as chatImportFlows from "$lib/components/chatImport/story/ChatImportFlow.stories.svelte";
import * as exportDropZone from "$lib/components/chatImport/upload/ExportDropZone.stories.svelte";
import * as exportPartRow from "$lib/components/chatImport/upload/ExportPartRow.stories.svelte";
import * as slackWizardProgress from "$lib/components/chatImport/wizard/SlackWizardProgress.stories.svelte";
import * as circleTopbar from "$lib/components/circleChat/shell/CircleTopbar.stories.svelte";
import * as agentMemoryScopeNote from "$lib/components/connect/AgentMemoryScopeNote.stories.svelte";
import * as connectDialog from "$lib/components/connect/ConnectDialog.stories.svelte";
import * as connectedChip from "$lib/components/connect/ConnectedChip.stories.svelte";
import * as connectedReadOnlyBanner from "$lib/components/connect/ConnectedReadOnlyBanner.stories.svelte";
import * as connectedWelcomeBanner from "$lib/components/connect/ConnectedWelcomeBanner.stories.svelte";
import * as connectionsPage from "$lib/components/connect/ConnectionsPage.stories.svelte";
import * as connectReconnectBanner from "$lib/components/connect/ConnectReconnectBanner.stories.svelte";
import * as disconnectDialog from "$lib/components/connect/DisconnectDialog.stories.svelte";
import * as internalReplyMarker from "$lib/components/connect/InternalReplyMarker.stories.svelte";
import * as channelPicker from "$lib/components/connect/join/ChannelPicker.stories.svelte";
import * as channelPickerDone from "$lib/components/connect/join/ChannelPickerDone.stories.svelte";
import * as reintersectJoin from "$lib/components/connect/join/ReintersectJoin.stories.svelte";
import * as peerRow from "$lib/components/connect/PeerRow.stories.svelte";
import * as readOnlyLinkSection from "$lib/components/connect/ReadOnlyLinkSection.stories.svelte";
import * as conversionStart from "$lib/components/connect/viewer/ConversionStart.stories.svelte";
import * as integrationMessageActionItems from "$lib/components/editor/integrations/IntegrationMessageActionItems.stories.svelte";
import * as integrationPropsDialog from "$lib/components/editor/integrations/IntegrationPropsDialog.stories.svelte";
import * as identity from "$lib/components/identity/Identity.stories.svelte";
import * as integrationBlockNotification from "$lib/components/notifications/IntegrationBlockNotification.stories.svelte";
import * as notificationItem from "$lib/components/notifications/NotificationItem.stories.svelte";
import * as onboardingFlows from "$lib/components/onboarding/story/OnboardingFlow.stories.svelte";
import * as appObjectRow from "$lib/components/palette/AppObjectRow.stories.svelte";
import * as commandPalette from "$lib/components/palette/CommandPalette.stories.svelte";
import * as fileThumb from "$lib/components/palette/FileThumb.stories.svelte";
import * as paletteRow from "$lib/components/palette/PaletteRow.stories.svelte";
import * as publicLinkChip from "$lib/components/publicLinks/PublicLinkChip.stories.svelte";
import * as publicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.stories.svelte";
import * as shareLinkDialog from "$lib/components/publicLinks/ShareLinkDialog.stories.svelte";
import * as reactionChip from "$lib/components/reactions/ReactionChip.stories.svelte";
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
import * as appConversationNotice from "$lib/components/teams/postView/AppConversationNotice.stories.svelte";
import * as agentRunCard from "$lib/components/teams/postView/agentRuns/AgentRunCard.stories.svelte";
import * as createNewPostReplyActions from "$lib/components/teams/postView/CreateNewPostReplyActions.stories.svelte";
import * as decisionBlockView from "$lib/components/teams/postView/DecisionBlockView.stories.svelte";
import * as deleteReplyDialog from "$lib/components/teams/postView/DeleteReplyDialog.stories.svelte";
import * as executeConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.stories.svelte";
import * as newReplyChip from "$lib/components/teams/postView/NewReplyChip.stories.svelte";
import * as postVideoMoments from "$lib/components/teams/postView/PostVideoMomentsPlayground.stories.svelte";
import * as replyDropdownContents from "$lib/components/teams/postView/ReplyDropdownContents.stories.svelte";
import * as replyMeta from "$lib/components/teams/postView/ReplyMeta.stories.svelte";
import * as teamSidebar from "$lib/components/teams/TeamSidebar.stories.svelte";
import * as avatarWrapper from "$lib/components/ui/AvatarWrapper.stories.svelte";
import * as rowAvatar from "$lib/components/ui/RowAvatar.stories.svelte";
import * as appDeliveries from "$lib/components/ui/settings/parts/apps/AppDeliveries.stories.svelte";
import * as appDomains from "$lib/components/ui/settings/parts/apps/AppDomains.stories.svelte";
import * as appEnvironment from "$lib/components/ui/settings/parts/apps/AppEnvironment.stories.svelte";
import * as appGeneral from "$lib/components/ui/settings/parts/apps/AppGeneral.stories.svelte";
import * as appInstalls from "$lib/components/ui/settings/parts/apps/AppInstalls.stories.svelte";
import * as appManifest from "$lib/components/ui/settings/parts/apps/AppManifest.stories.svelte";
import * as appOverview from "$lib/components/ui/settings/parts/apps/AppOverview.stories.svelte";
import * as appParts from "$lib/components/ui/settings/parts/apps/AppParts.stories.svelte";
import * as appRuntimeLogs from "$lib/components/ui/settings/parts/apps/AppRuntimeLogs.stories.svelte";
import * as appVersions from "$lib/components/ui/settings/parts/apps/AppVersions.stories.svelte";
import * as developerApps from "$lib/components/ui/settings/parts/apps/DeveloperApps.stories.svelte";
import * as appStreamLogoGrid from "$lib/components/ui/settings/parts/circle/apps/AppStreamLogoGrid.stories.svelte";
import * as appStreamLogoPicker from "$lib/components/ui/settings/parts/circle/apps/AppStreamLogoPicker.stories.svelte";
import * as appStreamUrlDialogs from "$lib/components/ui/settings/parts/circle/apps/AppStreamUrlDialogs.stories.svelte";
import * as circleSettingsApps from "$lib/components/ui/settings/parts/circle/apps/CircleSettingsApps.stories.svelte";
import * as createAppStreamDialog from "$lib/components/ui/settings/parts/circle/apps/CreateAppStreamDialog.stories.svelte";
import * as editAppStreamDialog from "$lib/components/ui/settings/parts/circle/apps/EditAppStreamDialog.stories.svelte";
import * as agentConnectionsList from "$lib/components/ui/settings/parts/connections/ConnectionsList.stories.svelte";
import * as integrationDirectoryRow from "$lib/components/ui/settings/parts/integrations/IntegrationDirectoryRow.stories.svelte";
import * as integrationNotice from "$lib/components/ui/settings/parts/organisation/integrations/IntegrationNotice.stories.svelte";
import * as installedAppAccess from "$lib/components/ui/settings/parts/organisation/integrations/installedApps/InstalledAppAccess.stories.svelte";
import * as installedAppPage from "$lib/components/ui/settings/parts/organisation/integrations/installedApps/InstalledAppPage.stories.svelte";
import * as installedAppsSection from "$lib/components/ui/settings/parts/organisation/integrations/installedApps/InstalledAppsSection.stories.svelte";
import * as uninstallAppDialog from "$lib/components/ui/settings/parts/organisation/integrations/installedApps/UninstallAppDialog.stories.svelte";
import * as addMcpServerForm from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/AddMcpServerForm.stories.svelte";
import * as disconnectMcpServerDialog from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/DisconnectMcpServerDialog.stories.svelte";
import * as mcpServerHeader from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerHeader.stories.svelte";
import * as mcpServerPage from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerPage.stories.svelte";
import * as mcpServerSettings from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerSettings.stories.svelte";
import * as mcpServersSection from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServersSection.stories.svelte";
import * as mcpServerTools from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerTools.stories.svelte";
import * as mcpToolRow from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpToolRow.stories.svelte";
import * as removeMcpServerDialog from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/RemoveMcpServerDialog.stories.svelte";
import * as publicLinksList from "$lib/components/ui/settings/parts/publicLinks/PublicLinksList.stories.svelte";
import * as workspacePublicLinks from "$lib/components/ui/settings/parts/publicLinks/WorkspacePublicLinks.stories.svelte";
import * as orgPicker from "$lib/components/ui/sidebar/OrgPickerHeader.stories.svelte";
import * as externalCollapsible from "$lib/components/ui/sidebar/teams/ExternalCollapsible.stories.svelte";
import { composeModules } from "./portableStoriesHelpers";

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
  agentsAllPage,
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
  circleTopbar,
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
  shareLinkDialog,
  publicLinkDialog,
  publicLinkChip,
  decisionBlockView,
  publicLinksList,
  workspacePublicLinks,
  onTheRecordCard,
  recordTrimHandle,
  callStage,
  callPipView,
  avatarWrapper,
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
  importOriginLine,
  chatArchivePage,
  announcePanel,
  partnerInvites,
  partnersPanel,
  partnerChannelRow,
  partnerLogo,
  circlesCreationFailed,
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
  chatImportHomeCard,
  peoplePanel,
  peopleToolbar,
  personRow,
  chatImportSettingsEntry,
  exportDropZone,
  exportPartRow,
  slackWizardProgress,
  chatArchiveEntry,
  chatArchiveHeaderEntry,
  chatImportFlows,
  brandGlyphs,
  discordAnnouncePanel,
  discordConnectPanel,
  discordExportGuide,
  discordScopeList,
  discordSnapshotWorking,
  discordPeoplePanel,
  discordPersonRow,
  discordJoinLink,
  personEmailDialog,
  discordImportFlows,
  discordWizard,
  discordWizardProgress,
  chatImportSetupSection,
  discordJoinPage,
  sourcePicker,
  addPeopleDialog,
  joinLinkPanel,
  detectedIntegrations,
  archivesPanel,
  chatImportsSettings,
  exportPanel,
  importsPanel,
  latestImportPanel,
  latestImportStatus,
  pastImportsPanel,
  onboardingFlows,
  connectionsPage,
  connectDialog,
  disconnectDialog,
  peerRow,
  readOnlyLinkSection,
  connectedChip,
  connectedReadOnlyBanner,
  connectedWelcomeBanner,
  connectReconnectBanner,
  agentMemoryScopeNote,
  internalReplyMarker,
  createNewPostReplyActions,
  replyMeta,
  newReplyChip,
  externalCollapsible,
  reintersectJoin,
  channelPicker,
  channelPickerDone,
  conversionStart,
  appBuilderToolStep,
  appPreviewCard,
  appPublishRequestCard,
  toolApprovalCard,
  mcpConnectionCard,
  actionResult,
  insertedBlock,
  integrationToolStep,
  mcpInputCard,
  pendingIntegrationRequests,
  appLogo,
  integrationMessageActionItems,
  integrationPropsDialog,
  integrationBlockNotification,
  appObjectRow,
  appDeliveries,
  appDomains,
  appEnvironment,
  appGeneral,
  appInstalls,
  appManifest,
  appOverview,
  appParts,
  appRuntimeLogs,
  appVersions,
  developerApps,
  installedAppAccess,
  installedAppPage,
  installedAppsSection,
  uninstallAppDialog,
  integrationDirectoryRow,
  integrationNotice,
  addMcpServerForm,
  disconnectMcpServerDialog,
  agentConnectionsList,
  mcpServerHeader,
  mcpServerPage,
  mcpServerSettings,
  mcpServersSection,
  mcpServerTools,
  mcpToolRow,
  removeMcpServerDialog,
};

const composed = composeModules(modules);
const cases = Object.entries(composed).flatMap(([group, stories]) =>
  Object.entries(stories).map(([name, story]) => ({ name: `${group}/${name}`, story })),
);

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

  it("counts each agent conversation filter in the menu and leaves Archived uncounted", async () => {
    const populated = composed.agentsAllPage.Dark;
    render(populated.Component, { props: populated.props });

    await fireEvent.click(await screen.findByRole("button", { name: "Filter: All" }));

    expect(await screen.findByRole("menuitemradio", { name: "Running 1" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "Failed 2" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "Shared by me 2" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "Archived" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "All" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    cleanup();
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

  it("keeps the phone circle header compact and moves calls into overflow", async ({
    onTestFinished,
  }) => {
    const mediaQuery = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query.includes("767"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    onTestFinished(() => mediaQuery.mockRestore());

    const story = composed.circleTopbar.PhoneDark;
    const { container } = render(story.Component, { props: story.props });
    await tick();

    expect(screen.getByRole("button", { name: "Slack · Connected" })).not.toBeNull();
    expect(container.querySelector("[data-circle-bookmarks-button]")).toBeNull();
    expect(screen.queryByRole("button", { name: m.calls_action_start() })).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.circles_actions_more() }));

    const drawer = await screen.findByRole("dialog", { name: m.circles_actions_label() });
    expect(within(drawer).getByRole("button", { name: m.calls_action_start() })).toBeEnabled();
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
    expect(add.getAttribute("href")).toBe("/settings/circle/product/webhooks?new=1");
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

    expect(await screen.findByText("Nothing from your app streams yet.")).not.toBeNull();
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

    expect(await screen.findByRole("dialog", { name: "New webhook" })).not.toBeNull();
    expect(screen.getByPlaceholderText("e.g. GitHub")).not.toBeNull();
    expect(screen.queryByRole("radio", { name: /Generic/ })).toBeNull();
    expect(screen.queryByRole("switch", { name: /Remember/ })).toBeNull();
    expect(
      (screen.getByRole("button", { name: "Create webhook" }) as HTMLButtonElement).disabled,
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

  it("changes a role and removes a member through the composed existing-members story", async ({
    onTestFinished,
  }) => {
    const viewportHeight = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockReturnValue(240);
    onTestFinished(() => viewportHeight.mockRestore());

    const story = composed.existingMembers.Populated;
    render(story.Component, { props: story.props });
    await tick();

    const memberRow = screen
      .getAllByRole("listitem")
      .find((row) => row.textContent?.includes("Priya Shah"));
    if (!memberRow) throw new Error("Missing Priya Shah member row");

    const roleTrigger = within(memberRow).getByRole("combobox", { name: "Role for Priya Shah" });
    expect(roleTrigger.textContent).toContain("Member");
    await fireEvent.keyDown(roleTrigger, { key: "Enter" });
    expect(await screen.findByRole("option", { name: "Admin" })).not.toBeNull();
    await fireEvent.keyDown(roleTrigger, { key: "Home" });
    await fireEvent.keyDown(roleTrigger, { key: "Enter" });

    expect(roleTrigger.textContent).toContain("Admin");

    await fireEvent.click(within(memberRow).getByRole("button", { name: "Remove member" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.queryByText("Priya Shah")).toBeNull());
  });
});
