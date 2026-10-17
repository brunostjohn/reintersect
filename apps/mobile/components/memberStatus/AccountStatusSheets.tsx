import type { AccountStatusSheetsState } from "./types";
import { m } from "@reintersect/copy/messages";
import { MEMBER_STATUS_UNTIL_MAX } from "@reintersect/effect/schema";
import { WhenSheet } from "@/components/time/WhenSheet";
import { presenceChoiceLabel } from "@/lib/presence/memberStatus";
import { CustomStatusSheet } from "./CustomStatusSheet";
import { statusWhenPresets } from "./statusChoices";

export interface AccountStatusSheetsProps {
  readonly state: AccountStatusSheetsState;
}

export const AccountStatusSheets = ({ state }: AccountStatusSheetsProps) => (
  <>
    <CustomStatusSheet
      open={state.statusOpen}
      status={state.customStatus}
      timeZone={state.timeZone}
      onClose={state.closeStatus}
    />
    <WhenSheet
      testID="presenceUntilSheet"
      open={state.untilOpen && state.untilTarget !== null}
      onClose={state.closeUntil}
      onDismiss={state.dismissUntil}
      title={state.untilTarget === null ? "" : presenceChoiceLabel(state.untilTarget)}
      label={m.member_status_until_input_label()}
      placeholder={m.member_status_until_input_placeholder()}
      tooFar={m.member_status_until_too_far()}
      max={MEMBER_STATUS_UNTIL_MAX}
      presets={statusWhenPresets(state.timeZone)}
      onPick={state.pickUntil}
    />
  </>
);
