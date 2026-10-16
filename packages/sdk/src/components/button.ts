import type { ReintersectElement } from "@reintersect/jsx";
import type { ActionRef, SectionHandle } from "./handles";
import type { ActionIconName, AudienceProps, ConfirmSpec } from "./vocabulary";
import { Array, Match, Option, pipe } from "effect";
import { audienceAttr, catalogElement, sectionAttr } from "./element";
import { actionRefData } from "./handles";

interface ButtonBase extends AudienceProps {
  readonly label: string;
  readonly icon?: ActionIconName;
  readonly iconOnly?: boolean;
}

export interface NotForThisButton<Message extends string> {
  readonly "~reintersect.buttonProp": Message;
}

interface ForbiddenButtonProps {
  readonly action: NotForThisButton<'action belongs to an action button: omit type, or use type="action"'>;
  readonly confirm: NotForThisButton<"confirm only applies to action buttons">;
  readonly href: NotForThisButton<'href belongs to <Button type="link">'>;
  readonly copy: NotForThisButton<'copy belongs to <Button type="copy">'>;
  readonly section: NotForThisButton<'section belongs to <Button type="toggle">'>;
}

type Forbid<K extends keyof ForbiddenButtonProps> = {
  readonly [P in K]?: ForbiddenButtonProps[P];
};

type ConfirmFor<A> = [A] extends [ActionRef<false>]
  ? { readonly confirm?: ConfirmSpec }
  : { readonly confirm: ConfirmSpec };

export type ActionButtonProps<A> = ButtonBase & {
  readonly type?: "action";
  readonly action: A;
} & ConfirmFor<A> &
  Forbid<"href" | "copy" | "section">;

export type LinkButtonProps = ButtonBase & {
  readonly type: "link";
  readonly href: string;
} & Forbid<"action" | "confirm" | "copy" | "section">;

export type CopyButtonProps = ButtonBase & {
  readonly type: "copy";
  readonly copy: string;
} & Forbid<"action" | "confirm" | "href" | "section">;

export type ToggleButtonProps = ButtonBase & {
  readonly type: "toggle";
  readonly section: SectionHandle;
} & Forbid<"action" | "confirm" | "href" | "copy">;

export type ButtonProps<A extends ActionRef> =
  | ActionButtonProps<A>
  | LinkButtonProps
  | CopyButtonProps
  | ToggleButtonProps;

interface RuntimeButtonProps extends ButtonBase {
  readonly type?: unknown;
  readonly action?: unknown;
  readonly confirm?: unknown;
  readonly href?: unknown;
  readonly copy?: unknown;
  readonly section?: unknown;
}

const TARGETS = ["action", "href", "copy", "section"] as const;

const ALLOWED_TARGET = {
  action: "action",
  link: "href",
  copy: "copy",
  toggle: "section",
} as const;

const buttonError = (label: string, problem: string) =>
  new TypeError(`<Button label="${label}"> ${problem}`);

const checkTargets = (props: RuntimeButtonProps, type: keyof typeof ALLOWED_TARGET) => {
  const allowed = ALLOWED_TARGET[type];
  const extra = pipe(
    TARGETS,
    Array.filter((key) => key !== allowed && props[key] !== undefined),
    Array.appendAll(type !== "action" && props.confirm !== undefined ? ["confirm"] : []),
  );

  if (Array.isNonEmptyReadonlyArray(extra)) {
    throw buttonError(props.label, `of type "${type}" does not take ${extra.join(", ")}.`);
  }
  if (props[allowed] === undefined) {
    throw buttonError(props.label, `of type "${type}" needs ${allowed}.`);
  }
};

const actionTarget = (props: RuntimeButtonProps) =>
  Option.match(actionRefData(props.action), {
    onNone: () => {
      throw buttonError(
        props.label,
        "needs a bound action from the render context (actions.name).",
      );
    },
    onSome: (ref) => {
      const { destructive } = ref["~reintersect/action"];

      if (destructive && props.confirm === undefined) {
        throw buttonError(props.label, "runs a destructive action: add confirm.");
      }
      return {
        action: props.action,
        confirm: props.confirm,
        intent: destructive ? "destructive" : undefined,
      };
    },
  });

const buttonType = (props: RuntimeButtonProps) =>
  Match.value(props.type ?? "action").pipe(
    Match.when(
      (type): type is keyof typeof ALLOWED_TARGET => Object.hasOwn(ALLOWED_TARGET, String(type)),
      (type) => type,
    ),
    Match.orElse((type) => {
      throw buttonError(props.label, `has an unknown type "${String(type)}".`);
    }),
  );

const targetAttrs = (props: RuntimeButtonProps, type: keyof typeof ALLOWED_TARGET) =>
  Match.value(type).pipe(
    Match.when("action", () => actionTarget(props)),
    Match.when("link", () => ({ href: props.href })),
    Match.when("copy", () => ({ copy: props.copy })),
    Match.when("toggle", () => ({ section: sectionAttr("Button", "section", props.section) })),
    Match.exhaustive,
  );

const renderButton = (props: RuntimeButtonProps) => {
  const type = buttonType(props);

  checkTargets(props, type);
  return catalogElement("uiButton", {
    ...targetAttrs(props, type),
    audience: audienceAttr(props.audience),
    buttonType: type,
    icon: props.icon,
    iconOnly: props.iconOnly,
    label: props.label,
  });
};

export function Button<A extends ActionRef = ActionRef<false>>(
  props: ButtonProps<A>,
): ReintersectElement;
export function Button(props: RuntimeButtonProps): ReintersectElement {
  return renderButton(props);
}
