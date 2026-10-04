import type { Attachment } from "svelte/attachments";
import type { MenuAim, MenuState } from "./workbenchMenu.svelte";
import { Option, pipe } from "effect";

const CHANNEL_MENU_ATTR = "data-channel-menu";

const CIRCLE_MENU_ATTR = "data-circle-menu";

const MENU_BUTTON = 'button[aria-haspopup="menu"]';

export const isMenuKey = (event: KeyboardEvent) =>
  event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

const channelAim = (node: Element): Option.Option<MenuAim> =>
  pipe(
    Option.fromNullable(node.closest<HTMLElement>(`[${CHANNEL_MENU_ATTR}]`)),
    Option.flatMap((row) =>
      pipe(
        Option.fromNullable(row.getAttribute(CHANNEL_MENU_ATTR)),
        Option.map((id) => ({
          target: { kind: "channel" as const, id },
          origin: row.querySelector<HTMLElement>(MENU_BUTTON) ?? row,
        })),
      ),
    ),
  );

const circleAim = (node: Element): Option.Option<MenuAim> =>
  pipe(
    Option.fromNullable(node.closest<HTMLElement>(`[${CIRCLE_MENU_ATTR}]`)),
    Option.flatMap((option) =>
      pipe(
        Option.fromNullable(option.getAttribute(CIRCLE_MENU_ATTR)),
        Option.map((key) => ({
          target: { kind: "circle" as const, key },
          origin: option.closest<HTMLElement>('[role="listbox"]') ?? option,
        })),
      ),
    ),
  );

const elementOf = (target: EventTarget | null) =>
  Option.liftPredicate(target, (node): node is Element => node instanceof Element);

export const menuAimOf = (target: EventTarget | null) =>
  pipe(
    elementOf(target),
    Option.flatMap((node) => Option.orElse(channelAim(node), () => circleAim(node))),
  );

export const channelMenuKeys =
  (menu: MenuState): Attachment<HTMLElement> =>
  (node) => {
    const onKeydown = (event: KeyboardEvent) => {
      if (!isMenuKey(event)) return;

      Option.map(Option.flatMap(elementOf(event.target), channelAim), (aim) => {
        event.preventDefault();
        menu.show({ ...aim, anchor: aim.origin });
      });
    };

    node.addEventListener("keydown", onKeydown);

    return () => node.removeEventListener("keydown", onKeydown);
  };
