import type { LucideIcon } from "lucide-react-native";
import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import type { OnboardingStepSlug } from "@/components/onboarding/steps";
import { AtSign, Blocks, Building2, Import, Mail, Plug, UserRound } from "lucide-react-native";
import { View } from "react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";

const MARK_SIZE = 16;

const STEP_ICONS: Record<OnboardingStepSlug, LucideIcon> = {
  domain: AtSign,
  import: Import,
  plan: Plug,
  team: Mail,
  tools: Blocks,
  workspace: Building2,
  you: UserRound,
};

export interface OnboardingStepMarkProps {
  step: OnboardingStepSlug;
  provider?: ChatArchiveProvider;
}

export const OnboardingStepMark = ({ step, provider }: OnboardingStepMarkProps) => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="size-9 items-center justify-center rounded-full bg-muted"
  >
    {provider === undefined ? (
      <Icon icon={STEP_ICONS[step]} size={MARK_SIZE} tone="label" />
    ) : (
      <BrandLogo name={provider} size={MARK_SIZE} />
    )}
  </View>
);
