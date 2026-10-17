import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

type JumpToMessage = (messageId: string) => void;

export interface DmJumpChannel {
  readonly bind: (jump: JumpToMessage) => () => void;
  readonly jump: JumpToMessage;
}

export const useDmJumpChannel = (): DmJumpChannel => {
  const target = useRef<JumpToMessage | null>(null);

  return useMemo(
    () => ({
      bind: (jump) => {
        target.current = jump;

        return () => {
          if (target.current === jump) target.current = null;
        };
      },
      jump: (messageId) => target.current?.(messageId),
    }),
    [],
  );
};

export const useDmJumpBinding = (channel: DmJumpChannel, jump: JumpToMessage) => {
  const latest = useRef(jump);

  useLayoutEffect(() => {
    latest.current = jump;
  });

  useEffect(() => channel.bind((messageId) => latest.current(messageId)), [channel]);
};
