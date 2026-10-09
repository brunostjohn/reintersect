import type { Mutators } from "@reintersect/zero";
import { defineMutators } from "@reintersect/database/zero";
import { clientMutators } from "@reintersect/zero/mutations";
import { aiServerMutators } from "#mutations/server/ai/index";
import {
  appConversationServerMutators,
  postPromotionServerMutators,
} from "#mutations/server/appConversation";
import { appStreamServerMutators } from "#mutations/server/appStream";
import { callServerMutators } from "#mutations/server/calls";
import { chatImportServerMutators } from "#mutations/server/chatImport";
import { commentServerMutators } from "#mutations/server/comment";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";
import { conversationNudgeServerMutators } from "#mutations/server/conversationNudges";
import { customEmojiServerMutators } from "#mutations/server/customEmoji";
import { decisionServerMutators } from "#mutations/server/decision";
import { favouriteServerMutators } from "#mutations/server/favourite";
import { integrationsServerMutators } from "#mutations/server/integrations";
import { memberServerMutators } from "#mutations/server/member";
import { messageServerMutators } from "#mutations/server/message";
import { messageReactionServerMutators } from "#mutations/server/messageReaction";
import { notificationsServerMutators } from "#mutations/server/notifications";
import { orgServerMutators } from "#mutations/server/org";
import { panelTabServerMutators } from "#mutations/server/panelTab";
import { pollServerMutators } from "#mutations/server/poll";
import { postServerMutators } from "#mutations/server/post";
import { postDraftServerMutators } from "#mutations/server/postDraft";
import { postReactionServerMutators } from "#mutations/server/postReaction";
import { publicLinkServerMutators } from "#mutations/server/publicLinks";
import { searchesServerMutators } from "#mutations/server/searches";
import { teamServerMutators } from "#mutations/server/team";
import { teamBookmarkServerMutators } from "#mutations/server/teamBookmark";
import { teamMemberServerMutators } from "#mutations/server/teamMember";
import { videoMomentReactionServerMutators } from "#mutations/server/videoMomentReaction";
import { workspaceIntegrationsServerMutators } from "#mutations/server/workspaceIntegrations";

const __serverOverrides = {
  ai: aiServerMutators,
  calls: callServerMutators,
  appConversation: appConversationServerMutators,
  appStream: appStreamServerMutators,
  comment: commentServerMutators,
  commentReaction: commentReactionServerMutators,
  conversationNudges: conversationNudgeServerMutators,
  customEmoji: customEmojiServerMutators,
  decision: decisionServerMutators,
  favourite: favouriteServerMutators,
  integrations: integrationsServerMutators,
  member: memberServerMutators,
  message: messageServerMutators,
  messageReaction: messageReactionServerMutators,
  notifications: notificationsServerMutators,
  org: orgServerMutators,
  panelTab: panelTabServerMutators,
  post: { ...postServerMutators, ...postPromotionServerMutators },
  poll: pollServerMutators,
  postDraft: postDraftServerMutators,
  postReaction: postReactionServerMutators,
  publicLinks: publicLinkServerMutators,
  searches: searchesServerMutators,
  chatImport: chatImportServerMutators,
  team: teamServerMutators,
  teamBookmark: teamBookmarkServerMutators,
  teamMember: teamMemberServerMutators,
  videoMomentReaction: videoMomentReactionServerMutators,
  workspaceIntegrations: workspaceIntegrationsServerMutators,
};

export const serverMutators: Mutators = defineMutators(clientMutators, __serverOverrides);
export type ServerMutatorsUntouched = typeof __serverOverrides;
