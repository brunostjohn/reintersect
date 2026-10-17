import type { MutatorResult } from "@reintersect/database/zero";
import type { PromiseMachineChange } from "@/components/chat/model/promises";
import type { NativeMenuItem } from "@/components/native/types";
import type { ContextOpen, ContextPromise } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { Ellipsis } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { closedChangeOf } from "@/components/chat/extras/promiseMachine";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { PromiseRowBody } from "./PromiseRowBody";

const ROW_CLASS = "-mx-2 min-h-9 flex-row items-center gap-1 rounded-md px-2 py-1.5";

export interface ContextPromiseRowProps {
  readonly promise: ContextPromise;
  readonly partnerName: string;
  readonly nowMs: number;
  readonly onOpen: ContextOpen;
  readonly onWhy: (promise: ContextPromise, change: PromiseMachineChange) => void;
}

export const ContextPromiseRow = ({
  promise,
  partnerName,
  nowMs,
  onOpen,
  onWhy,
}: ContextPromiseRowProps) => {
  const zero = useZero();
  const { id, href } = promise;
  const closed = closedChangeOf(promise.machine);

  const report = (mutate: () => MutatorResult, failure: string) =>
    void observeMutation(mutate).confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: failure });
    });

  const menu: ReadonlyArray<NativeMenuItem> = [
    {
      label: m.dm_context_promise_done(),
      icon: "check",
      onPress: () =>
        report(
          () => zero.mutate(mutators.promise.markDone({ id, via: "button" })),
          m.dm_context_promise_done_failed(),
        ),
    },
    {
      label: m.dm_context_promise_drop(),
      icon: "x",
      onPress: () =>
        report(
          () => zero.mutate(mutators.promise.drop({ id })),
          m.dm_context_promise_drop_failed(),
        ),
    },
  ];

  const body = (
    <PromiseRowBody
      promise={promise}
      change={closed ?? promise.machine}
      partnerName={partnerName}
      nowMs={nowMs}
      onOpen={href === null ? undefined : () => onOpen(href)}
      onWhy={(shown) => onWhy(promise, shown)}
    />
  );

  if (closed !== null) {
    return (
      <View className={ROW_CLASS} testID="dmContextPromise">
        {body}
        {promise.canReopen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.dm_extras_promise_reopen_label()}
            onPress={() =>
              report(
                () => zero.mutate(mutators.promise.reopen({ id })),
                m.dm_extras_promise_reopen_failed(),
              )
            }
            className="h-9 flex-row items-center rounded-full px-2 active:bg-muted"
            testID="dmContextPromiseUndo"
          >
            <Text className="font-medium text-foreground/80 text-xs">
              {m.common_actions_undo()}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View className={ROW_CLASS} testID="dmContextPromise">
      {body}
      {promise.mine ? (
        <NativeDropdown items={menu}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.dm_context_promise_options()}
            className="size-9 items-center justify-center rounded-full active:bg-muted"
            testID="dmContextPromiseMenu"
          >
            <Icon icon={Ellipsis} size={16} tone="secondary" />
          </Pressable>
        </NativeDropdown>
      ) : null}
    </View>
  );
};
