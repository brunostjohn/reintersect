import type { ModelShareReserve } from "@reintersect/effect/schema";
import type { ShareRequest } from "@/components/settings/agents/types";
import type { AccountSharing } from "@/components/settings/agents/useAccountSharing";
import { m } from "@reintersect/copy/messages";
import {
  DEFAULT_MODEL_SHARE_RESERVE,
  MODEL_SHARE_RESERVE_PERCENTS,
} from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SegmentedControl } from "@/components/native/SegmentedControl";
import { SheetHeader } from "@/components/native/SheetHeader";
import { toModelShareReserve } from "@/components/settings/agents/poolItems";
import { ShareAccountPicker } from "@/components/settings/agents/ShareAccountPicker";

const RESERVE_OPTIONS = MODEL_SHARE_RESERVE_PERCENTS.map((percent) => ({
  value: String(percent),
  label: m.settings_agents_pool_reserve_option({ percent }),
}));

interface ReserveControlProps {
  value: ModelShareReserve;
  onChange: (value: ModelShareReserve) => void;
}

const ReserveControl = ({ value, onChange }: ReserveControlProps) => (
  <View className="gap-2 px-4 pt-5">
    <Text className="font-medium text-sm">{m.settings_agents_pool_reserve_label()}</Text>
    <SegmentedControl
      testID="shareReserveControl"
      options={RESERVE_OPTIONS}
      selection={String(value)}
      onSelect={(next) => onChange(toModelShareReserve(Number(next)))}
    />
    <Text className="text-[13px] text-muted-foreground leading-[18px]">
      {m.settings_agents_pool_reserve_hint()}
    </Text>
  </View>
);

interface ShareBodyProps {
  request: ShareRequest;
  sharing: AccountSharing;
}

const ShareBody = ({ request, sharing }: ShareBodyProps) => {
  const [open, setOpen] = useState(true);
  const [picked, setPicked] = useState(request.authId);
  const [reserve, setReserve] = useState<ModelShareReserve>(
    request.kind === "reserve" ? request.reservePercent : DEFAULT_MODEL_SHARE_RESERVE,
  );
  const [attempt, setAttempt] = useState(0);
  const reserving = request.kind === "reserve";
  const close = () => setOpen(false);

  const confirm = () => {
    if (picked === null) return;

    const args = { authId: picked, reservePercent: reserve };

    if (reserving) sharing.setReserve(args);
    else sharing.share(args);
    close();
  };

  return (
    <GlassSheet open={open} onClose={close} onDismiss={sharing.close} testID="sharePoolSheet">
      <View className="pb-6">
        <SheetHeader
          title={
            reserving
              ? m.settings_agents_pool_change_reserve()
              : m.settings_agents_pool_share_title({ workspace: sharing.workspaceName ?? "" })
          }
          cancel={{ label: m.common_actions_cancel(), onPress: close, testID: "sharePoolCancel" }}
          confirm={{
            label: reserving ? m.common_actions_save() : m.common_actions_share(),
            onPress: confirm,
            disabled: picked === null,
            testID: "sharePoolConfirm",
          }}
        />
        {request.kind === "share" ? (
          <ShareAccountPicker
            key={attempt}
            locked={request.authId}
            picked={picked}
            shares={sharing.shares}
            onPick={setPicked}
            onRetry={() => setAttempt((current) => current + 1)}
          />
        ) : null}
        <ReserveControl value={reserve} onChange={setReserve} />
      </View>
    </GlassSheet>
  );
};

export const SharePoolSheet = ({ sharing }: { sharing: AccountSharing }) =>
  sharing.request === null ? null : (
    <ShareBody
      key={`${sharing.request.kind}:${sharing.request.authId}`}
      request={sharing.request}
      sharing={sharing}
    />
  );
