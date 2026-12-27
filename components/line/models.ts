import {
  BoxGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, SRGBColorSpace, Shape, type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Shapes for the 3D line. Each model is returned as one geometry per colour, so it is cheap to draw. */
export type Parts = Partial<Record<"white" | "teal" | "navy" | "glass" | "dark" | "light" | "amber" | "red", BufferGeometry>>;

export const CAR_LENGTH = 0.66;
/** High enough for the hanging load to clear the station roofs. */
export const CRANE_HEIGHT = 1.25;
const [carWidth, carHeight, floor] = [0.24, 0.27, 0.06];

const join = (pieces: BufferGeometry[]) => mergeGeometries(pieces.map((piece) => (piece.index ? piece.toNonIndexed() : piece)));
const block = (width: number, height: number, depth: number, x: number, y: number, z: number): BufferGeometry => new BoxGeometry(width, height, depth).translate(x, y, z);
/** A side view, drawn with z to the right and y up, given a width. */
function sideProfile(points: (shape: Shape) => void, width: number, bevel = 0) {
  const shape = new Shape();
  points(shape);
  return new ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 })
    .translate(0, 0, bevel - width / 2).rotateY(-Math.PI / 2);
}

/** A train car that faces +z. The first and last cars have a sloped nose. */
export function createCar(end: boolean): Parts {
  const [back, front] = [-CAR_LENGTH / 2 + 0.02, CAR_LENGTH / 2 - (end ? 0 : 0.02)];
  const top = floor + carHeight;
  const bevel = 0.025;
  const body = sideProfile((shape) => {
    shape.moveTo(back + bevel, floor + bevel);
    shape.lineTo(front - bevel - (end ? 0.03 : 0), floor + bevel);
    if (end) {
      shape.quadraticCurveTo(front - bevel, floor + 0.05, front - bevel, floor + 0.09);
      shape.quadraticCurveTo(front - 0.05, top - 0.03, front - 0.17, top - bevel);
    } else shape.lineTo(front - bevel, top - bevel);
    shape.lineTo(back + bevel, top - bevel);
  }, carWidth, bevel);

  const sides = [-1, 1];
  const outer = carWidth / 2;
  const [windowY, doorY] = [floor + 0.165, floor + 0.13];
  const cabin = end ? 0.17 : 0;
  const usable = front - back - cabin;
  const doors = [0.27, 0.73].map((at) => back + usable * at);
  const windows = [0.1, 0.5, 0.9].map((at) => back + usable * at);
  const glass = sides.flatMap((side) => [
    ...windows.map((z, i) => block(0.008, 0.085, i === 1 ? 0.15 : 0.08, side * outer, windowY, z)),
    ...doors.flatMap((z) => [-0.022, 0.022].map((shift) => block(0.012, 0.09, 0.03, side * outer, windowY, z + shift))),
  ]);
  const white = [body, block(carWidth * 0.55, 0.03, 0.2, 0, top + 0.008, back + 0.2)];
  const navy = sides.flatMap((side) => doors.map((z) => block(0.009, 0.19, 0.1, side * outer, doorY, z)));
  const teal = sides.map((side) => block(0.007, 0.035, front - back - (end ? 0.09 : 0.03), side * outer, floor + 0.05, (front + back - (end ? 0.06 : 0)) / 2));
  const dark = [block(carWidth * 0.7, 0.2, 0.05, 0, floor + 0.13, back - 0.02)];
  for (const z of [back + 0.13, front - 0.17]) {
    dark.push(block(carWidth * 0.75, 0.04, 0.14, 0, floor - 0.015, z));
    for (const wheel of [-0.045, 0.045]) dark.push(new CylinderGeometry(0.03, 0.03, carWidth * 0.8, 10).rotateZ(Math.PI / 2).translate(0, 0.03, z + wheel));
  }
  const parts: Parts = {};
  if (end) {
    // Windscreen: a slightly larger slice of the same nose.
    glass.push(sideProfile((shape) => {
      shape.moveTo(front + 0.002, floor + 0.115);
      shape.quadraticCurveTo(front - 0.042, top - 0.03, front - 0.15, top + 0.002);
      shape.lineTo(front - 0.16, top - 0.02);
      shape.lineTo(front - 0.04, floor + 0.115);
    }, carWidth * 0.8));
    glass.push(...sides.map((side) => block(0.008, 0.07, 0.07, side * outer, windowY, front - 0.13)));
    parts.light = join(sides.map((side) => block(0.05, 0.022, 0.02, side * 0.075, floor + 0.075, front - 0.004)));
  }
  return { ...parts, white: join(white), navy: join(navy), teal: join(teal), glass: join(glass), dark: join(dark) };
}

