import type { Mutators } from "@reintersect/zero";
import { defineMutators } from "@reintersect/database/zero";
import { clientMutators } from "@reintersect/zero/mutations";
import {
  activityServerMutators,
  briefServerMutators,
  homeServerMutators,
} from "#mutations/server/activity";
import { agentConversationPinServerMutators } from "#mutations/server/agentConversationPin";
import { aiServerMutators } from "#mutations/server/ai/index";
import { apiKeyServerMutators } from "#mutations/server/apiKey";
import {
  appConversationServerMutators,
  postPromotionServerMutators,
} from "#mutations/server/appConversation";
import { appInvocationServerMutators } from "#mutations/server/appInvocation";
import { appStreamServerMutators } from "#mutations/server/appStream";
import { callServerMutators } from "#mutations/server/calls";
import { callDmServerMutators } from "#mutations/server/calls.dm";
import { chatImportServerMutators } from "#mutations/server/chatImport";
import { circleAgentNotepadServerMutators } from "#mutations/server/circleAgentNotepad";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { circleMembershipServerMutators } from "#mutations/server/circleMembership";
import { commentServerMutators } from "#mutations/server/comment";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";
import { conversationNudgeServerMutators } from "#mutations/server/conversationNudges";
import { customEmojiServerMutators } from "#mutations/server/customEmoji";
import { decisionServerMutators } from "#mutations/server/decision";
import {
  dmServerMutators,
  followUpServerMutators,
  promiseServerMutators,
} from "#mutations/server/dmExtras";
import { editorDraftServerMutators } from "#mutations/server/editorDraft";
import { favouriteServerMutators } from "#mutations/server/favourite";
import { integrationBlockServerMutators } from "#mutations/server/integrationBlock";
import { integrationsServerMutators } from "#mutations/server/integrations";
import { memberServerMutators } from "#mutations/server/member";
import { memberProfileServerMutators } from "#mutations/server/memberProfile";
import { messageServerMutators } from "#mutations/server/message";
import { messageReactionServerMutators } from "#mutations/server/messageReaction";
import { modelPoolServerMutators } from "#mutations/server/modelPool";
import { notificationsServerMutators } from "#mutations/server/notifications";
import { orgServerMutators } from "#mutations/server/org";
import { panelTabServerMutators } from "#mutations/server/panelTab";
import { peopleServerMutators } from "#mutations/server/people";
import {
  conversationServerMutators,
  personPromiseServerMutators,
} from "#mutations/server/personItems";
import { personPinServerMutators } from "#mutations/server/personPin";
import { pollServerMutators } from "#mutations/server/poll";
import { postServerMutators } from "#mutations/server/post";
import { postDraftServerMutators } from "#mutations/server/postDraft";
import { postReactionServerMutators } from "#mutations/server/postReaction";
import { proactiveReadServerMutators } from "#mutations/server/proactiveRead";
import { publicLinkServerMutators } from "#mutations/server/publicLinks";
import { searchesServerMutators } from "#mutations/server/searches";
import { storyServerMutators } from "#mutations/server/stories/index";
import { teamServerMutators } from "#mutations/server/team";
import { teamBookmarkServerMutators } from "#mutations/server/teamBookmark";
import { teamMemberServerMutators } from "#mutations/server/teamMember";
import { videoMomentReactionServerMutators } from "#mutations/server/videoMomentReaction";
import { voiceServerMutators } from "#mutations/server/voice";
import { workspaceIntegrationsServerMutators } from "#mutations/server/workspaceIntegrations";

const __serverOverrides = {
  activity: activityServerMutators,
  agentConversationPin: agentConversationPinServerMutators,
  ai: aiServerMutators,
  apiKey: apiKeyServerMutators,
  brief: briefServerMutators,
  home: homeServerMutators,
  calls: { ...callServerMutators, ...callDmServerMutators },
  appConversation: appConversationServerMutators,
  appInvocation: appInvocationServerMutators,
  appStream: appStreamServerMutators,
  circleAgentNotepad: circleAgentNotepadServerMutators,
  circleChat: circleChatServerMutators,
  circleMembership: circleMembershipServerMutators,
  comment: commentServerMutators,
  commentReaction: commentReactionServerMutators,
  conversation: conversationServerMutators,
  conversationNudges: conversationNudgeServerMutators,
  customEmoji: customEmojiServerMutators,
  decision: decisionServerMutators,
  dm: dmServerMutators,
  editorDraft: editorDraftServerMutators,
  favourite: favouriteServerMutators,
  followUp: followUpServerMutators,
  integrationBlock: integrationBlockServerMutators,
  integrations: integrationsServerMutators,
  member: memberServerMutators,
  memberProfile: memberProfileServerMutators,
  message: messageServerMutators,
  messageReaction: messageReactionServerMutators,
  modelPool: modelPoolServerMutators,
  notifications: notificationsServerMutators,
  org: orgServerMutators,
  panelTab: panelTabServerMutators,
  people: peopleServerMutators,
  personPin: personPinServerMutators,
  personPromise: personPromiseServerMutators,
  post: { ...postServerMutators, ...postPromotionServerMutators },
  poll: pollServerMutators,
  postDraft: postDraftServerMutators,
  postReaction: postReactionServerMutators,
  proactiveRead: proactiveReadServerMutators,
  promise: promiseServerMutators,
  publicLinks: publicLinkServerMutators,
  searches: searchesServerMutators,
  stories: storyServerMutators,
  chatImport: chatImportServerMutators,
  team: teamServerMutators,
  teamBookmark: teamBookmarkServerMutators,
  teamMember: teamMemberServerMutators,
  videoMomentReaction: videoMomentReactionServerMutators,
  voice: voiceServerMutators,
  workspaceIntegrations: workspaceIntegrationsServerMutators,
};

export const serverMutators: Mutators = defineMutators(clientMutators, __serverOverrides);
export type ServerMutatorsUntouched = typeof __serverOverrides;
