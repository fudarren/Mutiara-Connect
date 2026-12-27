import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, Fog, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Mesh, MeshLambertMaterial, MeshPhongMaterial,
  Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, Vector3, WebGLRenderer, type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Position } from "geojson";
import { alignmentSegments, officialStations } from "@/lib/officialMutiara";
import { CAR_LENGTH, CRANE_HEIGHT, createCar, createCargoShip, createCrane, createFacade, createFerry, createStation, type Parts } from "./models";

/**
 * A small model of Penang seen from the mainland, so north is on the right.
 * One unit is one kilometre. Stations and works use their real coordinates. Coast, hills and
 * buildings are simplified by hand, and heights are exaggerated.
 */
export const SKY = "#dcebea";
const SEA = "#6fb3ba";
const TEAL = "#087b84";

const toX = (latitude: number) => (latitude - 5.335) * 111.3;
const toZ = (longitude: number) => (longitude - 100.29) * 110.8;
const place = ([longitude, latitude]: Position, y = 0) => new Vector3(toX(latitude), y, toZ(longitude));

const coasts: Position[][] = [
  // Penang Island
  [[100.345, 5.421], [100.331, 5.43], [100.312, 5.437], [100.31, 5.462], [100.28, 5.472], [100.245, 5.477], [100.212, 5.465], [100.18, 5.473], [100.18, 5.45], [100.196, 5.42], [100.192, 5.4], [100.197, 5.35], [100.193, 5.307], [100.19, 5.28], [100.205, 5.27], [100.235, 5.286], [100.25, 5.272], [100.263, 5.261], [100.277, 5.272], [100.293, 5.281], [100.298, 5.3], [100.303, 5.32], [100.309, 5.345], [100.313, 5.357], [100.318, 5.37], [100.324, 5.378], [100.329, 5.387], [100.336, 5.395], [100.339, 5.402], [100.342, 5.411]],
  // Mainland
  [[100.355, 5.6], [100.359, 5.44], [100.363, 5.41], [100.365, 5.39], [100.383, 5.372], [100.392, 5.35], [100.4, 5.3], [100.42, 5.25], [100.45, 5.1], [100.7, 5.1], [100.7, 5.6]],
  // Jerejak
  [[100.319, 5.332], [100.324, 5.32], [100.32, 5.303], [100.315, 5.305], [100.314, 5.322]],
  // Silicon Island
  [[100.252, 5.256], [100.274, 5.256], [100.276, 5.243], [100.254, 5.242]],
];
/** Longitude, latitude, height and width in kilometres. */
const hills = [[100.268, 5.424, 0.8, 2.1], [100.243, 5.44, 0.6, 1.9], [100.205, 5.455, 0.4, 1.5], [100.252, 5.385, 0.55, 1.8], [100.24, 5.345, 0.42, 1.5], [100.218, 5.3, 0.36, 1.3], [100.319, 5.318, 0.16, 0.5]];

const outlines = coasts.map((ring) => ring.map(([lng, lat]) => [toX(lat), toZ(lng)]));
const lines = alignmentSegments.map((segment) => segment.coordinates.map(([lng, lat]) => [toX(lat), toZ(lng)]));

function distanceToEdges(x: number, z: number, points: number[][], closed: boolean) {
  let nearest = Infinity;
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const a = points[(i || points.length) - 1];
    const b = points[i];
    const ax = a[0];
    const az = a[1];
    const dx = b[0] - ax;
    const dz = b[1] - az;
    const along = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const awayX = x - ax - along * dx;
    const awayZ = z - az - along * dz;
    nearest = Math.min(nearest, awayX * awayX + awayZ * awayZ);
  }
  return Math.sqrt(nearest);
}

/** Positive on land, negative at sea. */
function shoreDistance(x: number, z: number) {
  let result = -Infinity;
  for (const ring of outlines) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      if (ring[i][1] > z !== ring[j][1] > z && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside;
    }
    result = Math.max(result, (inside ? 1 : -1) * distanceToEdges(x, z, ring, true));
  }
  return result;
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const lineDistance = (x: number, z: number) => Math.min(...lines.map((line) => distanceToEdges(x, z, line, false)));

