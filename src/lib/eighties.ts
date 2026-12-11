/**
 * Energy in 1980s terms. Rough power draws for typical gear of the era;
 * every comparison is an estimate, like the numbers it explains.
 */
export interface Eighties {
  key: string;
  /** How many of the thing the energy would run. */
  count: number;
  /** "hours of Saturday morning cartoons on a 25-inch tube TV" */
  label: string;
  /** The assumption, shown in small print. */
  basis: string;
}

const WH = {
  tubeTvHour: 100, // 25-inch console tube TV, about 100 W
  vhsTape: 2 * 25, // two-hour tape: VCR about 25 W
  arcadeGame: 150 * (3 / 60), // upright cabinet about 150 W, a 3 minute game
  aaPair: 2 * 3, // two alkaline AA cells, about 3 Wh each
};

export function eighties(kwh: number): Eighties[] {
  const wh = kwh * 1000;
  return [
    { key: "tv", count: wh / WH.tubeTvHour, label: "hours of Saturday morning cartoons on a 25-inch tube TV", basis: "about 100 W" },
    { key: "vhs", count: wh / WH.vhsTape, label: "two-hour VHS tapes played on the family VCR", basis: "about 25 W, plus the rewind guilt" },
    { key: "arcade", count: wh / WH.arcadeGame, label: "quarters' worth of games on an upright arcade cabinet", basis: "about 150 W, 3 minutes a game" },
    { key: "aa", count: wh / WH.aaPair, label: "pairs of AA batteries in a portable cassette player", basis: "about 3 Wh per AA cell" },
  ];
}

/** Friendly rounding: 0.4 reads "less than 1", 12.3 reads "12", 1234 reads "1,234". */
export function fmtCount(n: number): string {
  if (n < 1) return "less than 1";
  if (n < 10) return n.toFixed(1).replace(/\.0$/, "");
  return Math.round(n).toLocaleString("en-US");
}
