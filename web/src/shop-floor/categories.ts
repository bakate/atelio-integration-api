import {
  Coins,
  Gem,
  type LucideIcon,
  ShieldAlert,
  Truck,
  Users,
} from "@lucide/vue";

/** In SQCDP order, safety first. */
export const CATEGORIES = [
  "safety",
  "quality",
  "cost",
  "delivery",
  "people",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_NAMES = {
  safety: "categories.safety",
  quality: "categories.quality",
  cost: "categories.cost",
  delivery: "categories.delivery",
  people: "categories.people",
} as const satisfies Record<Category, string>;

export const CATEGORY_LETTERS = {
  safety: "categories.letters.safety",
  quality: "categories.letters.quality",
  cost: "categories.letters.cost",
  delivery: "categories.letters.delivery",
  people: "categories.letters.people",
} as const satisfies Record<Category, string>;

export const CATEGORY_ICONS = {
  safety: ShieldAlert,
  quality: Gem,
  cost: Coins,
  delivery: Truck,
  people: Users,
} as const satisfies Record<Category, LucideIcon>;

const CATEGORY_COLOURS = {
  safety: "var(--colour-category-safety)",
  quality: "var(--colour-category-quality)",
  cost: "var(--colour-category-cost)",
  delivery: "var(--colour-category-delivery)",
  people: "var(--colour-category-people)",
} as const satisfies Record<Category, string>;

export const categoryColour = (category: Category) =>
  ({ "--category-colour": CATEGORY_COLOURS[category] }) as const;