/** Hills are cut into steps, like the layers of a card model. */
function groundHeight(x: number, z: number, shore = shoreDistance(x, z)) {
  if (shore < 0) return Math.max(-0.5, shore * 0.6);
  let hill = 0;
  for (const [lng, lat, height, width] of hills) hill += height * Math.exp(-((x - toX(lat)) ** 2 + (z - toZ(lng)) ** 2) / (2 * width * width));
  if (hill < 0.01) return Math.min(0.08, shore);
  hill *= 2.3 * smooth(0, 1.2, shore) * smooth(0.4, 2.4, lineDistance(x, z));
  const layers = hill / 0.16;
  return Math.min(0.08, shore) + (Math.floor(layers) + smooth(0.6, 1, layers % 1)) * 0.16;
}

/** Always the same sequence, so the town looks the same on every visit. */
function createRandom() {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

let groundCache: ReturnType<typeof measureGround> | undefined;

/** Measured once per visit, because it takes the most time. */
function measureGround() {
  const [minX, maxX, minZ, maxZ, step] = [-22, 30, -14.5, 17, 0.17];
  const columns = Math.round((maxX - minX) / step) + 1;
  const rows = Math.round((maxZ - minZ) / step) + 1;
  const positions = new Float32Array(columns * rows * 3);
  const colors = new Float32Array(columns * rows * 3);
  const index: number[] = [];
  const [deep, shallow, sand, town, low, high] = [SEA, "#a9d8d0", "#efe6cf", "#d9dfc6", "#9dbd8c", "#4f8569"].map((value) => new Color(value));
  const color = new Color();
  for (let row = 0, i = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++, i++) {
      const [x, z] = [minX + column * step, minZ + row * step];
      const shore = shoreDistance(x, z);
      const y = groundHeight(x, z, shore);
      // Water is drawn as almost flat ground whose colour shows the depth. A see-through layer is much slower.
      positions.set([x, y < 0 ? y * 0.1 : y, z], i * 3);
      if (y < 0) color.copy(shallow).lerp(deep, smooth(0, 0.45, -y));
      else if (y < 0.1) color.copy(sand).lerp(town, smooth(0.1, 0.5, shore));
      else color.copy(low).lerp(high, Math.min(1, y / 1.7));
      color.toArray(colors, i * 3);
      if (row && column) index.push(i - columns - 1, i - 1, i, i - columns - 1, i, i - columns);
    }
  }
  return { positions, colors, index };
}

