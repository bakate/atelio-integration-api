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
