import { CELL as GRID_CELL, centerOf, type Cell, type Face } from "../shared/grid";

export const CELL = GRID_CELL;

/** 板の厚み（m）。 */
export const THICK = 0.2;

export type Vec3 = { x: number; y: number; z: number };
export type Box = { pos: Vec3; size: Vec3 };

const H = CELL / 2;

/**
 * マスのどの面に、どんな大きさの板を置くか。
 * 北は -Z、南は +Z、東は +X、西は -X。床はマスの底。
 */
export function faceBox(cell: Cell, face: Face): Box {
  const c = centerOf(cell);
  switch (face) {
    case "floor":
      return { pos: { x: c.x, y: c.y - H, z: c.z }, size: { x: CELL, y: THICK, z: CELL } };
    case "n":
      return { pos: { x: c.x, y: c.y, z: c.z - H }, size: { x: CELL, y: CELL, z: THICK } };
    case "s":
      return { pos: { x: c.x, y: c.y, z: c.z + H }, size: { x: CELL, y: CELL, z: THICK } };
    case "e":
      return { pos: { x: c.x + H, y: c.y, z: c.z }, size: { x: THICK, y: CELL, z: CELL } };
    case "w":
      return { pos: { x: c.x - H, y: c.y, z: c.z }, size: { x: THICK, y: CELL, z: CELL } };
  }
}
