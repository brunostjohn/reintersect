import { m } from "@reintersect/copy/messages";
import { ZeroProvider as RawZeroProvider } from "@reintersect/database/zero/react";
import { mutators, schema } from "@reintersect/zero";
import { expoSQLiteStoreProvider } from "@rocicorp/zero/expo-sqlite";
import { captureException } from "@sentry/react-native";
import { Redirect } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { ListError } from "@/components/ListError";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useZeroReconnect } from "@/hooks/useZeroReconnect";
import { installAbortReason } from "@/lib/abortReason";
import { auth } from "@/lib/auth";
import { cacheScopeForSession } from "@/lib/cacheScope";
import { ZERO_URL } from "@/lib/constants";
import { MemberProvider } from "@/lib/member";
import { cacheMemberId, isOfflineRequestError, readCachedMemberId } from "@/lib/offlineAccess";
import { signOutEverywhere } from "@/lib/signOut";
import { zeroLogSink } from "@/lib/zeroLogSink";

installAbortReason(AbortController);

const kvStore = Platform.OS === "web" ? "idb" : expoSQLiteStoreProvider();

const productHeaders = { "x-reintersect-product": "mobile" };

const RECOVERY_GRACE_MS = 4000;

const SignOutRecovery = () => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      signOutEverywhere().catch((error) => {
        captureException(error);
        setFailed(true);
      });
    }, RECOVERY_GRACE_MS);
    return () => clearTimeout(timer);
  }, []);

  if (failed) {
    return (
      <ListError
        message={m.mobile_access_revoked()}
        action={{
          label: m.common_actions_retry(),
          onPress: () => {
            setFailed(false);
            void signOutEverywhere().catch((error) => {
              captureException(error);
              setFailed(true);
            });
          },
        }}
      />
    );
  }
  return <LoadingScreen />;
};

interface ZeroIdentity {
  cookie: string | undefined;
  memberId: string;
  orgId: string;
  userId: string;
}

const sameIdentity = (next: ZeroIdentity, previous: ZeroIdentity | null) =>
  previous !== null &&
  next.cookie === previous.cookie &&
  next.memberId === previous.memberId &&
  next.orgId === previous.orgId &&
  next.userId === previous.userId;

interface ZeroIdentityInput {
  cookie: string | undefined;
  memberId: string | null | undefined;
  orgId: string | null | undefined;
  userId: string | undefined;
}

const retains = (previous: ZeroIdentity | null, { orgId, userId }: ZeroIdentityInput) =>
  previous !== null &&
  (!userId || userId === previous.userId) &&
  (!orgId || orgId === previous.orgId);

const useRetainedIdentity = (input: ZeroIdentityInput) => {
  const [lastIdentity, setLastIdentity] = useState<ZeroIdentity | null>(null);
  const { cookie, memberId, orgId, userId } = input;
  const lastCookie = lastIdentity?.userId === userId ? lastIdentity?.cookie : undefined;
  const liveIdentity =
    userId && orgId && memberId ? { cookie: cookie ?? lastCookie, memberId, orgId, userId } : null;

  if (liveIdentity && !sameIdentity(liveIdentity, lastIdentity)) setLastIdentity(liveIdentity);

  return liveIdentity ?? (retains(lastIdentity, input) ? lastIdentity : null);
};

const ZeroReconnectBridge = () => {
  useZeroReconnect();
  return null;
};

interface AuthedZeroProps {
  children: React.ReactNode;
  cookie: string | undefined;
  memberId: string;
  orgId: string;
  userId: string;
}

const AuthedZero = ({ children, cookie, memberId, orgId, userId }: AuthedZeroProps) => {
  const context = useMemo(
    () => ({ product: "mobile" as const, memberId, orgId, userId }),
    [memberId, orgId, userId],
  );

  return (
    <RawZeroProvider
      kvStore={kvStore}
      userID={userId}
      storageKey={orgId}
      schema={schema}
      auth={cookie}
      mutators={mutators}
      context={context}
      mutateHeaders={productHeaders}
      queryHeaders={productHeaders}
      cacheURL={ZERO_URL}
      logSink={zeroLogSink}
    >
      <ZeroReconnectBridge />
      <MemberProvider value={context}>{children}</MemberProvider>
    </RawZeroProvider>
  );
};

export const ZeroProvider = ({ children }: { children: React.ReactNode }) => {
  const {
    data: sessionData,
    error: sessionError,
    isPending: isSessionPending,
    refetch: refetchSession,
  } = auth.useSession();
  const {
    data: memberData,
    error: memberError,
    isPending: isMemberPending,
    refetch: refetchMember,
  } = auth.useActiveMember();
  const userId = sessionData?.user.id;
  const orgId = sessionData?.session.activeOrganizationId;
  const member = memberData?.organizationId === orgId ? memberData : null;
  const offlineMemberId =
    userId && orgId && isOfflineRequestError(memberError)
      ? readCachedMemberId(userId, orgId)
      : null;

  useEffect(() => {
    if (!(userId && orgId) || isMemberPending) return;
    if (member) cacheMemberId(userId, orgId, member.id);
    else if (!memberError) cacheMemberId(userId, orgId, null);
  }, [userId, orgId, isMemberPending, member, memberError]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: we force a re-render when the session changes, since getCookie is not reactive
  const cookie = useMemo(() => {
    const ck = Platform.OS === "web" ? undefined : auth.getCookie();
    return ck ? ck : undefined;
  }, [sessionData, memberData, isSessionPending, isMemberPending]);

  const activeMemberId = member?.id ?? offlineMemberId;
  const identity = useRetainedIdentity({ cookie, memberId: activeMemberId, orgId, userId });

  const terminalSessionError =
    sessionError && !isOfflineRequestError(sessionError) ? sessionError : null;
  const terminalMemberError =
    memberError && !isOfflineRequestError(memberError) ? memberError : null;
  const terminalError = terminalSessionError ?? terminalMemberError;

  useEffect(() => {
    if (terminalError) captureException(terminalError);
  }, [terminalError]);

  const retryAccess = () => {
    void refetchSession();
    void refetchMember();
  };

  const offlineSessionFailure =
    !(isSessionPending || sessionData) && isOfflineRequestError(sessionError);
  const memberUnavailable = !(member || offlineMemberId);
  const memberLoadFailure =
    sessionData && orgId && !isMemberPending && memberUnavailable && memberError;

  if (terminalError || offlineSessionFailure || memberLoadFailure) {
    return (
      <ListError
        message={m.mobile_access_load_failed()}
        action={{
          label: m.common_actions_retry(),
          onPress: retryAccess,
        }}
      />
    );
  }

  if (!(isSessionPending || sessionData)) return <Redirect href="/login" />;
  if (sessionData && !isMemberPending && !member && !offlineMemberId && !memberError)
    return <SignOutRecovery />;

  if (!identity) return <LoadingScreen />;

  return (
    <AuthedZero
      key={cacheScopeForSession(identity.userId, identity.orgId)}
      cookie={identity.cookie}
      memberId={identity.memberId}
      orgId={identity.orgId}
      userId={identity.userId}
    >
      {children}
    </AuthedZero>
  );
};