function createGround() {
  const { positions, colors, index } = (groundCache ??= measureGround());
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

type Item = { at: Vector3; size: [number, number, number]; turn?: number; tint?: string };
let townCache: ReturnType<typeof plantTown> | undefined;

/** The road along the east coast, a little inland. */
const coastRoad = new CatmullRomCurve3(
  coasts[0].slice(17).map(([lng, lat], i, all) => place([lng - (i === all.length - 1 ? 0.0045 : 0.0024), lat], 0.085)), false, "centripetal",
);

/** Buildings and trees. Dense around George Town, thinner to the south, never on the line or the road. */
function plantTown() {
  const random = createRandom();
  const road = coastRoad.getSpacedPoints(60).map(({ x, z }) => [x, z]);
  const pick = (colors: string[]) => colors[Math.floor(random() * colors.length)];
  const [houses, towers, trees]: Item[][] = [[], [], []];
  const addTree = (x: number, y: number, z: number, size: number) => trees.push({
    at: new Vector3(x, y + size * 0.6, z), size: [size, size * (0.9 + random() * 0.5), size], turn: random() * 3, tint: pick(["#5d9168", "#6fa173", "#4b7f5e", "#83ae78"]),
  });
  for (let tries = 0; tries < 9000 && houses.length + towers.length < 900; tries++) {
    const mainland = tries % 5 === 0;
    const x = mainland ? -4 + random() * 19 : -7.5 + random() ** 0.6 * 19;
    const z = mainland ? 8 + random() * 6 : -3 + random() * 9;
    const shore = shoreDistance(x, z);
    if (shore < 0.2 || lineDistance(x, z) < 0.42 || groundHeight(x, z, shore) > 0.1 || distanceToEdges(x, z, road, false) < 0.14) continue;
    if (random() < 0.28) {
      addTree(x, 0.08, z, 0.06 + random() * 0.05);
      continue;
    }
    const centre = !mainland && x > 6;
    const turn = Math.floor(random() * 4) * (Math.PI / 2) + random() * 0.25;
    if (random() < (centre ? 0.42 : 0.2)) {
      const height = 0.22 + random() ** 2 * (centre ? 0.75 : 0.34);
      towers.push({ at: new Vector3(x, 0.06, z), size: [0.14 + random() * 0.09, height, 0.14 + random() * 0.09], turn, tint: pick(["#ffffff", "#f4ecdd", "#e6edf0", "#f1e2d3"]) });
    } else houses.push({ at: new Vector3(x, 0.06, z), size: [0.12 + random() * 0.05, 0.06 + random() * 0.04, 0.15 + random() * 0.12], turn, tint: pick(["#fdf8ea", "#f3e6cd", "#e9eef0", "#f6d9c4"]) });
  }
  for (let tries = 0; tries < 6500 && trees.length < 3000; tries++) {
    const [x, z] = [-9 + random() * 25, -12 + random() * 14];
    const y = groundHeight(x, z);
    if (y > 0.16) addTree(x, y - 0.03, z, 0.07 + random() * 0.06);
  }
  return { houses, towers, trees };
}

export type LineScene = {
  /** Resolves after the first picture is drawn. */
  ready: Promise<void>;
  setTarget: (station: string | null) => void;
  setWorks: (positions: Position[]) => void;
  setPaused: (paused: boolean) => void;
  dispose: () => void;
};

/** Draws the model on the canvas and keeps the label beside the train, or beside the chosen station. */
export function createLineScene(canvas: HTMLCanvasElement, label: HTMLElement, still: boolean): LineScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor(SKY);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.fog = new Fog(SKY, 30, 52);
  scene.add(new HemisphereLight("#ffffff", "#9fb9a8", 1.7), new AmbientLight("#ffffff", 0.5));
  const sun = new DirectionalLight("#fff1d6", 2.4);
  sun.position.set(-14, 13, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 1, far: 50 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const paint = (color: string) => new MeshLambertMaterial({ color });
  const [white, teal, navy, amber, red, dark, asphalt] = ["#fbfaf5", TEAL, "#1d3d67", "#e08a1e", "#c9222b", "#39464d", "#8d989a"].map(paint);
  const glass = new MeshPhongMaterial({ color: "#2b4756", specular: "#cfe6ec", shininess: 90 });
  const shiny = new MeshPhongMaterial({ color: "#fdfdfb", specular: "#8d9a9e", shininess: 60 });
  const light = new MeshLambertMaterial({ color: "#fff3c4", emissive: "#ffe9a0" });
  const materials = { white, teal, navy, amber, red, dark, glass, light };
  const add = (geometry: BufferGeometry, material: Material, parent: Object3D = scene) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const helper = new Object3D();
  const tint = new Color();
  const addMany = (geometry: BufferGeometry, material: Material | Material[], items: Item[]) => {
    const mesh = new InstancedMesh(geometry, material, items.length);
    items.forEach(({ at, size, turn = 0, tint: shade }, i) => {
      helper.position.copy(at);
      helper.scale.set(...size);
      helper.rotation.set(0, turn, 0);
      helper.updateMatrix();
      mesh.setMatrixAt(i, helper.matrix);
      if (shade) mesh.setColorAt(i, tint.set(shade));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };

  const addModel = (parts: Parts, parent: Object3D, overrides: Partial<Record<keyof typeof materials, Material>> = {}) => {
    for (const [name, geometry] of Object.entries(parts)) {
      const mesh = add(geometry, { ...materials, ...overrides }[name as keyof typeof materials], parent);
      mesh.castShadow = false;
    }
  };

  add(createGround(), new MeshLambertMaterial({ vertexColors: true }));
  const sea = add(new PlaneGeometry(160, 160), paint(SEA));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.052;
  sea.castShadow = false;

  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const { houses, towers, trees } = (townCache ??= plantTown());
  const facade = new MeshLambertMaterial({ map: createFacade() });
  const plain = paint("#ffffff");
  addMany(box, plain, houses);
  addMany(new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), plain, houses.map(({ at, size, turn }, i) => ({
    at: at.clone().setY(at.y + size[1]), size: [size[0] * 1.18, 0.05, size[2] * 1.12], turn, tint: ["#c4694a", "#b55a40", "#cf8059", "#8c6f62"][i % 4],
  })));
  addMany(box, [facade, facade, plain, plain, facade, facade], towers);
  addMany(new IcosahedronGeometry(1, 0), plain, trees);

  // Coastal road
  const roadSteps = Math.ceil(coastRoad.getLength() / 0.1);
  const roadPieces = Array.from({ length: roadSteps }, (_, step): Item => {
    const tangent = coastRoad.getTangentAt((step + 0.5) / roadSteps);
    return { at: coastRoad.getPointAt((step + 0.5) / roadSteps).setY(0.075), size: [0.1, 0.014, 0.115], turn: Math.atan2(tangent.x, tangent.z) };
  });
  addMany(box, asphalt, roadPieces);
  addMany(box, white, roadPieces.filter((_, step) => step % 3 === 0).map((piece) => ({ ...piece, size: [0.01, 0.018, 0.09] })));

  const ferry = new Group();
  addModel(createFerry(), ferry);
  scene.add(ferry);
  const [ferryIsland, ferryMainland] = [place([100.3485, 5.415]), place([100.3608, 5.4005])];
  const cargoShip = new Group();
  addModel(createCargoShip(), cargoShip);
  cargoShip.position.copy(place([100.349, 5.318]));
  cargoShip.rotation.y = 0.12;
  scene.add(cargoShip);
  // KOMTAR tower
  const komtarAt = place([100.3325, 5.4147]);
  addMany(box, [facade, facade, plain, plain, facade, facade], [{ at: komtarAt, size: [0.46, 0.2, 0.4], tint: "#f4ecdd" }]);
  addMany(new CylinderGeometry(0.13, 0.13, 1, 12).translate(0, 0.5, 0), [facade, plain, plain], [{ at: komtarAt, size: [1, 1.3, 1], tint: "#ffffff" }]);
  addMany(new CylinderGeometry(0.145, 0.145, 1, 12), navy, [{ at: komtarAt.clone().setY(1.3), size: [1, 0.06, 1] }]);

  // Penang Bridge
  const [bridgeStart, bridgeEnd] = [place([100.311, 5.3545], 0.24), place([100.394, 5.3525], 0.24)];
  const bridgeLength = bridgeStart.distanceTo(bridgeEnd);
  const bridge = new Group();
  bridge.position.copy(bridgeStart);
  bridge.lookAt(bridgeEnd);
  scene.add(bridge);
  add(new BoxGeometry(0.14, 0.05, bridgeLength).translate(0, 0, bridgeLength / 2), white, bridge);
  for (const side of [-0.09, 0.09]) for (const along of [0.45, 0.53]) add(new BoxGeometry(0.04, 0.85, 0.05).translate(side, 0.2, bridgeLength * along), white, bridge);
  const cables: BufferGeometry[] = [];
  for (const side of [-0.09, 0.09]) for (const along of [0.45, 0.53]) for (const reach of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
    const height = 0.58 - Math.abs(reach) * 0.12;
    cables.push(new CylinderGeometry(0.006, 0.006, Math.hypot(reach, height), 4).rotateX(-Math.atan2(reach, height)).translate(side, height / 2 + 0.02, bridgeLength * along + reach / 2));
  }
  add(mergeGeometries(cables), white, bridge).castShadow = false;
  cables.forEach((cable) => cable.dispose());
  addMany(box, white, Array.from({ length: 24 }, (_, i) => ({ at: bridgeStart.clone().lerp(bridgeEnd, i / 23).setY(-0.1), size: [0.05, 0.32, 0.05] as [number, number, number] })));

  // The line. Provisional sections have a dashed track.
  const deck = 0.36;
  const curves = alignmentSegments.map((segment) => new CatmullRomCurve3(segment.coordinates.map((position) => place(position, deck)), false, "centripetal"));
  const pillars: Item[] = [];
  curves.forEach((curve, i) => {
    const steps = Math.ceil(curve.getLength() / 0.12);
    const slabs = Array.from({ length: steps }, (_, step) => {
      const tangent = curve.getTangentAt((step + 0.5) / steps);
      return { at: curve.getPointAt((step + 0.5) / steps), turn: Math.atan2(tangent.x, tangent.z) };
    });
    addMany(box, white, slabs.map(({ at, turn }) => ({ at: at.clone().setY(deck - 0.05), size: [0.27, 0.05, 0.13], turn })));
    addMany(box, teal, slabs.filter((_, step) => i === 0 || step % 4 < 2).map(({ at, turn }) => ({ at, size: [0.15, 0.012, 0.13], turn })));
    for (const side of [-0.055, 0.055]) {
      addMany(box, dark, slabs.map(({ at, turn }) => ({ at: at.clone().add(new Vector3(Math.cos(turn) * side, 0.01, -Math.sin(turn) * side)), size: [0.012, 0.014, 0.13], turn })));
    }
    slabs.filter((_, step) => step % 3 === 0).forEach(({ at }) => pillars.push({ at: at.clone().setY(-0.1), size: [0.06, deck + 0.06, 0.06] }));
  });
  addMany(box, white, pillars);

  // The line splits at Macallum, so the train has two routes that share the same track up to there.
  const [island, southern, mainland] = curves;
  const perStop = 60;
  const track = (curve: CatmullRomCurve3) => curve.getPoints((curve.points.length - 1) * perStop);
  const splitStop = island.points.length - 2;
  const shared = [...track(southern), ...track(island).slice(1)];
  const routes = [shared, [...shared.slice(0, (splitStop + 1) * perStop + 1), ...track(mainland).slice(1)]].map((points) => {
    const travelled = [0];
    for (let i = 1; i < points.length; i++) travelled.push(travelled[i - 1] + points[i].distanceTo(points[i - 1]));
    const stops = officialStations.flatMap(({ name, location }) => {
      const at = place(location.coordinates, deck);
      const index = points.findIndex((point) => point.distanceTo(at) < 0.001);
      return index < 0 ? [] : [{ name, at: travelled[index] }];
    }).sort((a, b) => a.at - b.at);
    return { points, travelled, stops, length: travelled[travelled.length - 1] };
  });
  const split = routes[0].travelled[(splitStop + 1) * perStop];
  /** Position on a route, in kilometres from its southern end. */
  function locate(route: number, at: number, result: Vector3) {
    const { points, travelled } = routes[route];
    let [low, high] = [0, points.length - 1];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (travelled[middle] <= at) low = middle;
      else high = middle;
    }
    return result.lerpVectors(points[low], points[high], (at - travelled[low]) / (travelled[high] - travelled[low]));
  }

  const platforms = officialStations.map(({ location }): Item => {
    const at = place(location.coordinates, deck);
    const curve = curves.find((item) => item.points.some((point) => point.distanceTo(at) < 0.001))!;
    const tangent = curve.getTangent(curve.points.findIndex((point) => point.distanceTo(at) < 0.001) / (curve.points.length - 1));
    // Always turn the open side to the camera, whichever way the line was drawn.
    return { at, size: [1, 1, 1], turn: Math.atan2(tangent.x, tangent.z) + (tangent.x < 0 ? Math.PI : 0) };
  });
  for (const [name, geometry] of Object.entries(createStation())) addMany(geometry, materials[name as keyof typeof materials], platforms);

  const cars = [-1, 0, 1].map((offset) => {
    const car = new Group();
    addModel(createCar(offset !== 0), car, { white: shiny });
    scene.add(car);
    return { car, offset: offset * CAR_LENGTH };
  });

  const pin = new Group();
  add(new ConeGeometry(0.16, 0.5, 20).rotateX(Math.PI).translate(0, 0.25, 0), red, pin);
  add(new SphereGeometry(0.2, 20, 14).translate(0, 0.56, 0), red, pin);
  pin.traverse((part) => { part.castShadow = false; });
  pin.visible = false;
  scene.add(pin);
  const works = new Group();
  scene.add(works);
  const crane = createCrane();
  const craneArms: Group[] = [];
  let clock = 0;

  const camera = new PerspectiveCamera(24, 1, 1, 120);
  const focus = new Vector3();
  const [spot, ahead] = [new Vector3(), new Vector3()];
  let [width, height] = [1, 1];
  let [pointer, sway] = [0, 0];

  // The train runs between Silicon Island and Penang Sentral. KOMTAR is on its own branch after Macallum,
  // so the train only goes there when a resident chooses it.
  // A chosen station interrupts the tour. Changing route needs a trip back past the split first.
  let route = 1;
  let current = routes[route].stops[8].at;
  let [from, to, elapsed, duration, wait] = [current, current, 0, 0, 0.8];
  let [nextStop, direction] = [8, 1];
  let afterSplit: { route: number; at: number } | null = null;
  let target: { name: string; at: Vector3 } | null = null;
  let shownName = "";
  const travel = (at: number) => {
    [from, to, elapsed] = [current, at, 0];
    duration = Math.max(0.8, Math.min(5, Math.abs(to - from) * (target ? 0.4 : 1.1)));
  };

  function advance(seconds: number) {
    if (elapsed < duration) {
      elapsed = Math.min(duration, elapsed + seconds);
      const t = elapsed / duration;
      current = from + (to - from) * t * t * (3 - 2 * t);
    } else if (afterSplit) {
      route = afterSplit.route;
      const { at } = afterSplit;
      afterSplit = null;
      travel(at);
    } else if (!target && (wait -= seconds) <= 0) {
      if (route === 0) {
        // Leave the KOMTAR branch. Both routes share their stops up to Macallum.
        if (current < split - CAR_LENGTH * 2) route = 1;
        else direction = -1;
      }
      if (!routes[route].stops[nextStop + direction]) direction = -direction;
      nextStop += direction;
      wait = 1.2;
      travel(routes[route].stops[nextStop].at);
    }
  }

  let state: "preparing" | "ready" | "disposed" = "preparing";
  function draw() {
    if (state !== "ready" || !width || !height) return;
    const { length, stops } = routes[route];
    const middle = Math.max(CAR_LENGTH * 1.5, Math.min(length - CAR_LENGTH * 1.5, current));
    for (const { car, offset } of cars) {
      locate(route, middle + offset - 0.1, ahead);
      locate(route, middle + offset + 0.1, spot);
      car.position.lerpVectors(ahead, spot, 0.5);
      car.lookAt(spot);
      if (offset < 0) car.rotateY(Math.PI);
    }
    locate(route, middle, spot);
    craneArms.forEach((arm, i) => { arm.rotation.y = i * 1.3 + Math.sin(clock * 0.25 + i) * 0.5; });
    // The ferry slows down near each side, then turns back.
    const crossing = 0.5 - 0.5 * Math.cos(clock * 0.16);
    ferry.position.lerpVectors(ferryIsland, ferryMainland, crossing);
    const heading = Math.atan2(-(ferryMainland.z - ferryIsland.z), ferryMainland.x - ferryIsland.x);
    ferry.rotation.y = heading + (Math.sin(clock * 0.16) >= 0 ? 0 : Math.PI);

    // The camera travels with the train. On wide screens the train stays right of the heading.
    const portrait = camera.aspect < 1.3;
    const banner = height < 450;
    const distance = portrait ? 15.5 : banner ? 13 : 14.5;
    const viewWidth = 2 * distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    focus.set(spot.x - (portrait ? 0 : viewWidth * 0.17), portrait ? (banner ? 1.7 : 2.3) : banner ? 0.9 : 1.5, spot.z - 0.6);
    camera.position.set(focus.x + Math.sin(sway) * distance, focus.y + distance * 0.36, focus.z + Math.cos(sway) * distance);
    camera.lookAt(focus);

    const nearest = stops.reduce((best, stop) => (Math.abs(stop.at - current) < Math.abs(best.at - current) ? stop : best));
    const name = target?.name ?? nearest.name;
    // Residents know this area by its town name.
    const text = name === "Penang Sentral" ? "Penang Sentral (Butterworth)" : name;
    if (text !== shownName) label.textContent = shownName = text;
    camera.updateMatrixWorld();
    const anchor = ahead.copy(target ? target.at : spot).setY(target ? 1.45 : 1.1).project(camera);
    const half = label.offsetWidth / 2 + 8;
    const x = Math.max(half, Math.min(width - half, ((anchor.x + 1) / 2) * width));
    label.style.transform = `translate(${x}px, ${((1 - anchor.y) / 2) * height}px) translate(-50%, -100%)`;
    label.style.opacity = "1";
    renderer.render(scene, camera);
  }

  // Slower computers get a slightly softer picture instead of a jerky one.
  let [sharpness, slowFrames, countedFrames] = [renderer.getPixelRatio(), 0, 0];
  function keepSmooth(milliseconds: number) {
    countedFrames++;
    if (milliseconds > 24) slowFrames++;
    if (countedFrames < 60) return;
    if (slowFrames > 30 && sharpness > 0.75) {
      sharpness = Math.max(0.75, sharpness * 0.85);
      renderer.setPixelRatio(sharpness);
    }
    [slowFrames, countedFrames] = [0, 0];
  }

  let [paused, visible, frame, last] = [still, true, 0, 0];
  const moving = () => state === "ready" && visible && (!paused || (!still && target && (elapsed < duration || afterSplit)));
  function tick(now: number) {
    frame = 0;
    const seconds = Math.min(0.05, (now - last) / 1000);
    keepSmooth(now - last);
    last = now;
    advance(seconds);
    if (!paused) clock += seconds;
    sway += (pointer - sway) * Math.min(1, seconds * 3);
    draw();
    start();
  }
  function start() {
    if (!frame && moving()) {
      if (performance.now() - last > 200) last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const resize = new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(canvas.parentElement!);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    start();
  });
  visibility.observe(canvas);
  const onPointer = (event: PointerEvent) => {
    if (event.pointerType === "mouse") pointer = (event.clientX / window.innerWidth - 0.5) * 0.16;
  };
  if (!still) window.addEventListener("pointermove", onPointer, { passive: true });

  // Nothing that casts a shadow moves, so shadows are drawn once.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  pin.visible = true;
  // Preparing the materials in the background keeps the page responsive.
  const ready = renderer.compileAsync(scene, camera).then(() => {
    if (state === "disposed") return;
    state = "ready";
    pin.visible = Boolean(target);
    draw();
    start();
  });

  return {
    ready,
    setTarget(name) {
      const station = officialStations.find((item) => item.name === name);
      if ((station?.name ?? null) === (target?.name ?? null)) return;
      target = station ? { name: station.name, at: place(station.location.coordinates) } : null;
      if (state === "ready") pin.visible = Boolean(target);
      if (target) {
        pin.position.copy(target.at).setY(deck + 0.3);
        const canStay = routes[route].stops.some((stop) => stop.name === target!.name);
        const nextRoute = canStay ? route : 1 - route;
        nextStop = routes[nextRoute].stops.findIndex((stop) => stop.name === target!.name);
        const { at } = routes[nextRoute].stops[nextStop];
        const clear = split - CAR_LENGTH * 2;
        afterSplit = null;
        if (still) [route, current] = [nextRoute, at];
        else if (canStay || current <= clear) {
          route = nextRoute;
          travel(at);
        } else {
          afterSplit = { route: nextRoute, at };
          travel(clear);
        }
      } else wait = 1.4;
      draw();
      start();
    },
    setWorks(positions) {
      works.clear();
      craneArms.length = 0;
      for (const position of positions) {
        const [marker, arm] = [new Group(), new Group()];
        arm.position.y = CRANE_HEIGHT;
        arm.add(new Mesh(crane.arm, amber), new Mesh(crane.load, dark));
        marker.add(new Mesh(crane.mast, amber), arm);
        marker.position.copy(place(position));
        // Works on the line itself are shown just inland, behind the train and clear of the stations.
        while (lineDistance(marker.position.x, marker.position.z) < 0.55) marker.position.z -= 0.05;
        works.add(marker);
        craneArms.push(arm);
      }
      draw();
    },
    setPaused(value) {
      paused = value;
      start();
    },
    dispose() {
      state = "disposed";
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      window.removeEventListener("pointermove", onPointer);
      scene.traverse((part) => {
        if (part instanceof Mesh) {
          part.geometry.dispose();
          for (const material of [part.material].flat()) material.dispose();
        }
        if (part instanceof InstancedMesh) part.dispose();
      });
      facade.map?.dispose();
      Object.values(crane).forEach((geometry) => geometry.dispose());
      sun.dispose();
      renderer.dispose();
    },
  };
}
