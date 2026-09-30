import type { ViewerCallQueryKeyOptions } from "./viewerCallQuery";
import { Option } from "effect";

const DISMISSED = "dismissed";

const readSessionItem = Option.liftThrowable((key: string) => sessionStorage.getItem(key));

const writeSessionItem = Option.liftThrowable((key: string) =>
  sessionStorage.setItem(key, DISMISSED),
);

export const memberPillDismissalKey = ({ surface, token }: ViewerCallQueryKeyOptions) =>
  `reintersect.member-pill.${surface}.${token}`;

export const wasMemberPillDismissed = (key: string) =>
  Option.isSome(Option.flatMap(readSessionItem(key), Option.fromNullable));

export const rememberMemberPillDismissed = (key: string) => {
  writeSessionItem(key);
};
