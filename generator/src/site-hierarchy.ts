import { integerBetween, type Random } from "./random.ts";

export type Level = "organisation" | "division" | "site" | "zone" | "line";

export type Node = Readonly<{
  id: number;
  parentId: number | null;
  level: Level;
  name: string;
  /** The ids from the organisation down to this node, each followed by a slash: "1/2/14/". */
  path: string;
}>;

const ORGANISATION_NAME = "Fictional Foods";
const DIVISION_NAMES = ["Dairy", "Bakery"];
const SITES_PER_DIVISION = 20;
const ZONE_NAMES = ["Preparation", "Packaging", "Cold storage", "Shipping"];
const MINIMUM_ZONES = 2;
const MAXIMUM_LINES = 4;

const numberedNames = (prefix: string, count: number): ReadonlyArray<string> =>
  Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`);

export const generateSiteHierarchy = (random: Random): ReadonlyArray<Node> => {
  // Pushed as it goes: each id counts the nodes made so far, with random draws in between.
  const nodes: Array<Node> = [];

  const addNode = (
    { parent, level, name }: Readonly<
      { parent: Node | null; level: Level; name: string }
    >,
  ): Node => {
    const id = nodes.length + 1;
    const path = `${parent?.path ?? ""}${id}/`;
    const node = { id, parentId: parent?.id ?? null, level, name, path };
    nodes.push(node);
    return node;
  };

  const organisation = addNode({
    parent: null,
    level: "organisation",
    name: ORGANISATION_NAME,
  });
  for (const divisionName of DIVISION_NAMES) {
    const division = addNode({
      parent: organisation,
      level: "division",
      name: divisionName,
    });
    for (
      const siteName of numberedNames(
        `${divisionName} site`,
        SITES_PER_DIVISION,
      )
    ) {
      const site = addNode({ parent: division, level: "site", name: siteName });
      const zoneCount = integerBetween(random, {
        minimum: MINIMUM_ZONES,
        maximum: ZONE_NAMES.length,
      });
      for (const zoneName of ZONE_NAMES.slice(0, zoneCount)) {
        const zone = addNode({ parent: site, level: "zone", name: zoneName });
        for (
          const lineName of numberedNames(
            "Line",
            integerBetween(random, { minimum: 1, maximum: MAXIMUM_LINES }),
          )
        ) {
          addNode({ parent: zone, level: "line", name: lineName });
        }
      }
    }
  }
  return nodes;
};
