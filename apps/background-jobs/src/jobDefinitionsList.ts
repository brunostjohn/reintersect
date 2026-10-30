import { AddWaitlistContactToAttioAndLoopsDefinition } from "#jobDefinitions/addWaitlistContactToAttioAndLoops";
import { EmitAppConversationAgreedEventsDefinition } from "#jobDefinitions/agreements";
import { AnswerReplyQuestionDefinition } from "#jobDefinitions/answerReplyQuestion";
import { PruneAppDeliveryPayloadsDefinition } from "#jobDefinitions/appDeliveryPayloadRetention";
import { ApplyConnectorResourceSignalsDefinition } from "#jobDefinitions/applyConnectorResourceSignals";
import { ApplyConversationStatusEventDefinition } from "#jobDefinitions/applyConversationStatusEvent";
import { AssignStoryUnitsDefinition } from "#jobDefinitions/assignStoryUnits";
import { BackfillAgentMemoryDefinition } from "#jobDefinitions/backfillAgentMemory";
import { BackfillConnectorMemoriesDefinition } from "#jobDefinitions/backfillConnectorMemories";
import { BackfillPageRendersDefinition } from "#jobDefinitions/backfillPageRenders";
import { BackfillPostBindingsDefinition } from "#jobDefinitions/backfillPostBindings";
import { BackfillProvenanceResourcesDefinition } from "#jobDefinitions/backfillProvenanceResources";
import { BackfillVideoFileNodesDefinition } from "#jobDefinitions/backfillVideoFileNodes";
import { BackupHarnessSessionDefinition } from "#jobDefinitions/backupHarnessSession";
import { BindAgentMessageReferencesDefinition } from "#jobDefinitions/bindAgentMessageReferences";
import { BindChatMessageReferencesDefinition } from "#jobDefinitions/bindChatMessageReferences";
import { BindDirectMessageReferencesDefinition } from "#jobDefinitions/bindDirectMessageReferences";
import { BindPostLinksDefinition } from "#jobDefinitions/bindPostLinks";
import { BindPostResourcesDefinition } from "#jobDefinitions/bindPostResources";
import { CancelActivityRequestsDefinition } from "#jobDefinitions/cancelActivityRequests";
import { CaptionCustomEmojiDefinition } from "#jobDefinitions/captionCustomEmoji";
import { CaptureCodingReviewSnapshotDefinition } from "#jobDefinitions/captureCodingReviewSnapshot";
import { ChatImportAvatarsDefinition } from "#jobDefinitions/chatImportAvatars";
import { ChatImportBindReferencesDefinition } from "#jobDefinitions/chatImportBindReferences";
import { ChatImportClassifyReplyChainsDefinition } from "#jobDefinitions/chatImportClassifyReplyChains";
import { ChatImportCreateCirclesDefinition } from "#jobDefinitions/chatImportCreateCircles";
import { ChatImportDiscordCrawlChannelDefinition } from "#jobDefinitions/chatImportDiscordCrawlChannel";
import { ChatImportDiscordHistoryDefinition } from "#jobDefinitions/chatImportDiscordHistory";
import { ChatImportDiscordLeaveDefinition } from "#jobDefinitions/chatImportDiscordLeave";
import { ChatImportDiscordSnapshotDefinition } from "#jobDefinitions/chatImportDiscordSnapshot";
import { ChatImportExportInspectDefinition } from "#jobDefinitions/chatImportExportInspect";
import { ChatImportExtrasDefinition } from "#jobDefinitions/chatImportExtras";
import { ChatImportFilesDefinition } from "#jobDefinitions/chatImportFiles";
import { ChatImportFinalizeDefinition } from "#jobDefinitions/chatImportFinalize";
import { ChatImportHistoryPromisesDefinition } from "#jobDefinitions/chatImportHistoryPromises";
import { ChatImportMessagesDefinition } from "#jobDefinitions/chatImportMessages";
import { ChatImportProposeCirclesDefinition } from "#jobDefinitions/chatImportProposeCircles";
import { ChatImportScopeEmojiDefinition } from "#jobDefinitions/chatImportScopeEmoji";
import { ChatImportSlackMaterializeDmPairDefinition } from "#jobDefinitions/chatImportSlackMaterializeDmPair";
import { ChatImportSlackMaterializeDmsDefinition } from "#jobDefinitions/chatImportSlackMaterializeDms";
import { ChatImportSlackProbeActivityDefinition } from "#jobDefinitions/chatImportSlackProbeActivity";
import { ChatImportSlackSnapshotDefinition } from "#jobDefinitions/chatImportSlackSnapshot";
import { ChatImportStructureDefinition } from "#jobDefinitions/chatImportStructure";
import { ChatImportSuggestMemberMatchesDefinition } from "#jobDefinitions/chatImportSuggestMemberMatches";
import { ChatImportSweepDefinition } from "#jobDefinitions/chatImportSweep";
import { CheckPromiseDefinition } from "#jobDefinitions/checkPromise";
import { CheckPushReceiptsDefinition } from "#jobDefinitions/checkPushReceipts";
import { CheckStorySourceGatesDefinition } from "#jobDefinitions/checkStorySourceGates";
import { CircleAgentAmbientDefinition } from "#jobDefinitions/circleAgentAmbient";
import { CircleAgentCheckBackDefinition } from "#jobDefinitions/circleAgentCheckBack";
import { CircleAgentRoutineRunDefinition } from "#jobDefinitions/circleAgentRoutineRun";
import { CircleAgentRunReportDefinition } from "#jobDefinitions/circleAgentRunReport";
import { CircleAgentTurnDefinition } from "#jobDefinitions/circleAgentTurn";
import { CircleAgentUnpromptedTurnDefinition } from "#jobDefinitions/circleAgentUnpromptedTurn";
import { CircleAgentVideoWaitDefinition } from "#jobDefinitions/circleAgentVideoWait";
import { CircleAgentWatchFireDefinition } from "#jobDefinitions/circleAgentWatchFire";
import { CircleChatAgentMentionDefinition } from "#jobDefinitions/circleChatAgentMention";
import { CircleRunSteerDefinition } from "#jobDefinitions/circleRunSteer";
import {
  IntegrationBlockImageSweepDefinition,
  IntegrationBlockPendingSweepDefinition,
} from "#jobDefinitions/cleanup";
import { CloseAppAnswerStreamDefinition } from "#jobDefinitions/closeAppAnswerStream";
import { CompactConversationDefinition } from "#jobDefinitions/compactConversation";
import { ComposePostDecisionDefinition } from "#jobDefinitions/composePostDecision";
import { ConnectAdoptImportedActorsDefinition } from "#jobDefinitions/connectAdoptImportedActors";
import { ConnectCallMirrorNotifyDefinition } from "#jobDefinitions/connectCallMirrorNotify";
import { ConnectChatForgetPersonDefinition } from "#jobDefinitions/connectChatForgetPerson";
import { ConnectChatRosterReconcileDefinition } from "#jobDefinitions/connectChatRosterReconcile";
import { ConnectChatRosterSyncDefinition } from "#jobDefinitions/connectChatRosterSync";
import { ConnectConversionDiscordNoticeDefinition } from "#jobDefinitions/connectConversionDiscordNotice";
import { ConnectConversionSlackNoticeDefinition } from "#jobDefinitions/connectConversionSlackNotice";
import { ConnectConversionTransitionsDefinition } from "#jobDefinitions/connectConversionTransitions";
import { ConnectDiscordTitleDefinition } from "#jobDefinitions/connectDiscordTitle";
import { ConnectGoneSweepDefinition } from "#jobDefinitions/connectGoneSweep";
import { ConnectLapseRevokeDefinition } from "#jobDefinitions/connectLapseRevoke";
import {
  SyncConnectorToolCatalogDefinition,
  SyncMcpConnectorToolsDefinition,
} from "#jobDefinitions/connectorToolCatalog";
import { ConnectPauseOrganizationDefinition } from "#jobDefinitions/connectPauseOrganization";
import { ConnectPruneDefinition } from "#jobDefinitions/connectPrune";
import { ConnectResumeOrganizationDefinition } from "#jobDefinitions/connectResumeOrganization";
import { ConnectSlackTitleDefinition } from "#jobDefinitions/connectSlackTitle";
import { ConnectViewerSessionPruneDefinition } from "#jobDefinitions/connectViewerSessionPrune";
import { ConsolidateAgentMemoryDefinition } from "#jobDefinitions/consolidateAgentMemory";
import { ConsolidateCircleStructureDefinition } from "#jobDefinitions/consolidateCircleStructure";
import { EmitAppConversationEventsDefinition } from "#jobDefinitions/conversation";
import { EmitAppConversationUpdatedEventsDefinition } from "#jobDefinitions/conversationUpdates";
import { CrawlWebPageDefinition } from "#jobDefinitions/crawlWebPage";
import { CreateAISummaryAndNotifyDefinition } from "#jobDefinitions/createAISummaryAndNotify";
import { CreateCommentNotificationsDefinition } from "#jobDefinitions/createCommentNotifications";
import { DeletedFileCleanupDefinition } from "#jobDefinitions/deletedFileCleanup";
import { DeleteExpiredMessageBoardActivityDefinition } from "#jobDefinitions/deleteExpiredMessageBoardActivity";
import { DeleteExpiredNotificationsDefinition } from "#jobDefinitions/deleteExpiredNotifications";
import { DetectStoryThemesDefinition } from "#jobDefinitions/detectStoryThemes";
import { SendAppDeliveriesDisabledEmailDefinition } from "#jobDefinitions/disabledEmail";
import { DistillStoriesDefinition } from "#jobDefinitions/distillStories";
import { DistillStoryDefinition } from "#jobDefinitions/distillStory";
import { DmAgentTurnDefinition } from "#jobDefinitions/dmAgentTurn";
import { DmAgentVideoWaitDefinition } from "#jobDefinitions/dmAgentVideoWait";
import { DrainQueuedMessagesDefinition } from "#jobDefinitions/drainQueuedMessages";
import { DropAbandonedStagedMessagesDefinition } from "#jobDefinitions/dropAbandonedStagedMessages";
import { EndCallAtCapDefinition } from "#jobDefinitions/endCallAtCap";
import { ExpireStuckAppInvocationsDefinition } from "#jobDefinitions/expireStuckAppInvocations";
import { ExportStructuringTrainingDataDefinition } from "#jobDefinitions/exportStructuringTrainingData";
import { ExtractCallMemoriesDefinition } from "#jobDefinitions/extractCallMemories";
import { ExtractCallPromisesDefinition } from "#jobDefinitions/extractCallPromises";
import { ExtractCircleChatPromisesDefinition } from "#jobDefinitions/extractCircleChatPromises";
import { ExtractCircleChatSmalltalkMemoryDefinition } from "#jobDefinitions/extractCircleChatSmalltalkMemory";
import { ExtractCodingSessionMemoriesDefinition } from "#jobDefinitions/extractCodingSessionMemories";
import { ExtractConnectorMemoriesDefinition } from "#jobDefinitions/extractConnectorMemories";
import { ExtractConversationMemoriesDefinition } from "#jobDefinitions/extractConversationMemories";
import { ExtractPostDecisionDefinition } from "#jobDefinitions/extractPostDecision";
import { ExtractPostMemoriesDefinition } from "#jobDefinitions/extractPostMemories";
import { FetchVideoTranscriptDefinition } from "#jobDefinitions/fetchVideoTranscript";
import { EmitAppMessageFiledEventsDefinition } from "#jobDefinitions/filing";
import { FinalizeCallDefinition } from "#jobDefinitions/finalizeCall";
import { FindConversationOverlapDefinition } from "#jobDefinitions/findConversationOverlap";
import { FindStoryThreadDefinition } from "#jobDefinitions/findStoryThread";
import { FlushConversationLoopChangesDefinition } from "#jobDefinitions/flushConversationLoopChanges";
import { FoldChatImportChannelDefinition } from "#jobDefinitions/foldChatImportChannel";
import { FollowUpMeetingStepsDefinition } from "#jobDefinitions/followUpMeetingSteps";
import { ForceReleaseStuckGenerationsDefinition } from "#jobDefinitions/forceReleaseStuckGenerations";
import { ForgetRemovedMemberVoiceDefinition } from "#jobDefinitions/forgetRemovedMemberVoice";
import { ForgetVoiceDefinition } from "#jobDefinitions/forgetVoice";
import { GatherPostDecisionDefinition } from "#jobDefinitions/gatherPostDecision";
import { GcVoiceprintsDefinition } from "#jobDefinitions/gcVoiceprints";
import { GenerateActivitySummaryDefinition } from "#jobDefinitions/generateActivitySummary";
import { GenerateHomeBriefDefinition } from "#jobDefinitions/generateHomeBrief";
import { IngestVideoToMuxDefinition } from "#jobDefinitions/ingestVideoToMux";
import { KillCodingTerminalSessionDefinition } from "#jobDefinitions/killCodingTerminalSession";
import { LearnAnswerStyleDefinition } from "#jobDefinitions/learnAnswerStyle";
import { LearnLabeledVoiceDefinition } from "#jobDefinitions/learnLabeledVoice";
import { ListenCallDefinition } from "#jobDefinitions/listenCall";
import {
  McpToolSnapshotDefinition,
  McpToolSnapshotSweepDefinition,
} from "#jobDefinitions/mcpToolSnapshot";
import { IndexChatArchiveDefinition } from "#jobDefinitions/meilisearch/indexChatArchive";
import { IndexChatImportConversationsDefinition } from "#jobDefinitions/meilisearch/indexChatImportConversations";
import { ReindexAgentConversationsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAgentConversationsInMeilisearch";
import { ReindexAgentMessagesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAgentMessagesInMeilisearch";
import { ReindexAppObjectsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAppObjectsInMeilisearch";
import { ReindexAssetsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAssetsInMeilisearch";
import { ReindexCallsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexCallsInMeilisearch";
import { ReindexCirclesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexCirclesInMeilisearch";
import { ReindexCommentsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexCommentsInMeilisearch";
import { ReindexDecisionsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexDecisionsInMeilisearch";
import { ReindexDirectMessagesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexDirectMessagesInMeilisearch";
import { ReindexEntitiesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexEntitiesInMeilisearch";
import { ReindexImportedMessagesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexImportedMessagesInMeilisearch";
import { ReindexLinksInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexLinksInMeilisearch";
import { ReindexMembersInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexMembersInMeilisearch";
import { ReindexMemoriesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexMemoriesInMeilisearch";
import { ReindexPostsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexPostsInMeilisearch";
import { ReindexStoriesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexStoriesInMeilisearch";
import { RemoveAppInstallObjectsFromMeilisearchDefinition } from "#jobDefinitions/meilisearch/removeAppInstallObjectsFromMeilisearch";
import { SyncAgentConversationMessagesToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncAgentConversationMessagesToMeilisearch";
import { SyncAppObjectToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncAppObjectToMeilisearch";
import { SyncAssetToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncAssetToMeilisearch";
import { SyncCallMirrorToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncCallMirrorToMeilisearch";
import { SyncCallTranscriptToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncCallTranscriptToMeilisearch";
import { SyncCircleToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncCircleToMeilisearch";
import { SyncCommentToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncCommentToMeilisearch";
import { SyncConversationAssetsToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncConversationAssetsToMeilisearch";
import { SyncDirectMessageToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncDirectMessageToMeilisearch";
import { SyncLinkToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncLinkToMeilisearch";
import { SyncMemoriesToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncMemoriesToMeilisearch";
import { SyncMemoryToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncMemoryToMeilisearch";
import { SyncPostDecisionToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncPostDecisionToMeilisearch";
import { SyncPostToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncPostToMeilisearch";
import { SyncStoryToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncStoryToMeilisearch";
import { SyncUserMembersToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncUserMembersToMeilisearch";
import { MemoryClarificationDefinition } from "#jobDefinitions/memoryClarification";
import { MergePersonsDefinition } from "#jobDefinitions/mergePersons";
import { MergeStoriesDefinition } from "#jobDefinitions/mergeStories";
import { MirrorCallMemoryDefinition } from "#jobDefinitions/mirrorCallMemory";
import { MirrorDecisionMemoryDefinition } from "#jobDefinitions/mirrorDecisionMemory";
import { MoveHostedRepositoryToGithubDefinition } from "#jobDefinitions/moveHostedRepositoryToGithub";
import { NarrowSourceMemoriesDefinition } from "#jobDefinitions/narrowSourceMemories";
import { NarrowStoryBlocksDefinition } from "#jobDefinitions/narrowStoryBlocks";
import { NotifyConversationStatusChangeDefinition } from "#jobDefinitions/notifyConversationStatusChange";
import { OnboardUserInMarketingDefinition } from "#jobDefinitions/onboardUserInMarketing";
import { OpenAgentInitiatedConversationDefinition } from "#jobDefinitions/openAgentInitiatedConversation";
import { PendingFileCleanupDefinition } from "#jobDefinitions/pendingFileCleanup";
import { PollGranolaNotesDefinition } from "#jobDefinitions/pollGranolaNotes";
import { PostWaitlistStreamEventDefinition } from "#jobDefinitions/postWaitlistStreamEvent";
import { ProcessPollClosuresDefinition } from "#jobDefinitions/processPollClosures";
import { PromoteChatImportThreadsDefinition } from "#jobDefinitions/promoteChatImportThreads";
import { ProposeCircleStatusesDefinition } from "#jobDefinitions/proposeCircleStatuses";
import { PurgeCallRecapDefinition } from "#jobDefinitions/purgeCallRecap";
import { PurgeStoryEvidenceDefinition } from "#jobDefinitions/purgeStoryEvidence";
import { QueuePushNotificationDismissalsDefinition } from "#jobDefinitions/queuePushNotificationDismissals";
import { ReattributeVoiceSessionDefinition } from "#jobDefinitions/reattributeVoiceSession";
import { RecomputeTopCommentersDefinition } from "#jobDefinitions/recomputeTopCommenters";
import { ReconcileCallsDefinition } from "#jobDefinitions/reconcileCalls";
import { ReconcileDeactivatedMemberOwnershipDefinition } from "#jobDefinitions/reconcileDeactivatedMemberOwnership";
import { ReconcileImageTransformsDefinition } from "#jobDefinitions/reconcileImageTransforms";
import { ReconcileVideoAssetsDefinition } from "#jobDefinitions/reconcileVideoAssets";
import { RecordAppMemoryDefinition } from "#jobDefinitions/recordAppMemory";
import { RecordStoryEditDefinition } from "#jobDefinitions/recordStoryEdit";
import { RecordStoryMemoryDefinition } from "#jobDefinitions/recordStoryMemory";
import { RecordTrialStatusInMarketingDefinition } from "#jobDefinitions/recordTrialStatusInMarketing";
import { RecordUserAcceptedInviteInMarketingDefinition } from "#jobDefinitions/recordUserAcceptedInviteInMarketing";
import { RecordUserActivationInMarketingDefinition } from "#jobDefinitions/recordUserActivationInMarketing";
import { RecordUserConvertedInMarketingDefinition } from "#jobDefinitions/recordUserConvertedInMarketing";
import { RecordUserCreatedWorkspaceInMarketingDefinition } from "#jobDefinitions/recordUserCreatedWorkspaceInMarketing";
import { RecordUserSignupInMarketingDefinition } from "#jobDefinitions/recordUserSignupInMarketing";
import { RecoverBackfillsDefinition } from "#jobDefinitions/recoverBackfills";
import { ReExtractEditedMessageDefinition } from "#jobDefinitions/reExtractEditedMessage";
import { RefilterStoryBriefsDefinition } from "#jobDefinitions/refilterStoryBriefs";
import { RefineCallSpeakersDefinition } from "#jobDefinitions/refineCallSpeakers";
import { RefreshConversationCardDefinition } from "#jobDefinitions/refreshConversationCard";
import { RefreshIntegrationTokensDefinition } from "#jobDefinitions/refreshIntegrationTokens";
import { RefreshMemoryProfileDefinition } from "#jobDefinitions/refreshMemoryProfile";
import { RefreshReferenceContextsDefinition } from "#jobDefinitions/refreshReferenceContexts";
import { RefreshVoiceMemoSummaryDefinition } from "#jobDefinitions/refreshVoiceMemoSummary";
import { RegateStorySourcesDefinition } from "#jobDefinitions/regateStorySources";
import { ReinforceMemoriesDefinition } from "#jobDefinitions/reinforceMemories";
import { RelayCallDoItDefinition } from "#jobDefinitions/relayCallDoIt";
import { RemoveCircleMemberNotificationsDefinition } from "#jobDefinitions/removeCircleMemberNotifications";
import { RemoveCommentSubtreeArtifactsDefinition } from "#jobDefinitions/removeCommentSubtreeArtifacts";
import { RemoveNotificationsDefinition } from "#jobDefinitions/removeNotifications";
import { RemovePostDecisionNotificationsDefinition } from "#jobDefinitions/removePostDecisionNotifications";
import { RemoveWorkspaceMemberNotificationsDefinition } from "#jobDefinitions/removeWorkspaceMemberNotifications";
import { ResolveConnectorResourcesDefinition } from "#jobDefinitions/resolveConnectorResources";
import { ResumeLimitedAgentTurnDefinition } from "#jobDefinitions/resumeLimitedAgentTurn";
import { ResumeMcpConnectionDefinition } from "#jobDefinitions/resumeMcpConnection";
import { ResyncAppAnswerMirrorDefinition } from "#jobDefinitions/resyncAppAnswerMirror";
import { RetractMemoriesDefinition } from "#jobDefinitions/retractMemories";
import { RevalidatePublicLinksDefinition } from "#jobDefinitions/revalidatePublicLinks";
import { RevalidatePublicRecapsDefinition } from "#jobDefinitions/revalidatePublicRecaps";
import { RevokePersonalCommandEnvironmentsDefinition } from "#jobDefinitions/revokePersonalCommandEnvironments";
import { RevokeWorkspacePublicLinksDefinition } from "#jobDefinitions/revokeWorkspacePublicLinks";
import { RunBackfillDefinition } from "#jobDefinitions/runBackfill";
import { RunGenerationDefinition } from "#jobDefinitions/runGeneration";
import { RunRepositorySetupDefinition } from "#jobDefinitions/runRepositorySetup";
import { RunStoryAgentRequestDefinition } from "#jobDefinitions/runStoryAgentRequest";
import { SaveCodingCachesDefinition } from "#jobDefinitions/saveCodingCaches";
import { ScanAgentInitiationsDefinition } from "#jobDefinitions/scanAgentInitiations";
import { ScanOverdueCounterpartPromisesDefinition } from "#jobDefinitions/scanOverdueCounterpartPromises";
import { ScanOverdueExternalPromisesDefinition } from "#jobDefinitions/scanOverdueExternalPromises";
import { ScoreNotificationRelevanceDefinition } from "#jobDefinitions/scoreNotificationRelevance";
import { ScoreProactiveOutcomesDefinition } from "#jobDefinitions/scoreProactiveOutcomes";
import { SeedChatImportMemoryDefinition } from "#jobDefinitions/seedChatImportMemory";
import { SendCallInviteEmailDefinition } from "#jobDefinitions/sendCallInviteEmail";
import { SendCallRecapEmailDefinition } from "#jobDefinitions/sendCallRecapEmail";
import { SendCallReminderDefinition } from "#jobDefinitions/sendCallReminder";
import { SendMagicLinkEmailDefinition } from "#jobDefinitions/sendMagicLinkEmail";
import { SendOrgInviteEmailDefinition } from "#jobDefinitions/sendOrgInviteEmail";
import { SendVerificationOTPDefinition } from "#jobDefinitions/sendVerificationOTP";
import { SendYoureInEmailDefinition } from "#jobDefinitions/sendYoureInEmail";
import { SettleDmCallDefinition } from "#jobDefinitions/settleDmCall";
import { StopCodingSandboxDefinition } from "#jobDefinitions/stopCodingSandbox";
import { StructureCallTopicsDefinition } from "#jobDefinitions/structureCallTopics";
import { StructureChatBatchDefinition } from "#jobDefinitions/structureChatBatch";
import { StructureChatPlaceDefinition } from "#jobDefinitions/structureChatPlace";
import { StructureChatRecheckDefinition } from "#jobDefinitions/structureChatRecheck";
import { StructureDmPairDefinition } from "#jobDefinitions/structureDmPair";
import { StructureVoiceMemoTopicsDefinition } from "#jobDefinitions/structureVoiceMemoTopics";
import { SummarizeCallDefinition } from "#jobDefinitions/summarizeCall";
import { SummarizeDocumentDefinition } from "#jobDefinitions/summarizeDocument";
import { SummarizeImportedPostDefinition } from "#jobDefinitions/summarizeImportedPost";
import { SummarizeWebPageDefinition } from "#jobDefinitions/summarizeWebPage";
import { SweepActivityDefinition } from "#jobDefinitions/sweepActivity";
import { SweepChatStructuringDefinition } from "#jobDefinitions/sweepChatStructuring";
import { SweepCircleAgentNotesDefinition } from "#jobDefinitions/sweepCircleAgentNotes";
import { SweepCircleAgentRoutinesDefinition } from "#jobDefinitions/sweepCircleAgentRoutines";
import { SweepCircleAgentWatchesDefinition } from "#jobDefinitions/sweepCircleAgentWatches";
import { SweepDmExtrasDefinition } from "#jobDefinitions/sweepDmExtras";
import { SweepExpiredCodingSandboxesDefinition } from "#jobDefinitions/sweepExpiredCodingSandboxes";
import { SweepHostedRepositoriesDefinition } from "#jobDefinitions/sweepHostedRepositories";
import { SweepModelLimitSchedulesDefinition } from "#jobDefinitions/sweepModelLimitSchedules";
import { SweepPendingTaskContinuationsDefinition } from "#jobDefinitions/sweepPendingTaskContinuations";
import { SweepPendingVoiceMemosDefinition } from "#jobDefinitions/sweepPendingVoiceMemos";
import { SweepRepositoryMemoryAvailabilityDefinition } from "#jobDefinitions/sweepRepositoryMemoryAvailability";
import { SweepStaleGenerationsDefinition } from "#jobDefinitions/sweepStaleGenerations";
import { SweepStaleQueuedMessagesDefinition } from "#jobDefinitions/sweepStaleQueuedMessages";
import { SweepStoryCitationsDefinition } from "#jobDefinitions/sweepStoryCitations";
import { SweepStoryUnitsDefinition } from "#jobDefinitions/sweepStoryUnits";
import { SweepWorkspaceModelPoolsDefinition } from "#jobDefinitions/sweepWorkspaceModelPools";
import { SyncConnectorResourceDefinition } from "#jobDefinitions/syncConnectorResource";
import { SyncOrganizationSubscriptionSeatsDefinition } from "#jobDefinitions/syncOrganizationSubscriptionSeats";
import { SyncOrgMarketingPropertiesDefinition } from "#jobDefinitions/syncOrgMarketingProperties";
import { TeardownCodingSandboxDefinition } from "#jobDefinitions/teardownCodingSandbox";
import { TranscribeVoiceMemoDefinition } from "#jobDefinitions/transcribeVoiceMemo";
import { TransformImageDefinition } from "#jobDefinitions/transformImage";
import { VerifyAppDomainDefinition } from "#jobDefinitions/verifyAppDomain";
import { VerifyProactiveCandidateDefinition } from "#jobDefinitions/verifyProactiveCandidate";
import { WakeCodingSandboxDefinition } from "#jobDefinitions/wakeCodingSandbox";
import { WarmModelAccountDefinition } from "#jobDefinitions/warmModelAccount";
import { WatchCodingCommandDefinition } from "#jobDefinitions/watchCodingCommand";
import { WatchConnectionDefinition } from "#jobDefinitions/watchConnection";
import { WriteBackConnectorContextDefinition } from "#jobDefinitions/writeBackConnectorContext";
import { WriteCallDebriefDefinition } from "#jobDefinitions/writeCallDebrief";
import { WriteReferenceContextDefinition } from "#jobDefinitions/writeReferenceContext";
import { WriteStoryDefinition } from "#jobDefinitions/writeStory";
import { WriteStoryBriefDefinition } from "#jobDefinitions/writeStoryBrief";

export const jobDefinitions = [
  AddWaitlistContactToAttioAndLoopsDefinition,
  AnswerReplyQuestionDefinition,
  ApplyConnectorResourceSignalsDefinition,
  ApplyConversationStatusEventDefinition,
  BackfillAgentMemoryDefinition,
  BackfillConnectorMemoriesDefinition,
  BackfillPageRendersDefinition,
  BackfillPostBindingsDefinition,
  BackfillProvenanceResourcesDefinition,
  BackfillVideoFileNodesDefinition,
  BackupHarnessSessionDefinition,
  BindAgentMessageReferencesDefinition,
  BindChatMessageReferencesDefinition,
  BindDirectMessageReferencesDefinition,
  BindPostLinksDefinition,
  BindPostResourcesDefinition,
  CaptionCustomEmojiDefinition,
  CaptureCodingReviewSnapshotDefinition,
  ChatImportAvatarsDefinition,
  ChatImportBindReferencesDefinition,
  ChatImportClassifyReplyChainsDefinition,
  ChatImportCreateCirclesDefinition,
  ChatImportDiscordCrawlChannelDefinition,
  ChatImportDiscordHistoryDefinition,
  ChatImportDiscordLeaveDefinition,
  ChatImportDiscordSnapshotDefinition,
  ChatImportExportInspectDefinition,
  ChatImportExtrasDefinition,
  ChatImportFilesDefinition,
  ChatImportFinalizeDefinition,
  ChatImportHistoryPromisesDefinition,
  ChatImportMessagesDefinition,
  ChatImportProposeCirclesDefinition,
  ChatImportScopeEmojiDefinition,
  ChatImportSlackMaterializeDmPairDefinition,
  ChatImportSlackMaterializeDmsDefinition,
  ChatImportSlackProbeActivityDefinition,
  ChatImportSlackSnapshotDefinition,
  ChatImportStructureDefinition,
  ChatImportSuggestMemberMatchesDefinition,
  ChatImportSweepDefinition,
  CheckPromiseDefinition,
  CheckPushReceiptsDefinition,
  CircleAgentCheckBackDefinition,
  CircleAgentTurnDefinition,
  CircleChatAgentMentionDefinition,
  CloseAppAnswerStreamDefinition,
  CompactConversationDefinition,
  ComposePostDecisionDefinition,
  ConnectAdoptImportedActorsDefinition,
  ConnectCallMirrorNotifyDefinition,
  ConnectChatForgetPersonDefinition,
  ConnectChatRosterReconcileDefinition,
  ConnectChatRosterSyncDefinition,
  ConnectConversionDiscordNoticeDefinition,
  ConnectConversionSlackNoticeDefinition,
  ConnectConversionTransitionsDefinition,
  ConnectDiscordTitleDefinition,
  ConnectGoneSweepDefinition,
  ConnectLapseRevokeDefinition,
  ConnectPauseOrganizationDefinition,
  ConnectPruneDefinition,
  ConnectResumeOrganizationDefinition,
  ConnectSlackTitleDefinition,
  ConnectViewerSessionPruneDefinition,
  ConsolidateAgentMemoryDefinition,
  ConsolidateCircleStructureDefinition,
  CrawlWebPageDefinition,
  CreateAISummaryAndNotifyDefinition,
  CreateCommentNotificationsDefinition,
  DeleteExpiredMessageBoardActivityDefinition,
  DeleteExpiredNotificationsDefinition,
  DeletedFileCleanupDefinition,
  DmAgentTurnDefinition,
  DrainQueuedMessagesDefinition,
  DropAbandonedStagedMessagesDefinition,
  EmitAppConversationAgreedEventsDefinition,
  EmitAppConversationEventsDefinition,
  EmitAppConversationUpdatedEventsDefinition,
  EmitAppMessageFiledEventsDefinition,
  EndCallAtCapDefinition,
  ExpireStuckAppInvocationsDefinition,
  ExportStructuringTrainingDataDefinition,
  ExtractCallMemoriesDefinition,
  ExtractCallPromisesDefinition,
  ExtractCircleChatPromisesDefinition,
  ExtractCircleChatSmalltalkMemoryDefinition,
  ExtractCodingSessionMemoriesDefinition,
  ExtractConnectorMemoriesDefinition,
  ExtractConversationMemoriesDefinition,
  ExtractPostDecisionDefinition,
  ExtractPostMemoriesDefinition,
  FetchVideoTranscriptDefinition,
  FinalizeCallDefinition,
  FlushConversationLoopChangesDefinition,
  FoldChatImportChannelDefinition,
  FollowUpMeetingStepsDefinition,
  ForceReleaseStuckGenerationsDefinition,
  ForgetRemovedMemberVoiceDefinition,
  ForgetVoiceDefinition,
  GatherPostDecisionDefinition,
  GcVoiceprintsDefinition,
  GenerateHomeBriefDefinition,
  IndexChatArchiveDefinition,
  IndexChatImportConversationsDefinition,
  IngestVideoToMuxDefinition,
  IntegrationBlockImageSweepDefinition,
  IntegrationBlockPendingSweepDefinition,
  KillCodingTerminalSessionDefinition,
  LearnAnswerStyleDefinition,
  LearnLabeledVoiceDefinition,
  ListenCallDefinition,
  McpToolSnapshotDefinition,
  McpToolSnapshotSweepDefinition,
  MemoryClarificationDefinition,
  MergePersonsDefinition,
  MirrorCallMemoryDefinition,
  MirrorDecisionMemoryDefinition,
  MoveHostedRepositoryToGithubDefinition,
  NarrowSourceMemoriesDefinition,
  NotifyConversationStatusChangeDefinition,
  OnboardUserInMarketingDefinition,
  OpenAgentInitiatedConversationDefinition,
  PendingFileCleanupDefinition,
  PollGranolaNotesDefinition,
  PostWaitlistStreamEventDefinition,
  ProcessPollClosuresDefinition,
  PromoteChatImportThreadsDefinition,
  ProposeCircleStatusesDefinition,
  PruneAppDeliveryPayloadsDefinition,
  PurgeCallRecapDefinition,
  QueuePushNotificationDismissalsDefinition,
  ReExtractEditedMessageDefinition,
  ReattributeVoiceSessionDefinition,
  RefreshVoiceMemoSummaryDefinition,
  RecomputeTopCommentersDefinition,
  ReconcileCallsDefinition,
  ReconcileDeactivatedMemberOwnershipDefinition,
  ReconcileImageTransformsDefinition,
  ReconcileVideoAssetsDefinition,
  RecordAppMemoryDefinition,
  RecordTrialStatusInMarketingDefinition,
  RecordUserAcceptedInviteInMarketingDefinition,
  RecordUserActivationInMarketingDefinition,
  RecordUserConvertedInMarketingDefinition,
  RecordUserCreatedWorkspaceInMarketingDefinition,
  RecordUserSignupInMarketingDefinition,
  RecoverBackfillsDefinition,
  RefineCallSpeakersDefinition,
  RefreshConversationCardDefinition,
  RefreshIntegrationTokensDefinition,
  RefreshMemoryProfileDefinition,
  RefreshReferenceContextsDefinition,
  ReindexAgentConversationsInMeilisearchDefinition,
  ReindexAgentMessagesInMeilisearchDefinition,
  ReindexAppObjectsInMeilisearchDefinition,
  ReindexAssetsInMeilisearchDefinition,
  ReindexCallsInMeilisearchDefinition,
  ReindexCirclesInMeilisearchDefinition,
  ReindexCommentsInMeilisearchDefinition,
  ReindexDecisionsInMeilisearchDefinition,
  ReindexDirectMessagesInMeilisearchDefinition,
  ReindexEntitiesInMeilisearchDefinition,
  ReindexImportedMessagesInMeilisearchDefinition,
  ReindexLinksInMeilisearchDefinition,
  ReindexMembersInMeilisearchDefinition,
  ReindexMemoriesInMeilisearchDefinition,
  ReindexPostsInMeilisearchDefinition,
  ReindexStoriesInMeilisearchDefinition,
  ReinforceMemoriesDefinition,
  RelayCallDoItDefinition,
  RemoveAppInstallObjectsFromMeilisearchDefinition,
  RemoveCircleMemberNotificationsDefinition,
  RemoveCommentSubtreeArtifactsDefinition,
  RemoveNotificationsDefinition,
  CancelActivityRequestsDefinition,
  RemovePostDecisionNotificationsDefinition,
  RemoveWorkspaceMemberNotificationsDefinition,
  ResolveConnectorResourcesDefinition,
  ResumeLimitedAgentTurnDefinition,
  ResumeMcpConnectionDefinition,
  ResyncAppAnswerMirrorDefinition,
  RetractMemoriesDefinition,
  RevalidatePublicLinksDefinition,
  RevalidatePublicRecapsDefinition,
  RevokePersonalCommandEnvironmentsDefinition,
  RevokeWorkspacePublicLinksDefinition,
  RunBackfillDefinition,
  RunGenerationDefinition,
  RunRepositorySetupDefinition,
  SaveCodingCachesDefinition,
  ScanAgentInitiationsDefinition,
  ScanOverdueCounterpartPromisesDefinition,
  ScanOverdueExternalPromisesDefinition,
  ScoreNotificationRelevanceDefinition,
  SeedChatImportMemoryDefinition,
  SendAppDeliveriesDisabledEmailDefinition,
  SendCallInviteEmailDefinition,
  SendCallRecapEmailDefinition,
  SendCallReminderDefinition,
  SendMagicLinkEmailDefinition,
  SendOrgInviteEmailDefinition,
  SendVerificationOTPDefinition,
  SendYoureInEmailDefinition,
  SettleDmCallDefinition,
  StopCodingSandboxDefinition,
  StructureCallTopicsDefinition,
  StructureChatBatchDefinition,
  StructureChatPlaceDefinition,
  StructureChatRecheckDefinition,
  StructureDmPairDefinition,
  StructureVoiceMemoTopicsDefinition,
  SummarizeCallDefinition,
  SummarizeDocumentDefinition,
  SummarizeImportedPostDefinition,
  SummarizeWebPageDefinition,
  SweepActivityDefinition,
  GenerateActivitySummaryDefinition,
  SweepChatStructuringDefinition,
  SweepDmExtrasDefinition,
  SweepExpiredCodingSandboxesDefinition,
  SweepHostedRepositoriesDefinition,
  SweepModelLimitSchedulesDefinition,
  SweepPendingTaskContinuationsDefinition,
  SweepPendingVoiceMemosDefinition,
  SweepRepositoryMemoryAvailabilityDefinition,
  SweepStaleGenerationsDefinition,
  SweepStaleQueuedMessagesDefinition,
  SyncAgentConversationMessagesToMeilisearchDefinition,
  SyncAppObjectToMeilisearchDefinition,
  SyncAssetToMeilisearchDefinition,
  SyncCallMirrorToMeilisearchDefinition,
  SyncCallTranscriptToMeilisearchDefinition,
  SyncCircleToMeilisearchDefinition,
  SyncCommentToMeilisearchDefinition,
  SyncConnectorResourceDefinition,
  SyncConnectorToolCatalogDefinition,
  SyncConversationAssetsToMeilisearchDefinition,
  SyncDirectMessageToMeilisearchDefinition,
  SyncLinkToMeilisearchDefinition,
  SyncMcpConnectorToolsDefinition,
  SyncMemoriesToMeilisearchDefinition,
  SyncMemoryToMeilisearchDefinition,
  SyncOrgMarketingPropertiesDefinition,
  SyncOrganizationSubscriptionSeatsDefinition,
  SyncPostDecisionToMeilisearchDefinition,
  SyncPostToMeilisearchDefinition,
  SyncStoryToMeilisearchDefinition,
  SyncUserMembersToMeilisearchDefinition,
  TeardownCodingSandboxDefinition,
  TranscribeVoiceMemoDefinition,
  TransformImageDefinition,
  VerifyAppDomainDefinition,
  VerifyProactiveCandidateDefinition,
  WakeCodingSandboxDefinition,
  WarmModelAccountDefinition,
  WatchCodingCommandDefinition,
  WatchConnectionDefinition,
  WriteBackConnectorContextDefinition,
  WriteCallDebriefDefinition,
  WriteReferenceContextDefinition,
  SweepCircleAgentRoutinesDefinition,
  CircleAgentRoutineRunDefinition,
  SweepCircleAgentWatchesDefinition,
  CircleAgentWatchFireDefinition,
  SweepCircleAgentNotesDefinition,
  SweepWorkspaceModelPoolsDefinition,
  CircleAgentVideoWaitDefinition,
  DmAgentVideoWaitDefinition,
  CircleAgentUnpromptedTurnDefinition,
  ScoreProactiveOutcomesDefinition,
  CircleAgentAmbientDefinition,
  FindConversationOverlapDefinition,
  CircleAgentRunReportDefinition,
  CircleRunSteerDefinition,
  SweepStoryUnitsDefinition,
  AssignStoryUnitsDefinition,
  DetectStoryThemesDefinition,
  WriteStoryDefinition,
  WriteStoryBriefDefinition,
  PurgeStoryEvidenceDefinition,
  RunStoryAgentRequestDefinition,
  RecordStoryEditDefinition,
  NarrowStoryBlocksDefinition,
  RecordStoryMemoryDefinition,
  MergeStoriesDefinition,
  SweepStoryCitationsDefinition,
  RegateStorySourcesDefinition,
  CheckStorySourceGatesDefinition,
  RefilterStoryBriefsDefinition,
  DistillStoriesDefinition,
  DistillStoryDefinition,
  FindStoryThreadDefinition,
] as const;

export type JobDefinitions = (typeof jobDefinitions)[number];
export type JobDefinitionIds = JobDefinitions["id"];
