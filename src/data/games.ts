export type GameCategory = "Puzzle" | "Sorting" | "Strategy" | "Cards";
export type GameStatus = "Playable" | "In Development" | "Coming Soon";

export interface Game {
  slug: string;
  title: string;
  category: GameCategory;
  status: GameStatus;
  description: string;
  accent: string;
  wash: string;
  artwork: "blocks" | "seats" | "yarn" | "crowd" | "cards";
  featured?: boolean;
}

export const games = [
  {
    slug: "classic-block-puzzle",
    title: "Classic Block Puzzle",
    category: "Puzzle",
    status: "Playable",
    description: "Place colorful pieces, clear rows and columns, and beat your best score.",
    accent: "#8b75ff",
    wash: "#eeeaff",
    artwork: "blocks",
    featured: true,
  },
  {
    slug: "seat-shuffle-3d",
    title: "Seat Shuffle 3D",
    category: "Sorting",
    status: "Coming Soon",
    description: "Find the right seat and sort out a delightfully busy crowd.",
    accent: "#ff8c77",
    wash: "#fff0ec",
    artwork: "seats",
  },
  {
    slug: "yarn-world-3d",
    title: "Yarn World 3D",
    category: "Sorting",
    status: "Coming Soon",
    description: "Untangle a colorful world, one cozy thread at a time.",
    accent: "#55c7df",
    wash: "#e8f9fc",
    artwork: "yarn",
  },
  {
    slug: "crowd-battle-3d",
    title: "Crowd Battle 3D",
    category: "Strategy",
    status: "Coming Soon",
    description: "Build your crew and make every move count.",
    accent: "#b9eb6b",
    wash: "#f1f9e4",
    artwork: "crowd",
  },
  {
    slug: "video-poker",
    title: "Video Poker",
    category: "Cards",
    status: "Coming Soon",
    description: "A clean, classic card-table experience is on the way.",
    accent: "#ffc76b",
    wash: "#fff5e3",
    artwork: "cards",
  },
] as const satisfies readonly Game[];

export type GameId = (typeof games)[number]["slug"];
