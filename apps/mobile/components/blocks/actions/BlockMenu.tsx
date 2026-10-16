import type { IconName, MenuAttrs, MenuItemAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { MenuEntry } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { NativeMenuItem } from "@/components/native/types";
import { MenuAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  decodeAttrs,
  menuAsButton,
  menuEntries,
  ROW_BUTTON,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { Array, Match, Option } from "effect";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { BlockDropdown } from "@/components/blocks/core/BlockDropdown";
import { LabelRevealContext, useLabelReveal } from "@/components/blocks/core/BlockLabel";
import { useBlockSession, useControlGroup } from "@/components/blocks/core/context";
import { ControlFootnote, useDispatchFeedback } from "@/components/blocks/core/feedback";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { BlockButton } from "./BlockButton";
import { ButtonFace, blockButtonClass, useCopyFlash } from "./buttonParts";
import { useZonePlacement } from "./placement";
import { confirmBlockAction, copyBlockText } from "./prompts";

type ActionItem = Extract<MenuItemAttrs, { itemType: "action" }>;

const nativeIconOf = (icon: IconName | undefined) => (icon === "app" ? "blocks" : icon);

const groupedItems = (items: ReadonlyArray<NativeMenuItem | undefined>) =>
  Array.map(
    Array.reduce(items, Array.of<ReadonlyArray<NativeMenuItem>>([]), (groups, item) =>
      item === undefined
        ? Array.append(groups, [])
        : Array.modifyNonEmptyLast(groups, (group) => Array.append(group, item)),
    ),
    (submenu): NativeMenuItem => ({ inline: true, label: "", submenu }),
  );

const claimTouch = () => undefined;

interface BlockMenuProps {
  readonly menu: MenuAttrs;
  readonly entries: ReadonlyArray<MenuEntry>;
}

const BlockMenu = ({ menu, entries }: BlockMenuProps) => {
  const session = useBlockSession();
  const group = useControlGroup();
  const placement = useZonePlacement();
  const ownFeedback = useDispatchFeedback();
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useCopyFlash();

  const { mode } = session;
  const feedback = group?.feedback ?? ownFeedback;
  const presentation = placement?.presentation ?? ROW_BUTTON;

  if (mode.kind === "static" || entries.length === 0) return null;

  const run = async (item: ActionItem) => {
    setBusy(true);
    feedback.clear();
    const outcome = await session.dispatch(item.action.ref);
    setBusy(false);
    feedback.report(outcome);
  };

  const actionItem = (item: ActionItem): NativeMenuItem => {
    const reason = mode.kind === "cannot-act" ? mode.reason : undefined;
    const destructive = item.intent === "destructive";

    return {
      label: item.label,
      icon: nativeIconOf(item.icon),
      subtitle: reason,
      disabled: reason !== undefined || busy,
      destructive,
      onPress: () =>
        item.confirm
          ? confirmBlockAction(
              { confirm: item.confirm, label: item.label, destructive },
              () => void run(item),
            )
          : void run(item),
    };
  };

  const nativeItem = (item: MenuItemAttrs) =>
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
          onPress: () =>
            void copyBlockText(copy).then((copied) => setFlash(copied ? "copied" : "failed")),
        }),
      }),
    );

  const items = groupedItems(
    Array.map(entries, ({ item }) => (item === undefined ? undefined : nativeItem(item))),
  );

  return (
    <View className={cn("min-w-0 max-w-full", placement?.stretch ? "self-stretch" : "items-start")}>
      <BlockDropdown items={items}>
        <LabelRevealContext value={reveal}>
          <Pressable
            testID={`blockMenu-${presentation.role}`}
            accessibilityRole="button"
            accessibilityLabel={menu.label}
            accessibilityState={{ busy }}
            onPress={claimTouch}
            onLongPress={onLongPress}
            className={blockButtonClass({
              presentation,
              iconOnly: false,
              stretch: placement?.stretch === true,
              blocked: false,
            })}
          >
            <ButtonFace
              label={menu.label}
              icon={menu.icon}
              iconOnly={false}
              presentation={presentation}
              working={busy}
              flash={flash}
              trailing="menu"
            />
          </Pressable>
        </LabelRevealContext>
      </BlockDropdown>
      {group ? null : <ControlFootnote feedback={feedback} />}
    </View>
  );
};

export const MenuNode = ({ node }: NodeRendererProps) => {
  const menu = useMemo(
    () => Option.getOrUndefined(decodeAttrs(MenuAttrsSchema, node.attrs)),
    [node.attrs],
  );
  const entries = useMemo(() => menuEntries(node), [node]);
  const single = useMemo(() => Option.getOrUndefined(menuAsButton(node)), [node]);

  if (single) return <BlockButton button={single} />;

  return menu ? <BlockMenu menu={menu} entries={entries} /> : null;
};
