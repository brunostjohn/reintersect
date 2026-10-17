/// <reference types="jest" />
import type { AuthorRow } from "./AuthorIdentity";
import { actorIdentity } from "@reintersect/effect/clientUtils";
import { render } from "@testing-library/react-native";
import { Image, PixelRatio } from "react-native";
import { wrapApollo } from "@/lib/apolloCdn";
import { AuthorAvatar } from "./AuthorIdentity";

jest.mock("@reintersect/effect/clientUtils", () => {
  const actual = jest.requireActual<typeof import("@reintersect/effect/clientUtils")>(
    "@reintersect/effect/clientUtils",
  );

  return { ...actual, actorIdentity: jest.fn(actual.actorIdentity) };
});
jest.mock("@reintersect/ui-react-native", () => ({
  cn: (...values: string[]) => values.filter(Boolean).join(" "),
  RemoteImage: require("react-native").Image,
  Text: require("react-native").Text,
}));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/brand/ToolkitLogo", () => ({
  toolkitLogoUrl: (slug: string) => `https://api.example.com/toolkit-logo/${slug}`,
}));
jest.mock("@/components/connect/ExternalAuthorChip", () => ({ ExternalAuthorChip: () => null }));
jest.mock("@/components/connect/externalAuthor", () => ({ externalAuthor: () => undefined }));
jest.mock("@/components/connect/ExternalPersonAvatar", () => ({
  ExternalPersonAvatar: ({ imageUrl }: { imageUrl: string }) => {
    const { Image: NativeImage } = require("react-native");

    return <NativeImage source={{ uri: imageUrl }} />;
  },
}));
jest.mock("@/components/Facehash", () => ({ Facehash: () => null, facehashInitials: () => "" }));
jest.mock("@/components/icons", () => ({ Logo: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/hooks/useAgentNoun", () => ({ useAgentNoun: () => ({ title: "Agent" }) }));

const avatarKey = "appStreams/stream-1/avatar.png";
const appStream = {
  id: "stream-1",
  name: "Deploys",
  avatarKey,
  avatarUrl: "https://provider.example.com/avatar.png",
  avatarToolkitSlug: "github",
};

afterEach(() => jest.restoreAllMocks());

it.each<[number | null | undefined, string]>([
  [undefined, ""],
  [null, ""],
  [0, "__v/w128.webp"],
])("preserves the app-stream readiness stamp through the actor projection: %s", (stamp, suffix) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(3);

  const screen = render(
    <AuthorAvatar
      author={{
        id: "actor-1",
        kind: "app",
        appStream: { ...appStream, avatarTransformedAt: stamp },
      }}
      size="lg"
    />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo(`${avatarKey}${suffix}`),
  });
});

it.each<AuthorRow>([
  {
    id: "actor-1",
    kind: "app",
    avatarUrl: "https://provider.example.com/persona.png",
    appStream: { ...appStream, avatarTransformedAt: 1 },
  },
  { id: "actor-1", kind: "imported", avatarUrl: "https://provider.example.com/persona.png" },
  { id: "actor-1", kind: "external", avatarUrl: "https://provider.example.com/persona.png" },
])("does not transform an actor's provider or imported image: $kind", (author) => {
  const screen = render(<AuthorAvatar author={author} size="lg" />);

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: author.avatarUrl });
});

it("leaves installed-app icons on the original storage URL", () => {
  const screen = render(
    <AuthorAvatar
      author={{
        id: "actor-1",
        kind: "app",
        appInstall: { app: { id: "app-1", name: "Deploys", iconAssetId: "appIcons/app-1.png" } },
      }}
      size="lg"
    />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo("appIcons/app-1.png"),
  });
});

it.each<[string, number | null | undefined, string]>([
  ["appIcons/app-1.png", undefined, ""],
  ["appIcons/app-1.png", null, ""],
  ["appIcons/app-1.png", 0, "__v/w128.webp"],
  ["appIcons/app-1.png", 1, "__v/w128.webp"],
  ["appIcons/app-1-new.png", 1, ""],
])(
  "gates an installed storage-key projection on matching stream readiness: %s, %s",
  (key, stamp, suffix) => {
    jest.spyOn(PixelRatio, "get").mockReturnValue(3);

    const author: AuthorRow = {
      id: "actor-1",
      kind: "app",
      appInstall: { app: { id: "app-1", name: "Deploys", iconAssetId: key } },
      appStream: { ...appStream, avatarKey: "appIcons/app-1.png", avatarTransformedAt: stamp },
    };
    const installedIdentity = actorIdentity({ ...author, appStream: null });
    jest.mocked(actorIdentity).mockReturnValueOnce(installedIdentity);

    const screen = render(<AuthorAvatar author={author} size="lg" />);

    expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
      uri: wrapApollo(`${key}${suffix}`),
    });
  },
);

it("keeps the stored stream icon when the app's current icon differs", () => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(3);

  const screen = render(
    <AuthorAvatar
      author={{
        id: "actor-1",
        kind: "app",
        appInstall: {
          app: { id: "app-1", name: "Deploys", iconAssetId: "appIcons/app-1-new.png" },
        },
        appStream: {
          ...appStream,
          avatarKey: "appIcons/app-1.png",
          avatarTransformedAt: 1,
        },
      }}
      size="lg"
    />,
  );

  expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
    uri: wrapApollo("appIcons/app-1.png__v/w128.webp"),
  });
});
