import { z } from "zod";

const id = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,40}$/, "ids use only letters, numbers, _ or - (max 40 chars)");
const len = z.number().finite();

export const Side = z.enum(["north", "south", "east", "west"]);
export type Side = z.infer<typeof Side>;

export const RoomKind = z.enum([
  "living",
  "dining",
  "kitchen",
  "bedroom",
  "bathroom",
  "toilet",
  "corridor",
  "entry",
  "stair",
  "utility",
  "storage",
  "study",
  "balcony",
  "garage",
  "other",
]);
export type RoomKind = z.infer<typeof RoomKind>;

export const Room = z.object({
  id,
  name: z.string().min(1).max(40),
  kind: RoomKind,
  x: len,
  y: len,
  w: len.positive(),
  h: len.positive(),
});

export const Door = z.object({
  /** Two room ids, or a room id and "outside" for an entrance. */
  between: z.tuple([id, id]),
  width: len.min(600).max(3000).default(900),
  /** For doors to "outside": which side of the room the door is on. */
  side: Side.optional(),
  /** Room the door swings into; by default the room being entered (not a corridor, entry, stair or balcony). */
  swing_into: id.optional(),
});

export const Window = z.object({
  room: id,
  side: Side,
  width: len.min(300).max(8000).default(1500),
});

export const Floor = z.object({
  name: z.string().min(1).max(40),
  rooms: z.array(Room).min(1).max(60),
  doors: z.array(Door).max(150).default([]),
  windows: z.array(Window).max(150).default([]),
});

export const FloorPlanSpec = z.object({
  units: z.literal("mm").default("mm"),
  display_units: z.enum(["mm", "m", "ft"]).default("mm"),
  plot: z.object({
    width: len.positive().max(500_000),
    depth: len.positive().max(500_000),
    entrance: Side.optional(),
  }),
  walls: z
    .object({
      exterior: len.min(75).max(600).default(230),
      interior: len.min(50).max(400).default(115),
    })
    .default({ exterior: 230, interior: 115 }),
  floors: z.array(Floor).min(1).max(5),
});

export type FloorPlanSpec = z.infer<typeof FloorPlanSpec>;
export type FloorSpec = z.infer<typeof Floor>;
export type RoomSpec = z.infer<typeof Room>;
