/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { act, render } from "@testing-library/react-native";
import { Text, View } from "react-native";
import { PRESENCE_FAST_MS } from "@/components/native/presenceTiming";
import { AvatarImage } from "./AvatarImage";

jest.mock("@reintersect/ui-react-native", () => ({
  RemoteImage: jest.requireActual("react-native").View,
  cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
}));

const FALLBACK = <Text testID="avatarFallback">face</Text>;

const avatar = (uri: string | undefined) => (
  <AvatarImage uri={uri} label="Kai" fallback={FALLBACK} />
);

const photoOf = (screen: ReturnType<typeof render>) =>
  screen.UNSAFE_getAllByType(View).find((view) => view.props.recyclingKey !== undefined);

const KAI = "https://cdn.example/kai.png";
const MIRA = "https://cdn.example/mira.png";

const loaded = (url: string) => ({ source: { url } });

afterEach(() => {
  jest.useRealTimers();
});

it("keeps the face under the photo until the photo has dissolved in", () => {
  jest.useFakeTimers();
  const screen = render(avatar(KAI));

  expect(screen.getByTestId("avatarFallback")).toBeTruthy();

  act(() => photoOf(screen)?.props.onLoad(loaded(KAI)));

  expect(screen.getByTestId("avatarFallback")).toBeTruthy();

  act(() => jest.advanceTimersByTime(PRESENCE_FAST_MS));

  expect(screen.queryByTestId("avatarFallback")).toBeNull();
});

it("fades the photo in over the face", () => {
  const screen = render(avatar(KAI));

  expect(photoOf(screen)?.props.transition).toBe(PRESENCE_FAST_MS);
});

it("brings the face back when a recycled row shows a new photo", () => {
  const screen = render(avatar(KAI));

  act(() => photoOf(screen)?.props.onLoad(loaded(KAI)));
  screen.rerender(avatar(MIRA));

  expect(screen.getByTestId("avatarFallback")).toBeTruthy();
});

it("ignores a late load from the photo a recycled row used to show", () => {
  const screen = render(avatar(KAI));

  screen.rerender(avatar(MIRA));
  act(() => photoOf(screen)?.props.onLoad(loaded(KAI)));

  expect(screen.getByTestId("avatarFallback")).toBeTruthy();
});

it("keeps the face when the photo fails", () => {
  const screen = render(avatar(KAI));

  act(() => photoOf(screen)?.props.onError());

  expect(screen.getByTestId("avatarFallback")).toBeTruthy();
  expect(photoOf(screen)).toBeUndefined();
});

it("shows only the face without a photo", () => {
  const screen = render(avatar(undefined));

  expect(screen.getByTestId("avatarFallback")).toBeTruthy();
  expect(photoOf(screen)).toBeUndefined();
});
