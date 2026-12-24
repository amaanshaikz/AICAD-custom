/**
 * Example specs, used by the tests and by the scripted "mock" assistant (AI_MODE=mock).
 */
export const SAMPLE_2BHK = {
  units: "mm",
  display_units: "ft",
  plot: { width: 9144, depth: 12192, entrance: "south" },
  walls: { exterior: 230, interior: 115 },
  floors: [
    {
      name: "Ground Floor",
      rooms: [
        { id: "living", name: "Living Room", kind: "living", x: 600, y: 1500, w: 4200, h: 4200 },
        { id: "kitchen", name: "Kitchen", kind: "kitchen", x: 4800, y: 1500, w: 3600, h: 3000 },
        { id: "dining", name: "Dining", kind: "dining", x: 4800, y: 4500, w: 3600, h: 2400 },
        { id: "passage", name: "Passage", kind: "corridor", x: 600, y: 5700, w: 4200, h: 1200 },
        { id: "bed1", name: "Master Bedroom", kind: "bedroom", x: 600, y: 6900, w: 3600, h: 3600 },
        { id: "bath1", name: "Bath", kind: "bathroom", x: 600, y: 10500, w: 2100, h: 1200 },
        { id: "wardrobe", name: "Wardrobe", kind: "storage", x: 2700, y: 10500, w: 1500, h: 1200 },
        { id: "bath2", name: "Common Bath", kind: "bathroom", x: 4200, y: 6900, w: 2100, h: 1200 },
        { id: "passage2", name: "Lobby", kind: "corridor", x: 6300, y: 6900, w: 2100, h: 1200 },
        { id: "bed2", name: "Bedroom 2", kind: "bedroom", x: 4200, y: 8100, w: 4200, h: 3600 },
      ],
      doors: [
        { between: ["living", "outside"], width: 1000, side: "south" },
        { between: ["kitchen", "living"], width: 900 },
        { between: ["dining", "kitchen"], width: 900 },
        { between: ["passage", "living"], width: 900 },
        { between: ["passage", "dining"], width: 800 },
        { between: ["bed1", "passage"], width: 900 },
        { between: ["bath2", "dining"], width: 750 },
        { between: ["passage2", "dining"], width: 900 },
        { between: ["bed2", "passage2"], width: 900 },
        { between: ["bath1", "bed1"], width: 750 },
        { between: ["wardrobe", "bed1"], width: 750 },
      ],
      windows: [
        { room: "living", side: "west", width: 1800 },
        { room: "kitchen", side: "south", width: 1200 },
        { room: "dining", side: "east", width: 1200 },
        { room: "bed1", side: "west", width: 1500 },
        { room: "bed2", side: "north", width: 1800 },
        { room: "bed2", side: "east", width: 1200 },
        { room: "bath1", side: "north", width: 600 },
      ],
    },
  ],
};

export const SAMPLE_PLATE = {
  units: "mm",
  layers: [
    { name: "OUTLINE", color: 7 },
    { name: "CENTER", color: 1 },
    { name: "DIMS", color: 8 },
  ],
  entities: [
    { type: "rect", x: 0, y: 0, w: 120, h: 80, layer: "OUTLINE" },
    { type: "circle", center: [15, 15], radius: 4.5, layer: "OUTLINE" },
    { type: "circle", center: [105, 15], radius: 4.5, layer: "OUTLINE" },
    { type: "circle", center: [105, 65], radius: 4.5, layer: "OUTLINE" },
    { type: "circle", center: [15, 65], radius: 4.5, layer: "OUTLINE" },
    { type: "circle", center: [60, 40], radius: 15, layer: "OUTLINE" },
    { type: "line", from: [40, 40], to: [80, 40], layer: "CENTER" },
    { type: "line", from: [60, 20], to: [60, 60], layer: "CENTER" },
    { type: "dimension", from: [0, 0], to: [120, 0], offset: -12, layer: "DIMS" },
    { type: "dimension", from: [0, 0], to: [0, 80], offset: 12, layer: "DIMS" },
    { type: "dimension", from: [15, 65], to: [105, 65], offset: 12, layer: "DIMS" },
    { type: "text", at: [0, -26], height: 4, value: "MOUNTING PLATE - 6 THK MS - 4x Ø9 THRU, Ø30 BORE", layer: "DIMS" },
  ],
};
