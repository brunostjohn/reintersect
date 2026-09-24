import Banknote from "@lucide/svelte/icons/banknote";
import Bell from "@lucide/svelte/icons/bell";
import Book from "@lucide/svelte/icons/book";
import Box from "@lucide/svelte/icons/box";
import Briefcase from "@lucide/svelte/icons/briefcase";
import Bug from "@lucide/svelte/icons/bug";
import Calendar from "@lucide/svelte/icons/calendar";
import Camera from "@lucide/svelte/icons/camera";
import ChartBar from "@lucide/svelte/icons/chart-bar";
import Clock from "@lucide/svelte/icons/clock";
import Cloud from "@lucide/svelte/icons/cloud";
import Code from "@lucide/svelte/icons/code";
import Coffee from "@lucide/svelte/icons/coffee";
import Compass from "@lucide/svelte/icons/compass";
import Database from "@lucide/svelte/icons/database";
import Diamond from "@lucide/svelte/icons/diamond";
import Eye from "@lucide/svelte/icons/eye";
import Feather from "@lucide/svelte/icons/feather";
import Flag from "@lucide/svelte/icons/flag";
import Flame from "@lucide/svelte/icons/flame";
import FlaskConical from "@lucide/svelte/icons/flask-conical";
import Gift from "@lucide/svelte/icons/gift";
import Globe from "@lucide/svelte/icons/globe";
import Hammer from "@lucide/svelte/icons/hammer";
import Headphones from "@lucide/svelte/icons/headphones";
import Heart from "@lucide/svelte/icons/heart";
import House from "@lucide/svelte/icons/house";
import Key from "@lucide/svelte/icons/key";
import Layers from "@lucide/svelte/icons/layers";
import Leaf from "@lucide/svelte/icons/leaf";
import Lightbulb from "@lucide/svelte/icons/lightbulb";
import Lock from "@lucide/svelte/icons/lock";
import Mail from "@lucide/svelte/icons/mail";
import MapIcon from "@lucide/svelte/icons/map";
import Megaphone from "@lucide/svelte/icons/megaphone";
import Moon from "@lucide/svelte/icons/moon";
import Mountain from "@lucide/svelte/icons/mountain";
import Music from "@lucide/svelte/icons/music";
import Package from "@lucide/svelte/icons/package";
import Paintbrush from "@lucide/svelte/icons/paintbrush";
import Palette from "@lucide/svelte/icons/palette";
import Pen from "@lucide/svelte/icons/pen";
import Phone from "@lucide/svelte/icons/phone";
import Puzzle from "@lucide/svelte/icons/puzzle";
import Rocket from "@lucide/svelte/icons/rocket";
import Server from "@lucide/svelte/icons/server";
import Settings from "@lucide/svelte/icons/settings";
import Shield from "@lucide/svelte/icons/shield";
import Sparkles from "@lucide/svelte/icons/sparkles";
import Star from "@lucide/svelte/icons/star";
import Sun from "@lucide/svelte/icons/sun";
import Tag from "@lucide/svelte/icons/tag";
import Target from "@lucide/svelte/icons/target";
import Terminal from "@lucide/svelte/icons/terminal";
import Trophy from "@lucide/svelte/icons/trophy";
import Truck from "@lucide/svelte/icons/truck";
import Users from "@lucide/svelte/icons/users";
import Video from "@lucide/svelte/icons/video";
import Wallet from "@lucide/svelte/icons/wallet";
import Wrench from "@lucide/svelte/icons/wrench";
import Zap from "@lucide/svelte/icons/zap";
import { emojiData } from "@reintersect/ui/emoji";

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const SHORTCODE_PATTERN = /^:([^\s:]+):$/u;
const TEAM_INITIALS_LENGTH = 2;

const LINEAR_ICON_COMPONENTS: Readonly<Record<string, typeof Rocket | undefined>> = {
  beaker: FlaskConical,
  bell: Bell,
  bolt: Zap,
  book: Book,
  briefcase: Briefcase,
  bug: Bug,
  calendar: Calendar,
  camera: Camera,
  chart: ChartBar,
  clock: Clock,
  cloud: Cloud,
  code: Code,
  coffee: Coffee,
  compass: Compass,
  cube: Box,
  database: Database,
  diamond: Diamond,
  eye: Eye,
  feather: Feather,
  fire: Flame,
  flag: Flag,
  gear: Settings,
  gift: Gift,
  globe: Globe,
  hammer: Hammer,
  headphones: Headphones,
  heart: Heart,
  home: House,
  key: Key,
  layers: Layers,
  leaf: Leaf,
  lightbulb: Lightbulb,
  lightning: Zap,
  lock: Lock,
  mail: Mail,
  map: MapIcon,
  megaphone: Megaphone,
  money: Banknote,
  moon: Moon,
  mountain: Mountain,
  music: Music,
  package: Package,
  paint: Paintbrush,
  palette: Palette,
  pen: Pen,
  phone: Phone,
  puzzle: Puzzle,
  rocket: Rocket,
  server: Server,
  shield: Shield,
  sparkles: Sparkles,
  star: Star,
  sun: Sun,
  tag: Tag,
  target: Target,
  terminal: Terminal,
  trophy: Trophy,
  truck: Truck,
  users: Users,
  video: Video,
  wallet: Wallet,
  wrench: Wrench,
};

const nativeEmojiForShortcode = (icon: string) => {
  const shortcode = SHORTCODE_PATTERN.exec(icon)?.[1].toLowerCase();

  if (shortcode === undefined || !Object.hasOwn(emojiData.emojis, shortcode)) return;

  return emojiData.emojis[shortcode].skins[0]?.native;
};

interface LinearTeamGlyphOptions {
  readonly icon: string | null;
  readonly key: string;
}

export const resolveLinearTeamGlyph = ({ icon, key }: LinearTeamGlyphOptions) => {
  const initials = {
    kind: "initials",
    text: key.slice(0, TEAM_INITIALS_LENGTH).toUpperCase(),
  } as const;

  if (icon === null) return initials;

  const trimmed = icon.trim();
  const component = LINEAR_ICON_COMPONENTS[trimmed.toLowerCase()];

  if (component !== undefined) return { kind: "icon", component } as const;
  if (EMOJI_PATTERN.test(trimmed)) return { kind: "emoji", emoji: trimmed } as const;

  const native = nativeEmojiForShortcode(trimmed);

  if (native !== undefined) return { kind: "emoji", emoji: native } as const;

  return initials;
};
