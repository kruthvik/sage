export type Solid = "sphere" | "cone" | "cylinder";
export const sliceRadius = (solid: Solid, position: number) => {
  if (solid === "sphere") return Math.sqrt(Math.max(0, 1 - position ** 2));
  return solid === "cone" ? (1 - position) / 2 : 1;
};

export function solidPaths(solid: Solid, slice: number, yaw: number, tilt: number) {
  const a = yaw * Math.PI / 180, b = tilt * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const project = (x: number, y: number, z: number) => {
    const horizontal = x * ca + z * sa, depth = -x * sa + z * ca;
    return `${(180 + 74 * horizontal).toFixed(2)},${(100 - 74 * (y * cb - depth * sb)).toFixed(2)}`;
  };
  const circle = (height: number) => {
    const r = sliceRadius(solid, height);
    return Array.from({ length: 48 }, (_, i) => project(r * Math.cos(i * Math.PI / 24), height, r * Math.sin(i * Math.PI / 24))).join(" ");
  };
  const heights = Array.from({ length: 13 }, (_, i) => i / 6 - 1);
  const meridians = Array.from({ length: 8 }, (_, i) => heights.map(height => {
    const r = sliceRadius(solid, height), angle = i * Math.PI / 4;
    return project(r * Math.cos(angle), height, r * Math.sin(angle));
  }).join(" "));
  return { rings: heights.filter((_, i) => i % 3 === 0).map(circle), meridians, section: circle(slice) };
}
