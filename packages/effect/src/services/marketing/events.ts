export type EventsMap = {
  userSignedUp: {};
  userOnboarded: {
    source: "selfOnboarded" | "waitlist" | "invited";
  };
  userAddedToWaitlist: {};
  userAcceptedInvite: {};
  userCreatedWorkspace: {
    organizationName: string;
  };
  userMadeFirstPost: {};
  userCreatedFirstCircle: {};
  userInvitedFirstMember: {};
  userSentFirstDm: {};
  userCreatedFirstReply: {};
  userCreatedFirstSubreply: {};
  userMadeFirstPostReaction: {};
  userMadeFirstCommentReaction: {};
  userMadeFirstDmReaction: {};
  userHadFirstInviteAccepted: {};
  userJoinedFirstCircle: {};
  trialEndingSoon: {
    trialEnd: Date;
  };
  trialEnded: {
    trialEnd: Date;
  };
  userConverted: {
    plan: string;
  };
  userChurned: {};
  userResubscribed: {
    plan: string;
  };
};

export type Event = keyof EventsMap;
export type EventPayload<T extends Event> = EventsMap[T];
