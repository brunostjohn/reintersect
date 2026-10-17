import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { useDomainJoinActions } from "@/components/auth/useDomainJoinActions";
import {
  PRESENCE_SLOW_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { OrgLogo } from "@/components/OrgLogo";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { captureMobileEvent } from "@/lib/analytics";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { auth } from "@/lib/auth";
import { domainJoinOfferQueryOptions } from "@/lib/domainJoinOffer";

const FILL = { flex: 1 };

export default function DomainJoin() {
  const theme = useTheme();
  const { data: session } = auth.useSession();
  const userId = session?.user?.id ?? "";
  const offerQuery = useQuery({ ...domainJoinOfferQueryOptions(userId), enabled: !!userId });
  const offer = offerQuery.data;
  const offerOrganizationId = offer?.organizationId;
  const signOutMutation = useSignOut();
  const actions = useDomainJoinActions(userId);
  const busy = actions.busy || signOutMutation.isPending;
  const reduceMotion = useReducedMotion();
  const [offerAtOpen] = useState(offer !== undefined);

  useEffect(() => {
    if (offerOrganizationId) {
      captureMobileEvent("domain_join_offer_shown", { target_workspace_id: offerOrganizationId });
    }
  }, [offerOrganizationId]);

  const differentAccount = (
    <AuthTextAction
      label={m.onboarding_use_different_account()}
      disabled={busy}
      onPress={() => signOutMutation.mutate()}
    />
  );

  if (!offer) {
    return (
      <Animated.View key="loading" style={FILL} exiting={presenceFadeOut(reduceMotion)}>
        <AuthScaffold
          testID="domainJoinScreen"
          subtitle={m.onboarding_join_workspace_description()}
          footer={differentAccount}
        >
          <ActivityIndicator />
        </AuthScaffold>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      key="offer"
      style={FILL}
      entering={offerAtOpen ? undefined : presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS)}
    >
      <AuthScaffold
        testID="domainJoinScreen"
        title={m.onboarding_join_offer_description({ workspaceName: offer.name })}
        subtitle={m.onboarding_join_offer_domain_notice({
          email: session?.user?.email ?? "",
          workspaceName: offer.name,
        })}
        hero={
          <OrgLogo
            id={offer.organizationId}
            name={offer.name}
            uri={entityImageUri({
              image: offer.logo,
              imageTransformedAt: offer.imageTransformedAt,
              context: "avatar",
              width: avatarRung(80),
            })}
            size="lg"
          />
        }
        footer={differentAccount}
      >
        <Text className="text-center text-muted-foreground text-sm">
          {m.auth_workspace_member_count({ count: offer.memberCount })}
        </Text>
        <View className="gap-3">
          <Button
            testID="domainJoinAccept"
            variant="brand"
            disabled={busy}
            onPress={() => actions.accept(offer.organizationId)}
          >
            {actions.accepting ? <ActivityIndicator color={theme.brandForeground} /> : null}
            <Text>
              {actions.accepting
                ? m.onboarding_join_offer_joining()
                : m.onboarding_join_offer_join({ workspaceName: offer.name })}
            </Text>
          </Button>
          <Button
            testID="domainJoinNotNow"
            variant="outline"
            disabled={busy}
            onPress={() => actions.notNow(offer.organizationId)}
          >
            <Text>{m.common_actions_not_now()}</Text>
          </Button>
          {actions.failure ? (
            <Text className="text-center text-destructive text-sm">{actions.failure}</Text>
          ) : null}
          <AuthTextAction
            testID="domainJoinDismiss"
            label={m.onboarding_join_offer_dont_ask_again()}
            disabled={busy}
            onPress={() => actions.dismiss(offer.organizationId)}
          />
        </View>
      </AuthScaffold>
    </Animated.View>
  );
}
