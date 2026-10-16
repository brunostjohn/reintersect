import type { MenuItemAttr } from "@reintersect/tiptap/isomorphic/blockUi";
import type { DispatchFeedback } from "@/components/blocks/core/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { Ellipsis } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable } from "react-native";
import { confirmBlockAction, copyBlockText } from "@/components/blocks/actions/prompts";
import { BlockDropdown } from "@/components/blocks/core/BlockDropdown";
import { useBlockSession } from "@/components/blocks/core/context";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { Icon } from "@/components/native/Icon";

type ActionItem = Extract<MenuItemAttr, { itemType: "action" }>;

const nativeIconOf = (icon: MenuItemAttr["icon"]) => (icon === "app" ? "blocks" : icon);

const claimTouch = () => undefined;

export interface TableRowMenuProps {
  readonly items: ReadonlyArray<MenuItemAttr>;
  readonly row: string;
  readonly feedback: DispatchFeedback;
}

export const TableRowMenu = ({ items, row, feedback }: TableRowMenuProps) => {
  const session = useBlockSession();
  const openLink = useBlockOpenLink();
  const [busy, setBusy] = useState(false);
  const { mode } = session;

  if (mode.kind === "static") return null;

  const run = async (item: ActionItem) => {
    setBusy(true);
    feedback.clear();
    const outcome = await session.dispatch(item.action.ref);
    setBusy(false);
    feedback.report(outcome);
  };

  const actionItem = (item: ActionItem): NativeMenuItem => {
    const reason = mode.kind === "cannot-act" ? mode.reason : undefined;
    const { intent, confirm } = item;
    const destructive = intent === "destructive";

    return {
      label: item.label,
      icon: nativeIconOf(item.icon),
      subtitle: reason,
      disabled: reason !== undefined || busy,
      destructive,
      onPress: () =>
        confirm === undefined
          ? void run(item)
          : confirmBlockAction({ confirm, label: item.label, destructive }, () => void run(item)),
    };
  };

  const menuItems = items.map((item) =>
    Match.value(item).pipe(
      Match.discriminatorsExhaustive("itemType")({
        action: actionItem,
        link: ({ label, icon, href }): NativeMenuItem => ({
          label,
          icon: nativeIconOf(icon) ?? "external-link",
          onPress: () => openLink(href),
        }),
        copy: ({ label, icon, copy }): NativeMenuItem => ({
          label,
          icon: nativeIconOf(icon),
          onPress: () => void copyBlockText(copy),
        }),
      }),
    ),
  );

  return (
    <BlockDropdown items={menuItems}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.integration_blocks_data_table_row_actions({ row })}
        accessibilityState={{ busy }}
        onPress={claimTouch}
        className="-my-1 size-9 items-center justify-center rounded-md active:bg-foreground/[0.06]"
      >
        {busy ? (
          <ActivityIndicator size="small" />
        ) : (
          <Icon icon={Ellipsis} size={16} tone="secondary" />
        )}
      </Pressable>
    </BlockDropdown>
  );
};