/** Two side platforms. Only the one on +x has a roof, so the train in front of it stays in view. */
export function createStation(): Parts {
  const length = 0.5;
  const roof = new Shape();
  roof.moveTo(0.34, 0.42);
  roof.quadraticCurveTo(0.24, 0.52, 0.12, 0.5);
  roof.lineTo(0.12, 0.485);
  roof.quadraticCurveTo(0.24, 0.5, 0.34, 0.4);
  const white = [
    block(0.13, 0.05, length, 0.225, 0.02, 0), block(0.13, 0.05, length, -0.225, 0.02, 0),
    // Entrance down to the street
    block(0.11, 0.3, 0.14, 0.33, -0.14, 0.1),
    ...[-0.17, 0, 0.17].flatMap((z) => [block(0.016, 0.42, 0.016, 0.275, 0.24, z), block(0.5, 0.04, 0.045, 0, -0.03, z)]),
  ];
  return {
    white: join(white),
    navy: join([new ExtrudeGeometry(roof, { depth: length + 0.05, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -(length + 0.05) / 2)]),
    teal: join([0.165, -0.165, -0.288].map((x) => block(0.014, 0.012, length, x, 0.05, 0))),
    glass: join([block(0.006, 0.12, length - 0.04, 0.286, 0.13, 0), block(0.115, 0.08, 0.09, 0.33, -0.22, 0.1)]),
  };
}

/** A tower crane marks each place with current works. The arm is separate so it can turn. */
export function createCrane() {
  const mast = [block(0.045, CRANE_HEIGHT, 0.045, 0, CRANE_HEIGHT / 2, 0), block(0.18, 0.05, 0.18, 0, 0.1, 0)];
  const arm = [
    block(0.62, 0.035, 0.035, 0.27, 0, 0), block(0.24, 0.03, 0.035, -0.12, 0, 0), block(0.03, 0.17, 0.03, 0, 0.08, 0),
    new CylinderGeometry(0.007, 0.007, 0.56, 4).rotateZ(Math.PI / 2 - 0.3).translate(0.27, 0.085, 0),
  ];
  return { mast: join(mast), arm: join(arm), load: join([block(0.1, 0.08, 0.06, -0.21, -0.03, 0), block(0.006, 0.26, 0.006, 0.46, -0.13, 0), block(0.09, 0.03, 0.05, 0.46, -0.27, 0)]) };
}

const hull = (length: number, width: number, height: number) => {
  const shape = new Shape();
  shape.moveTo(-length / 2, -width / 2);
  shape.lineTo(length * 0.32, -width / 2);
  shape.quadraticCurveTo(length * 0.45, -width * 0.4, length / 2, 0);
  shape.quadraticCurveTo(length * 0.45, width * 0.4, length * 0.32, width / 2);
  shape.lineTo(-length / 2, width / 2);
  return new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2);
};

/** The George Town to Butterworth ferry. */
export function createFerry(): Parts {
  return {
    amber: join([hull(0.62, 0.22, 0.08)]),
    white: join([block(0.46, 0.07, 0.18, -0.03, 0.115, 0), block(0.34, 0.06, 0.15, -0.03, 0.18, 0), block(0.09, 0.05, 0.11, 0.1, 0.235, 0)]),
    glass: join([block(0.42, 0.03, 0.186, -0.03, 0.12, 0), block(0.3, 0.025, 0.156, -0.03, 0.185, 0)]),
    navy: join([new CylinderGeometry(0.022, 0.026, 0.1, 10).translate(-0.12, 0.25, 0)]),
  };
}

export function createCargoShip(): Parts {
  const stacks: Record<"teal" | "amber" | "red" | "white", BufferGeometry[]> = { teal: [], amber: [], red: [], white: [block(0.12, 0.24, 0.22, -0.5, 0.24, 0)] };
  const colors = ["teal", "red", "white", "amber"] as const;
  for (let i = 0; i < 6; i++) for (const side of [-1, 1]) {
    const height = 0.07 * (1 + ((i * 2 + side + 1) % 3));
    stacks[colors[(i * 3 + side + 1) % 4]].push(block(0.12, height, 0.1, -0.34 + i * 0.14, 0.13 + height / 2, side * 0.055));
  }
  return { navy: join([hull(1.4, 0.27, 0.13)]), teal: join(stacks.teal), amber: join(stacks.amber), red: join(stacks.red), white: join(stacks.white) };
}

/** Rows of windows for the taller buildings. */
export function createFacade() {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [64, 128];
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 64, 128);
  context.fillStyle = "#8aa5ad";
  for (let row = 0; row < 8; row++) for (let column = 0; column < 4; column++) context.fillRect(4 + column * 15, 5 + row * 15, 10, 8);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
