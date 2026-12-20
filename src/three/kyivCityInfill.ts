import * as THREE from 'three';
import type { KyivTextureLibrary } from './textures';
import { groundHeightAt, type BoxCollider } from './worldTerrain';
import type { BenchSpot, SharedArchitectureMats } from './maidanAndAndriivskyi';

export interface CityInfillRig {
  dispose: () => void;
}

function createBannerTex(
  title: string,
  subtitle: string,
  bg: string,
  border: string,
  fg: string,
  subFg: string,
  aniso: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.fillStyle = fg;
  ctx.font = 'bold 40px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 76);
  ctx.fillStyle = subFg;
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

function createAptFacadeTex(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle floor panel seams
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  for (let r = 0; r < 6; r++) {
    ctx.fillRect(0, r * 42, 256, 3);
  }
  // Crisp warm/dark window grid
  for (let r = 0; r < 6; r++) {
    for (let col = 0; col < 5; col++) {
      const wx = 12 + col * 48;
      const wy = 10 + r * 42;
      const seed = (r * 13 + col * 7) % 11;
      ctx.fillStyle = seed < 5 ? '#fde68a' : seed === 5 ? '#fef3c7' : '#1e293b';
      ctx.fillRect(wx, wy, 28, 22);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, 28, 22);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

interface TransformEntry {
  x: number;
  y: number;
  z: number;
  rotY?: number;
  scale?: number;
}

interface CarEntry {
  x: number;
  y: number;
  z: number;
  rotY: number;
  color: number;
}

export function buildKyivCityInfill(
  scene: THREE.Scene,
  textures: KyivTextureLibrary,
  colliders: BoxCollider[],
  benchSpots: BenchSpot[],
  mats: SharedArchitectureMats,
): CityInfillRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const makeMat = (p: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(p));

  const root = new THREE.Group();
  root.name = 'KyivCityInfill';

  const aniso = Math.min(textures.snowGround.anisotropy || 4, 4);

  const asphaltMat = makeMat({
    map: textures.asphaltClean,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.04,
    color: 0x475569,
    roughness: 0.9,
  });
  const curbMat = makeMat({ color: 0xe2e8f0, roughness: 0.72 });
  const dashMat = makeMat({ color: 0xf8fafc, roughness: 0.6 });
  const parkAlleyMat = makeMat({
    map: textures.cobblestoneSnow,
    color: 0xdbe4ef,
    roughness: 0.86,
  });
  const fenceWoodMat = mats.warmWoodMat;
  const darkMetalMat = mats.darkIronMat;
  const glassShelterMat = makeMat({
    color: 0x93c5fd,
    transparent: true,
    opacity: 0.34,
    roughness: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const busBlueMat = makeMat({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.45, roughness: 0.4 });
  const kioskBodyMat = makeMat({ color: 0xfef3c7, roughness: 0.65 });
  const kioskRoofMat = makeMat({ color: 0x0f766e, roughness: 0.5 });
  const carGlassMat = makeMat({ color: 0x1e293b, roughness: 0.25, metalness: 0.5 });
  const carWheelMat = makeMat({ color: 0x0f172a, roughness: 0.85 });
  const goldStarMat = makeMat({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.2 });

  // Collectors for GPU-friendly instancing across all 3 belts
  const pines: TransformEntry[] = [];
  const lamps: TransformEntry[] = [];
  const benches: TransformEntry[] = [];
  const fences: TransformEntry[] = [];
  const dashes: Array<{ x: number; y: number; z: number; alongX: boolean }> = [];
  const cars: CarEntry[] = [];

  const addRoad = (cx: number, cz: number, w: number, l: number, y: number, alongX: boolean) => {
    const road = new THREE.Mesh(
      track(new THREE.BoxGeometry(alongX ? l : w, 0.12, alongX ? w : l)),
      asphaltMat,
    );
    road.position.set(cx, y - 0.03, cz);
    road.receiveShadow = true;
    root.add(road);

    const step = 9.0;
    const half = l * 0.5 - 4.0;
    for (let d = -half; d <= half; d += step) {
      dashes.push({
        x: alongX ? cx + d : cx,
        y: y + 0.036,
        z: alongX ? cz : cz + d,
        alongX,
      });
    }
  };

  const addRoundabout = (cx: number, cz: number, y: number, outerR = 13.5, innerR = 6.2, accentStar = false) => {
    const ring = new THREE.Mesh(track(new THREE.RingGeometry(innerR, outerR, 32)), asphaltMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(cx, y + 0.038, cz);
    ring.receiveShadow = true;

    const curbOuter = new THREE.Mesh(track(new THREE.RingGeometry(outerR, outerR + 0.65, 32)), curbMat);
    curbOuter.rotation.x = -Math.PI * 0.5;
    curbOuter.position.set(cx, y + 0.042, cz);

    const island = new THREE.Mesh(track(new THREE.CylinderGeometry(innerR, innerR + 0.35, 0.36, 24)), mats.snowMat);
    island.position.set(cx, y + 0.18, cz);
    island.receiveShadow = true;

    const islandCurb = new THREE.Mesh(track(new THREE.TorusGeometry(innerR, 0.24, 6, 28)), curbMat);
    islandCurb.rotation.x = Math.PI * 0.5;
    islandCurb.position.set(cx, y + 0.28, cz);

    root.add(ring, curbOuter, island, islandCurb);

    // Centerpiece festive pine on roundabout island
    pines.push({ x: cx, y: y + 0.34, z: cz, scale: 1.55 });
    if (accentStar) {
      const star = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.5, 0)), goldStarMat);
      star.position.set(cx, y + 8.6, cz);
      root.add(star);
    }
    colliders.push({
      minX: cx - innerR * 0.72,
      maxX: cx + innerR * 0.72,
      minZ: cz - innerR * 0.72,
      maxZ: cz + innerR * 0.72,
      maxY: 4.0,
    });
  };

  const addParkAlley = (cx: number, cz: number, length: number, width: number, y: number, alongX: boolean) => {
    const slab = new THREE.Mesh(
      track(new THREE.BoxGeometry(alongX ? length : width, 0.08, alongX ? width : length)),
      parkAlleyMat,
    );
    slab.position.set(cx, y + 0.02, cz);
    slab.receiveShadow = true;
    root.add(slab);

    const count = Math.max(2, Math.floor(length / 18));
    for (let i = 0; i < count; i++) {
      const offset = -length * 0.5 + 9 + i * 18;
      const side = i % 2 === 0 ? 1 : -1;
      const lx = alongX ? cx + offset : cx + side * (width * 0.5 + 0.8);
      const lz = alongX ? cz + side * (width * 0.5 + 0.8) : cz + offset;
      lamps.push({ x: lx, y, z: lz, rotY: alongX ? (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (side > 0 ? Math.PI : 0) });

      const bx = alongX ? cx + offset + 3.2 : cx - side * (width * 0.5 + 0.7);
      const bz = alongX ? cz - side * (width * 0.5 + 0.7) : cz + offset + 3.2;
      const rotY = alongX ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      benches.push({ x: bx, y, z: bz, rotY });
      benchSpots.push({ x: bx, y, z: bz, yaw: rotY });
    }

    // Low decorative park fencing segments on both sides
    const segStep = 7.0;
    for (let d = -length * 0.5 + 3.5; d <= length * 0.5 - 3.5; d += segStep) {
      for (const s of [-1, 1]) {
        fences.push({
          x: alongX ? cx + d : cx + s * (width * 0.5 + 1.5),
          y,
          z: alongX ? cz + s * (width * 0.5 + 1.5) : cz + d,
          rotY: alongX ? 0 : Math.PI * 0.5,
        });
      }
    }
  };

  const addBusStop = (x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.1, 2.8)), curbMat);
    pad.position.set(0, 0.05, 0);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(4.8, 0.18, 2.1)), busBlueMat);
    roof.position.set(0, 2.65, -0.1);
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 2.3, 0.1)), glassShelterMat);
    back.position.set(0, 1.4, -1.0);
    const sideL = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 2.3, 1.8)), glassShelterMat);
    sideL.position.set(-2.2, 1.4, -0.15);
    const sideR = sideL.clone();
    sideR.position.x = 2.2;
    [-2.2, 2.2].forEach((px) => {
      const p = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 2.65, 0.12)), darkMetalMat);
      p.position.set(px, 1.32, 0.85);
      const pb = p.clone();
      pb.position.z = -1.0;
      g.add(p, pb);
    });
    const bench = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 0.12, 0.48)), fenceWoodMat);
    bench.position.set(0, 0.55, -0.62);
    const signPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6)), darkMetalMat);
    signPole.position.set(2.9, 1.6, 0.6);
    const signBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.75, 0.12)), busBlueMat);
    signBox.position.set(2.9, 3.05, 0.6);
    g.add(pad, roof, back, sideL, sideR, bench, signPole, signBox);
    root.add(g);
  };

  const addKiosk = (x: number, y: number, z: number, rotY: number, title: string, sub: string) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 2.8, 3.2)), kioskBodyMat);
    body.position.y = 1.4;
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(5.1, 0.42, 3.9)), kioskRoofMat);
    roof.position.y = 2.95;
    const win = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 1.15, 0.12)), mats.warmGlassMat);
    win.position.set(0, 1.55, 1.62);
    const tex = track(createBannerTex(title, sub, '#064e3b', '#34d399', '#fef08a', '#ecfdf5', aniso));
    const sign = new THREE.Mesh(
      track(new THREE.BoxGeometry(4.1, 0.78, 0.18)),
      makeMat({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.58 }),
    );
    sign.position.set(0, 2.55, 1.72);
    g.add(body, roof, win, sign);
    root.add(g);
    colliders.push({
      minX: x - 2.3,
      maxX: x + 2.3,
      minZ: z - 1.9,
      maxZ: z + 1.9,
      maxY: 3.3,
    });
  };

  const addBillboard = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    title: string,
    sub: string,
    bg: string,
    border: string,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.24, 5.8, 8)), darkMetalMat);
    pole.position.y = 2.9;
    const tex = track(createBannerTex(title, sub, bg, border, '#ffffff', '#e2e8f0', aniso));
    const boardMat = makeMat({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.52 });
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 2.8, 0.3)), boardMat);
    board.position.y = 6.2;
    g.add(pole, board);
    root.add(g);
    colliders.push({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, maxY: 5.8 });
  };

  const addParkingPocket = (cx: number, cz: number, y: number, count: number, alongX: boolean) => {
    const pocketW = alongX ? count * 3.4 + 3.0 : 7.6;
    const pocketD = alongX ? 7.6 : count * 3.4 + 3.0;
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(pocketW, 0.08, pocketD)), asphaltMat);
    pad.position.set(cx, y + 0.015, cz);
    pad.receiveShadow = true;
    root.add(pad);

    const palette = [0xdc2626, 0x2563eb, 0xf8fafc, 0x0f172a, 0xeab308, 0x059669, 0x7c3aed, 0x64748b];
    for (let i = 0; i < count; i++) {
      const off = -(count - 1) * 0.5 * 3.4 + i * 3.4;
      cars.push({
        x: alongX ? cx + off : cx,
        y: y + 0.055,
        z: alongX ? cz : cz + off,
        rotY: alongX ? 0 : Math.PI * 0.5,
        color: palette[(i + Math.abs(Math.round(cx + cz))) % palette.length],
      });
    }
  };

  // =========================================================================
  // 1. SOUTH BELT: ГОЛОСІЇВСЬКИЙ ПАРК-КОРИДОР (x: -180..185, z: -896..-764)
  // =========================================================================
  const sy = 0.08;
  // Wide E-W boulevard behind ЖК «Веселка» linking Respublika south toward Dnipro
  addRoad(0, -868, 11.0, 368, sy, true);
  // N-S links up toward Ocean Plaza / Holosiiv & Dnipro bank
  addRoad(-48, -802, 10.5, 134, sy, false);
  addRoad(132, -812, 10.5, 116, sy, false);
  addRoundabout(-48, -868, sy, 13.0, 5.8, false);
  addRoundabout(38, -868, sy, 13.5, 6.2, true);
  addRoundabout(184, -868, sy, 11.5, 5.0, false); // clean east river turnaround
  addParkAlley(44, -840, 152, 5.4, sy, true);
  addBusStop(-4, sy, -876.2, 0);
  addBusStop(92, sy, -859.8, Math.PI);
  addParkingPocket(8, -851, sy, 6, true);
  addKiosk(38, sy, -848, Math.PI, 'ГОЛОСІЇВСЬКА КАВА', 'Чай · Глінтвейн · Пончики');
  addBillboard(-96, sy, -878, 0, 'ТРЦ «RESPUBLIKA PARK»', 'Зима · Neopolis · Фудкорт', '#064e3b', '#34d399');
  addBillboard(86, sy, -878, 0, 'КИЇВ · ГОЛОСІЇВ', 'Парк · Озера · Колиба', '#0f172a', '#fde047');

  // Forest belt east of Metro Vasylkivska & along south border (avoiding roads, roundabouts, metro viaduct & park alley!)
  for (let x = -40; x <= 178; x += 14) {
    for (let z = -898; z <= -774; z += 15) {
      const hash = Math.abs(Math.sin(x * 12.989 + z * 78.233) * 43758.5453) % 1;
      if (hash > 0.62) continue;
      const px = x + (hash - 0.3) * 6;
      const pz = z + ((hash * 7.3) % 1 - 0.5) * 6;
      // Keep roads, roundabouts, parking, alley, kiosks & metro viaduct (z:-834..-798) clear
      if (Math.abs(pz + 868) < 10.5) continue;
      if (Math.abs(px + 48) < 9.5 || Math.abs(px - 132) < 9.5) continue;
      if (Math.hypot(px + 48, pz + 868) < 17 || Math.hypot(px - 38, pz + 868) < 17.5) continue;
      if (Math.abs(pz + 840) < 7.0 && px >= -38 && px <= 126) continue;
      if (pz > -834 && pz < -798 && px > -68 && px < 168) continue;
      if (px > 142 && pz > -785) continue;
      if (Math.abs(px - 8) < 14 && Math.abs(pz + 851) < 8) continue;
      if (Math.abs(px - 38) < 7 && Math.abs(pz + 848) < 7) continue;
      if (px > -36 && px < 126 && pz > -770) continue; // Holosiiv forest starts north of -764
      pines.push({ x: px, y: sy, z: pz, scale: 0.92 + hash * 0.72 });
    }
  }
  // Framing pines along south perimeter behind ЖК «Веселка» & Respublika Park
  for (let x = -278; x <= -68; x += 18) {
    pines.push({ x, y: sy, z: -892, scale: 1.05 + (Math.abs(x) % 5) * 0.08 });
  }
  // Street lamps along Голосіївський проспект
  for (let x = -168; x <= 168; x += 28) {
    if (Math.abs(x + 48) < 16 || Math.abs(x - 38) < 16) continue;
    lamps.push({ x, y: sy, z: -874.5, rotY: Math.PI * 0.5 });
  }

  // =========================================================================
  // 2. LEFT BANK BELT: ДАРНИЦЬКИЙ КОРИДОР (Comfort Town <-> Boryspil)
  // =========================================================================
  const ly = 0.04;
  // Flat snowy terrain apron cleanly joining Comfort Town (z=-172) to Boryspil (z=-35)
  const leftBankApron = new THREE.Mesh(track(new THREE.BoxGeometry(200, 0.24, 140)), mats.snowMat);
  leftBankApron.position.set(324, -0.1, -104);
  leftBankApron.receiveShadow = true;
  root.add(leftBankApron);

  // Extension of x = 300 boulevard north from Comfort Town to Boryspil approach
  addRoad(300, -109, 11.0, 128, ly, false);
  // East-west Darnytsia cross avenue
  addRoad(326, -108, 10.5, 168, ly, true);
  addRoundabout(300, -108, ly, 13.5, 6.2, true);
  addRoundabout(242, -108, ly, 10.5, 4.4, false);
  addRoundabout(410, -108, ly, 10.5, 4.4, false);
  addRoundabout(300, -45, ly, 10.5, 4.4, false);
  addParkAlley(326, -138, 144, 5.4, ly, true);
  addBusStop(348, ly, -99.8, Math.PI);
  addBusStop(268, ly, -116.2, 0);
  addParkingPocket(332, -120, ly, 6, true);
  addKiosk(276, ly, -121, 0, 'ДАРНИЦЬКА ПЕКАРНЯ', 'Кава · Випічка · Сніданок');
  addBillboard(356, ly, -118, 0, 'ЖК «КОМФОРТ ТАУН»', 'Яскравий квартал ← ПРЯМО', '#1e1b4b', '#facc15');
  addBillboard(322, ly, -74, Math.PI, 'АЕРОПОРТ БОРИСПІЛЬ', 'KBP · Виїзд прямо →', '#0c4a6e', '#38bdf8');

  // Darnytsia forest belt & airfield sound-buffer pines (stays south of Boryspil runway z >= -35!)
  for (let x = 236; x <= 408; x += 14) {
    for (let z = -164; z <= -50; z += 14) {
      const hash = Math.abs(Math.sin(x * 31.7 + z * 19.3) * 43758.5453) % 1;
      if (hash > 0.65) continue;
      const px = x + (hash - 0.3) * 5;
      const pz = z + ((hash * 5.7) % 1 - 0.5) * 5;
      if (Math.abs(px - 300) < 10.5 || Math.abs(pz + 108) < 10.0) continue;
      if (Math.hypot(px - 300, pz + 108) < 17.5) continue;
      if (Math.abs(pz + 138) < 7.0 && px >= 252 && px <= 400) continue;
      if (Math.abs(px - 332) < 14 && Math.abs(pz + 120) < 8) continue;
      if (Math.abs(px - 276) < 7 && Math.abs(pz + 121) < 7) continue;
      if (pz < -158 && px > 274 && px < 394) continue;
      pines.push({ x: px, y: ly, z: pz, scale: 0.9 + hash * 0.68 });
    }
  }
  for (let z = -162; z <= -54; z += 26) {
    if (Math.abs(z + 108) < 16) continue;
    lamps.push({ x: 307.2, y: ly, z, rotY: 0 });
  }

  // =========================================================================
  // 3. NORTH BELT: ПОЧАЙНА-ПАРК (Podil / TV Tower <-> Obolon)
  // =========================================================================
  const ny = 0.02;
  // Extend existing z = 408 road flush from x = -156.5 to x = -48 & link north-south along x = -98
  addRoad(-102.25, 408, 9.5, 108.5, ny, true);
  addRoad(-98, 400.5, 9.5, 100, ny, false); // spans z=350.5..450.5 flush into z=355 and z=446
  addRoundabout(-98, 408, ny, 12.0, 5.4, false);
  addParkAlley(-102, 382, 74, 5.0, ny, true);
  addBusStop(-122, ny, 415.8, Math.PI);
  addParkingPocket(-120, 395, ny, 5, true);
  addKiosk(-78, ny, 394, Math.PI, 'ПОЧАЙНА · КАВА', 'Гарячий шоколад · Круасани');
  addBillboard(-134, ny, 420, 0, 'ОБОЛОНЬ · НАБЕРЕЖНА', 'Парк Наталка · Прямо →', '#0f172a', '#38bdf8');
  addBillboard(-72, ny, 420, 0, 'КИЇВСЬКА ТЕЛЕВЕЖА', 'Оглядовий майданчик ←', '#3b0764', '#f472b6');

  for (let x = -142; x <= -68; x += 12) {
    for (let z = 364; z <= 436; z += 12) {
      const hash = Math.abs(Math.sin(x * 17.3 + z * 53.9) * 43758.5453) % 1;
      if (hash > 0.62) continue;
      const px = x + (hash - 0.3) * 4;
      const pz = z + ((hash * 4.1) % 1 - 0.5) * 4;
      if (Math.abs(px + 98) < 9.0 || Math.abs(pz - 408) < 9.0) continue;
      if (Math.hypot(px + 98, pz - 408) < 16.0) continue;
      if (Math.abs(pz - 382) < 6.5 && px >= -140 && px <= -62) continue;
      if (Math.abs(px + 120) < 12 && Math.abs(pz - 395) < 7.5) continue;
      if (Math.abs(px + 78) < 6.5 && Math.abs(pz - 394) < 6.5) continue;
      if (px > -72) continue; // Keep clear of metro viaduct near x=-64..-54
      pines.push({ x: px, y: ny, z: pz, scale: 0.88 + hash * 0.58 });
    }
  }
  for (let x = -140; x <= -64; x += 26) {
    if (Math.abs(x + 98) < 14) continue;
    lamps.push({ x, y: ny, z: 414.2, rotY: Math.PI * 0.5 });
  }

  // =========================================================================
  // 3B. НАЦІОНАЛЬНИЙ ЦИРК УКРАЇНИ ТА ПЛОЩА ПЕРЕМОГИ (ГАЛИЦЬКА)
  //     Fills the huge empty flat plain between Vokzalna, Zhuliany & KPI/KNU!
  //     (x: -356..-182, z: -128..10, y = 0.02)
  // =========================================================================
  const cy = 0.02;
  // Connecting roads well clear west of the diagonal Vokzalna -> Universytet metro viaduct!
  addRoad(-318, -61, 11.5, 148, cy, false);
  addRoad(-298, -64, 10.5, 118, cy, true);
  // Crisp turnaround roundabouts so none of the Victory Sq boulevards cut off abruptly in snow
  addRoundabout(-318, -135, cy, 10.5, 4.4, false);
  addRoundabout(-318, 13, cy, 10.5, 4.4, false);
  addRoundabout(-357, -64, cy, 10.0, 4.2, false);
  addRoundabout(-239, -64, cy, 10.0, 4.2, false);
  // Close outer city road ends across ALL districts so no avenue cuts off abruptly into snow!
  addRoundabout(-222, 446, ny, 10.8, 4.5, false);      // Pushcha west boulevard turnaround
  addRoundabout(58, 570, ny, 11.2, 4.8, false);       // Obolon / Kyiv Sea waterfront turnaround
  addRoundabout(132, -754, sy, 10.2, 4.2, false);     // Holosiiv forest north end turnaround
  addRoundabout(-340, -742, sy, 10.5, 4.4, false);    // Respublika Park north-west bypass turnaround
  addRoundabout(-296, -868, sy, 10.5, 4.4, false);    // Respublika Park south-west bypass turnaround
  addRoundabout(-259, -268, cy, 10.5, 4.4, false);    // Zhuliany airport drop-off turnaround outside east door
  addRoundabout(220, 186, ly, 10.2, 4.2, false);      // Boryspil approach west turnaround
  addRoundabout(265, 186, ly, 10.2, 4.2, false);      // Boryspil terminal drop-off turnaround outside west door
  // Victory Square (Galitska) grand roundabout with tall 26m Victory Obelisk!
  const vSqX = -318;
  const vSqZ = -64;
  addRoundabout(vSqX, vSqZ, cy, 17.0, 7.4, false);
  const obeliskPed = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 2.2, 5.6)), curbMat);
  obeliskPed.position.set(vSqX, cy + 1.4, vSqZ);
  const obeliskShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 1.85, 22.5, 4)), curbMat);
  obeliskShaft.position.set(vSqX, cy + 13.6, vSqZ);
  obeliskShaft.rotation.y = Math.PI * 0.25;
  const obeliskStar = new THREE.Mesh(track(new THREE.OctahedronGeometry(1.4, 0)), goldStarMat);
  obeliskStar.position.set(vSqX, cy + 25.8, vSqZ);
  const obeliskRing = new THREE.Mesh(track(new THREE.TorusGeometry(4.2, 0.22, 8, 28)), goldStarMat);
  obeliskRing.rotation.x = Math.PI * 0.5;
  obeliskRing.position.set(vSqX, cy + 2.6, vSqZ);
  root.add(obeliskPed, obeliskShaft, obeliskStar, obeliskRing);

  // National Circus of Ukraine Rotunda at (-268, cy, -64)
  const cirX = -268;
  const cirZ = -64;
  const cirPlaza = new THREE.Mesh(track(new THREE.CylinderGeometry(24, 24.8, 0.22, 36)), parkAlleyMat);
  cirPlaza.position.set(cirX, cy + 0.08, cirZ);
  cirPlaza.receiveShadow = true;
  const cirBodyMat = makeMat({ color: 0xfef3c7, roughness: 0.62 });
  const cirDomeMat = makeMat({ color: 0x0f766e, roughness: 0.38, metalness: 0.32 });
  const cirTrimMat = makeMat({ color: 0xd97706, emissive: 0xb45309, emissiveIntensity: 0.35, roughness: 0.35 });
  const cirBody = new THREE.Mesh(track(new THREE.CylinderGeometry(14.6, 15.0, 9.4, 28)), cirBodyMat);
  cirBody.position.set(cirX, cy + 4.88, cirZ);
  const cirCornice = new THREE.Mesh(track(new THREE.CylinderGeometry(15.6, 15.6, 0.85, 28)), curbMat);
  cirCornice.position.set(cirX, cy + 9.75, cirZ);
  const cirGoldBand = new THREE.Mesh(track(new THREE.TorusGeometry(15.4, 0.28, 8, 32)), cirTrimMat);
  cirGoldBand.rotation.x = Math.PI * 0.5;
  cirGoldBand.position.set(cirX, cy + 9.2, cirZ);
  const cirDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(14.2, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    cirDomeMat,
  );
  cirDome.position.set(cirX, cy + 9.9, cirZ);
  cirDome.scale.set(1, 0.66, 1);
  const cirSpire = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.45, 4.2, 8)), goldStarMat);
  cirSpire.position.set(cirX, cy + 21.0, cirZ);
  const cirSpireStar = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.85, 0)), goldStarMat);
  cirSpireStar.position.set(cirX, cy + 23.4, cirZ);
  root.add(cirPlaza, cirBody, cirCornice, cirGoldBand, cirDome, cirSpire, cirSpireStar);

  // Classical portico facing west toward Victory Square
  const porticoRoof = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 1.0, 12.6)), curbMat);
  porticoRoof.position.set(cirX - 15.4, cy + 7.2, cirZ);
  const porticoDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 5.2, 8.2)), mats.warmGlassMat);
  porticoDoor.position.set(cirX - 14.5, cy + 2.8, cirZ);
  const cirSignTex = track(
    createBannerTex('НАЦІОНАЛЬНИЙ ЦИРК', 'Площа Перемоги · Київ · Шоу-програма', '#7c2d12', '#facc15', '#fef9c3', '#fde68a', aniso),
  );
  const cirSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.32, 2.1, 11.4)),
    makeMat({ map: cirSignTex, emissiveMap: cirSignTex, emissive: 0xffffff, emissiveIntensity: 0.72 }),
  );
  cirSign.position.set(cirX - 18.2, cy + 7.6, cirZ);
  cirSign.rotation.y = Math.PI;
  root.add(porticoRoof, porticoDoor, cirSign);

  // Fluted perimeter columns around Circus rotunda (16 instanced columns = 1 draw call!)
  const cirColGeo = track(new THREE.CylinderGeometry(0.38, 0.44, 9.2, 8));
  const cirColInst = new THREE.InstancedMesh(cirColGeo, curbMat, 16);
  const cirDummy = new THREE.Object3D();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    cirDummy.position.set(cirX + Math.cos(a) * 15.1, cy + 4.8, cirZ + Math.sin(a) * 15.1);
    cirDummy.rotation.set(0, 0, 0);
    cirDummy.scale.setScalar(1);
    cirDummy.updateMatrix();
    cirColInst.setMatrixAt(i, cirDummy.matrix);
  }
  cirColInst.instanceMatrix.needsUpdate = true;
  root.add(cirColInst);
  colliders.push({
    minX: cirX - 15.2,
    maxX: cirX + 15.2,
    minZ: cirZ - 15.2,
    maxZ: cirZ + 15.2,
    maxY: 16.0,
  });

  // Winter festive fair chalets, Christmas tree, parking, bus stop & pines framing the square
  addKiosk(cirX - 24, cy, cirZ - 20, 0, 'ЦИРК · КВИТКИ', 'Каса · Сувеніри · Попкорн');
  addKiosk(cirX - 24, cy, cirZ + 20, Math.PI, 'ЗИМОВИЙ ЯРМАРОК', 'Глінтвейн · Пряники · Чай');
  addKiosk(cirX + 2, cy, cirZ - 28, 0, 'ГАЛИЦЬКА КАВА', 'Капучино · Круасани');
  addKiosk(cirX + 2, cy, cirZ + 28, Math.PI, 'СОЛОДКА ВАТА', 'Яблука в карамелі · Смаколики');
  addParkingPocket(-340, -90, cy, 6, false);
  addBusStop(-309, cy, -32, -Math.PI * 0.5);
  addBillboard(-292, cy, -108, 0, 'ПЛОЩА ПЕРЕМОГИ', 'Національний Цирк · Вокзал', '#4c1d95', '#facc15');

  // Festive square pine tree between Circus portico & Victory Square
  pines.push({ x: -293, y: cy, z: -64, scale: 1.8 });
  const cTreeStar = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.65, 0)), goldStarMat);
  cTreeStar.position.set(-293, cy + 10.2, -64);
  root.add(cTreeStar);

  // Benches, lamps & surrounding pine grove framing the Circus square cleanly
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    if (Math.cos(a) < -0.72) continue;
    const bx = cirX + Math.cos(a) * 20.5;
    const bz = cirZ + Math.sin(a) * 20.5;
    benches.push({ x: bx, y: cy, z: bz, rotY: -a + Math.PI * 0.5 });
    benchSpots.push({ x: bx, y: cy, z: bz, yaw: -a + Math.PI * 0.5 });
    lamps.push({ x: cirX + Math.cos(a) * 22.8, y: cy, z: cirZ + Math.sin(a) * 22.8, rotY: -a });
  }
  for (let x = -356; x <= -234; x += 15) {
    for (let z = -118; z <= -10; z += 16) {
      const h = Math.abs(Math.sin(x * 19.3 + z * 41.7) * 43758.5453) % 1;
      if (h > 0.55) continue;
      if (Math.hypot(x - cirX, z - cirZ) < 32) continue;
      if (Math.hypot(x - vSqX, z - vSqZ) < 21) continue;
      if (Math.abs(z + 64) < 11) continue;
      if (Math.abs(x + 318) < 13) continue;
      if (Math.abs(x + 340) < 9 && Math.abs(z + 90) < 14) continue;
      if (Math.abs(x - (cirX - 24)) < 8 && Math.abs(Math.abs(z - cirZ) - 20) < 8) continue;
      if (Math.abs(x - (cirX + 2)) < 8 && Math.abs(Math.abs(z - cirZ) - 28) < 8) continue;
      // Keep diagonal Vokzalna -> Universytet metro viaduct clear
      const metroX = -208 + ((z + 96) / 108) * -62;
      if (Math.abs(x - metroX) < 14) continue;
      pines.push({ x, y: cy, z, scale: 0.92 + h * 0.65 });
    }
  }
  for (let z = -124; z <= 4; z += 24) {
    if (Math.abs(z + 64) < 20) continue;
    lamps.push({ x: -310.5, y: cy, z, rotY: 0 });
  }

  // =========================================================================
  // 4. AUTOMATIC CITY-WIDE BACKGROUND BLOCK GENERATOR (InstancedMesh!)
  //    Fills remaining empty lots across West, South, North & Left Bank
  //    while strictly avoiding all existing colliders, roads, parks, rivers,
  //    hills, metro viaducts, bridges & both airport runways!
  // =========================================================================
  interface ExBox {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }
  const EXCL: ExBox[] = [
    // Historic Center, Podil, Khreshchatyk, Trukhaniv, Dnipro & Islands
    { minX: -118, maxX: 248, minZ: -420, maxZ: 430 },
    // Dnipro River channel north & south
    { minX: 26, maxX: 256, minZ: -660, maxZ: 640 },
    // Zhuliany Airport (IEV) & approaches
    { minX: -415, maxX: -258, minZ: -408, maxZ: -108 },
    // Boryspil Airport (KBP) & approaches
    { minX: 242, maxX: 452, minZ: -48, maxZ: 288 },
    // Core right-bank districts
    { minX: -164, maxX: -56, minZ: -494, maxZ: -214 }, // Opera / Teatralna / St. Nicholas
    { minX: -282, maxX: -146, minZ: -224, maxZ: -126 }, // Vokzalna / Railway
    { minX: -234, maxX: -122, minZ: -404, maxZ: -306 }, // VDNG
    { minX: -254, maxX: -102, minZ: -558, maxZ: -410 }, // Feofania
    { minX: -372, maxX: -256, minZ: -566, maxZ: -418 }, // Protasiv Yar
    { minX: -142, maxX: 6, minZ: -756, maxZ: -502 }, // Ocean Plaza / Demiivska
    { minX: -308, maxX: -168, minZ: -730, maxZ: -602 }, // Pirogovo
    { minX: -34, maxX: 134, minZ: -770, maxZ: -620 }, // Holosiiv Forest
    { minX: 10, maxX: 214, minZ: -624, maxZ: -388 }, // Botanical Garden & Vydubychi
    { minX: -184, maxX: -50, minZ: -860, maxZ: -716 }, // Rainbow JK & Vasylkivska
    { minX: -396, maxX: -180, minZ: -876, maxZ: -728 }, // Respublika Park, Roller Coaster «Kyiv Loop» & bypass road
    { minX: -278, maxX: -158, minZ: 194, maxZ: 294 }, // Kyiv Zoo
    { minX: -444, maxX: -166, minZ: 122, maxZ: 280 }, // Mamayeva Sloboda
    { minX: -384, maxX: -168, minZ: 2, maxZ: 130 }, // Shevchenko Park / KNU / KPI
    { minX: -198, maxX: -150, minZ: 332, maxZ: 378 }, // TV Tower
    { minX: -362, maxX: -246, minZ: 316, maxZ: 422 }, // Babi Yar
    { minX: -268, maxX: -214, minZ: 280, maxZ: 444 }, // Pushcha-Vodytsia tram
    { minX: -180, maxX: -106, minZ: 438, maxZ: 534 }, // Outskirts Pagorby JK
    { minX: 10, maxX: 252, minZ: 430, maxZ: 604 }, // Obolon / Natalka / Island
    { minX: -120, maxX: -64, minZ: 322, maxZ: 354 }, // Taras Shevchenko metro
    // Left bank districts
    { minX: 266, maxX: 404, minZ: -274, maxZ: -164 }, // Comfort Town
    { minX: 212, maxX: 460, minZ: -524, maxZ: -266 }, // Osokorky / Pozniaky / River Mall
    { minX: 284, maxX: 496, minZ: -648, maxZ: -502 }, // TEC-5
    { minX: 426, maxX: 540, minZ: 116, maxZ: 234 }, // Kyoto Park
    { minX: 402, maxX: 552, minZ: 208, maxZ: 336 }, // Art-Zavod
    { minX: 234, maxX: 556, minZ: 324, maxZ: 604 }, // Troieshchyna
    { minX: 138, maxX: 250, minZ: 254, maxZ: 368 }, // Muromets X-Park
    // Manual infill corridor roads, alleys, roundabouts & pockets
    { minX: -198, maxX: 198, minZ: -886, maxZ: -850 },
    { minX: -66, maxX: -30, minZ: -886, maxZ: -724 },
    { minX: 116, maxX: 150, minZ: -886, maxZ: -744 },
    { minX: -50, maxX: 138, minZ: -850, maxZ: -802 }, // South park alley & metro viaduct clearance
    { minX: 140, maxX: 230, minZ: -785, maxZ: -510 }, // SE metro viaduct corridor
    { minX: -20, maxX: 52, minZ: -864, maxZ: -838 },
    { minX: 280, maxX: 320, minZ: -182, maxZ: -34 },
    { minX: 234, maxX: 422, minZ: -130, maxZ: -86 },
    { minX: 242, maxX: 410, minZ: -152, maxZ: -124 },
    { minX: 264, maxX: 352, minZ: -134, maxZ: -108 },
    { minX: -158, maxX: -42, minZ: 390, maxZ: 426 },
    { minX: -116, maxX: -80, minZ: 346, maxZ: 450 },
    { minX: -148, maxX: -56, minZ: 368, maxZ: 394 },
    // National Circus & Victory Square corridor
    { minX: -362, maxX: -180, minZ: -128, maxZ: 12 },
    // East bank south waterfront buffer
    { minX: 188, maxX: 222, minZ: -910, maxZ: -360 },
  ];

  interface AptEntry {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    rotY: number;
    color: number;
  }
  interface GarageEntry {
    x: number;
    y: number;
    z: number;
    rotY: number;
    color: number;
  }
  const aptBlocks: AptEntry[] = [];
  const garageRows: GarageEntry[] = [];
  const parkPads: Array<{ x: number; y: number; z: number; s: number }> = [];

  const aptPalette = [0xfef3c7, 0xfde68a, 0xe2e8f0, 0xcbd5e1, 0xfecdd3, 0xbfdbfe, 0xbbf7d0, 0xfed7aa, 0xe9d5ff];
  const garagePalette = [0x475569, 0x334155, 0x1e3a5f, 0x14532d, 0x57534e];

  // Snapshot existing colliders once before generating new ones so checks stay super fast
  const existingColliders = colliders.filter((c) => (c.maxY ?? 10) > 0.6);

  const isBlocked = (bx: number, bz: number, margin: number): boolean => {
    for (let i = 0; i < EXCL.length; i++) {
      const e = EXCL[i];
      if (bx + margin >= e.minX && bx - margin <= e.maxX && bz + margin >= e.minZ && bz - margin <= e.maxZ) {
        return true;
      }
    }
    for (let i = 0; i < existingColliders.length; i++) {
      const c = existingColliders[i];
      if (bx + margin >= c.minX && bx - margin <= c.maxX && bz + margin >= c.minZ && bz - margin <= c.maxZ) {
        return true;
      }
    }
    return false;
  };

  const GRID = 32;
  for (let bx = -424; bx <= 512; bx += GRID) {
    for (let bz = -840; bz <= 536; bz += GRID) {
      if (isBlocked(bx, bz, 15)) continue;

      const hy = groundHeightAt(bx, bz, 0);
      if (hy < -0.04 || hy > 0.35) continue;
      // Ensure all 4 block corners are flat (skip hillsides, cliffs & shorelines!)
      const h1 = groundHeightAt(bx - 12, bz - 12, 0);
      const h2 = groundHeightAt(bx + 12, bz - 12, 0);
      const h3 = groundHeightAt(bx - 12, bz + 12, 0);
      const h4 = groundHeightAt(bx + 12, bz + 12, 0);
      if (
        Math.abs(h1 - hy) > 0.25 ||
        Math.abs(h2 - hy) > 0.25 ||
        Math.abs(h3 - hy) > 0.25 ||
        Math.abs(h4 - hy) > 0.25
      ) {
        continue;
      }

      const hVal = Math.abs(Math.sin(bx * 12.9898 + bz * 78.233) * 43758.5453) % 1;
      const hVal2 = Math.abs(Math.sin(bx * 39.123 + bz * 17.771) * 29431.7123) % 1;
      const isOuterEdge = bx < -350 || bx > 440 || bz < -780 || bz > 460;

      if (hVal < (isOuterEdge ? 0.34 : 0.48)) {
        // Residential Kyiv courtyard block (1–2 low/mid-rise buildings + inner pine trees)
        const rotY = hVal2 > 0.5 ? 0 : Math.PI * 0.5;
        const w1 = 15 + Math.floor(hVal2 * 5);
        const d1 = 9 + (Math.round(hVal * 10) % 3);
        const floors1 = 3 + (Math.round(hVal2 * 10) % (isOuterEdge ? 3 : 4));
        const h1m = floors1 * 2.9;
        const offZ = hVal2 > 0.5 ? -5.8 : -5.5;
        const ax = bx + (rotY === 0 ? 0 : offZ);
        const az = bz + (rotY === 0 ? offZ : 0);
        aptBlocks.push({
          x: ax,
          y: hy,
          z: az,
          w: w1,
          h: h1m,
          d: d1,
          rotY,
          color: aptPalette[Math.floor((hVal * 13 + hVal2 * 7) * 9) % aptPalette.length],
        });
        const halfX = rotY === 0 ? w1 * 0.5 : d1 * 0.5;
        const halfZ = rotY === 0 ? d1 * 0.5 : w1 * 0.5;
        colliders.push({
          minX: ax - halfX - 0.3,
          maxX: ax + halfX + 0.3,
          minZ: az - halfZ - 0.3,
          maxZ: az + halfZ + 0.3,
          maxY: h1m + 0.6,
        });
        // Inner courtyard snowy pines & warm lamp
        pines.push({
          x: bx + (rotY === 0 ? -5.5 : 5.5),
          y: hy,
          z: bz + (rotY === 0 ? 6.5 : 5.0),
          scale: 0.85 + hVal * 0.4,
        });
        pines.push({
          x: bx + (rotY === 0 ? 5.8 : 6.0),
          y: hy,
          z: bz + (rotY === 0 ? 7.0 : -5.2),
          scale: 0.9 + hVal2 * 0.45,
        });
        lamps.push({ x: bx + (rotY === 0 ? 0 : 4.2), y: hy, z: bz + (rotY === 0 ? 5.0 : 0), rotY });
      } else if (hVal < 0.72) {
        // Neighborhood winter square / parklet
        parkPads.push({ x: bx, y: hy, z: bz, s: 14 + hVal2 * 6 });
        for (let t = 0; t < 4; t++) {
          const ang = (t / 4) * Math.PI * 2 + hVal2;
          pines.push({
            x: bx + Math.cos(ang) * 7.5,
            y: hy,
            z: bz + Math.sin(ang) * 7.5,
            scale: 0.92 + ((t + hVal) % 1) * 0.55,
          });
        }
        lamps.push({ x: bx, y: hy, z: bz, rotY: 0 });
      } else if (hVal < 0.84 && !isOuterEdge) {
        // Classic Kyiv garage co-op row
        const rotY = hVal2 > 0.5 ? 0 : Math.PI * 0.5;
        garageRows.push({
          x: bx,
          y: hy,
          z: bz,
          rotY,
          color: garagePalette[Math.floor(hVal2 * garagePalette.length) % garagePalette.length],
        });
        const halfX = rotY === 0 ? 8.2 : 3.2;
        const halfZ = rotY === 0 ? 3.2 : 8.2;
        colliders.push({
          minX: bx - halfX,
          maxX: bx + halfX,
          minZ: bz - halfZ,
          maxZ: bz + halfZ,
          maxY: 3.1,
        });
      } else {
        // Dense snowy pine grove fading outskirts naturally into forest
        for (let t = 0; t < 5; t++) {
          const ang = t * 1.26 + hVal * 6.28;
          const rad = 4.0 + ((t * 2.7 + hVal2 * 5) % 8.0);
          pines.push({
            x: bx + Math.cos(ang) * rad,
            y: hy,
            z: bz + Math.sin(ang) * rad,
            scale: 0.95 + ((t * 0.17 + hVal) % 0.65),
          });
        }
      }
    }
  }

  // =========================================================================
  // GPU INSTANCING: ALL TREES, LAMPS, BENCHES, FENCES, ROAD DASHES & CARS
  // =========================================================================
  const dummy = new THREE.Object3D();

  // Instanced apartment blocks (bodies + dark roofs + snow roof caps = 3 draw calls!)
  if (aptBlocks.length > 0) {
    const facadeTex = track(createAptFacadeTex(aniso));
    const aptMat = makeMat({ map: facadeTex, roughness: 0.76, metalness: 0.05 });
    const roofMat = makeMat({ color: 0x334155, roughness: 0.8 });
    const bodyInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)), aptMat, aptBlocks.length);
    const roofInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1.04, 0.5, 1.04)), roofMat, aptBlocks.length);
    const snowRoofInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1.0, 0.24, 1.0)), mats.snowMat, aptBlocks.length);
    const tint = new THREE.Color();
    aptBlocks.forEach((b, i) => {
      dummy.rotation.set(0, b.rotY, 0);
      dummy.position.set(b.x, b.y + b.h * 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      tint.setHex(b.color);
      bodyInst.setColorAt(i, tint);

      dummy.position.set(b.x, b.y + b.h + 0.25, b.z);
      dummy.scale.set(b.w, 1, b.d);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.x, b.y + b.h + 0.62, b.z);
      dummy.scale.set(b.w, 1, b.d);
      dummy.updateMatrix();
      snowRoofInst.setMatrixAt(i, dummy.matrix);
    });
    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    roofInst.instanceMatrix.needsUpdate = true;
    snowRoofInst.instanceMatrix.needsUpdate = true;
    root.add(bodyInst, roofInst, snowRoofInst);
  }

  // Instanced Kyiv garage co-op rows (2 draw calls!)
  if (garageRows.length > 0) {
    const gMat = makeMat({ color: 0xffffff, roughness: 0.72, metalness: 0.25 });
    const gInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(16.0, 2.8, 5.8)), gMat, garageRows.length);
    const gRoofInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(16.3, 0.26, 6.1)), mats.snowMat, garageRows.length);
    const gCol = new THREE.Color();
    garageRows.forEach((g, i) => {
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.position.set(g.x, g.y + 1.4, g.z);
      dummy.updateMatrix();
      gInst.setMatrixAt(i, dummy.matrix);
      gCol.setHex(g.color);
      gInst.setColorAt(i, gCol);

      dummy.position.set(g.x, g.y + 2.93, g.z);
      dummy.updateMatrix();
      gRoofInst.setMatrixAt(i, dummy.matrix);
    });
    gInst.instanceMatrix.needsUpdate = true;
    if (gInst.instanceColor) gInst.instanceColor.needsUpdate = true;
    gRoofInst.instanceMatrix.needsUpdate = true;
    root.add(gInst, gRoofInst);
  }

  // Instanced winter neighborhood parklet pads (1 draw call!)
  if (parkPads.length > 0) {
    const padInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 0.08, 1)), parkAlleyMat, parkPads.length);
    parkPads.forEach((p, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(p.x, p.y + 0.02, p.z);
      dummy.scale.set(p.s, 1, p.s);
      dummy.updateMatrix();
      padInst.setMatrixAt(i, dummy.matrix);
    });
    padInst.instanceMatrix.needsUpdate = true;
    root.add(padInst);
  }

  // Pines (trunk + 2 foliage cones + snow cap) = 4 draw calls for ~200+ trees!
  if (pines.length > 0) {
    const trunkInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.22, 0.3, 1.6, 6)), mats.trunkMat, pines.length);
    const c1Inst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(1.75, 2.7, 7)), mats.pineGreenMat, pines.length);
    const c2Inst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(1.25, 2.2, 7)), mats.pineGreenMat, pines.length);
    const capInst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(0.82, 0.95, 7)), mats.snowMat, pines.length);
    pines.forEach((p, i) => {
      const s = p.scale ?? 1.0;
      dummy.rotation.set(0, (i * 1.13) % (Math.PI * 2), 0);
      dummy.scale.setScalar(s);

      dummy.position.set(p.x, p.y + 0.8 * s, p.z);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + 2.25 * s, p.z);
      dummy.updateMatrix();
      c1Inst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + 3.65 * s, p.z);
      dummy.updateMatrix();
      c2Inst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + 4.65 * s, p.z);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);
    });
    [trunkInst, c1Inst, c2Inst, capInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      root.add(m);
    });
  }

  // Street lamps (pole + arm + bulb) = 3 draw calls!
  if (lamps.length > 0) {
    const poleInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6)), darkMetalMat, lamps.length);
    const armInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.95, 0.1, 0.1)), darkMetalMat, lamps.length);
    const bulbInst = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.2, 7, 6)), mats.lampBulbMat, lamps.length);
    lamps.forEach((l, i) => {
      const r = l.rotY ?? 0;
      dummy.rotation.set(0, r, 0);
      dummy.scale.setScalar(1);

      dummy.position.set(l.x, l.y + 2.6, l.z);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(l.x + Math.cos(r) * 0.38, l.y + 5.1, l.z - Math.sin(r) * 0.38);
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(l.x + Math.cos(r) * 0.72, l.y + 4.94, l.z - Math.sin(r) * 0.72);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    });
    [poleInst, armInst, bulbInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      root.add(m);
    });
  }

  // Park benches (seat + backrest) = 2 draw calls!
  if (benches.length > 0) {
    const seatInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(2.1, 0.12, 0.56)), fenceWoodMat, benches.length);
    const backInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(2.1, 0.46, 0.1)), fenceWoodMat, benches.length);
    benches.forEach((b, i) => {
      const r = b.rotY ?? 0;
      dummy.rotation.set(0, r, 0);
      dummy.scale.setScalar(1);
      dummy.position.set(b.x, b.y + 0.48, b.z);
      dummy.updateMatrix();
      seatInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.x - Math.sin(r) * 0.24, b.y + 0.8, b.z - Math.cos(r) * 0.24);
      dummy.updateMatrix();
      backInst.setMatrixAt(i, dummy.matrix);
    });
    [seatInst, backInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      root.add(m);
    });
  }

  // Low ornamental wooden park fences = 2 draw calls!
  if (fences.length > 0) {
    const railInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(5.6, 0.14, 0.12)), fenceWoodMat, fences.length);
    const postInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.18, 0.95, 0.18)), darkMetalMat, fences.length);
    fences.forEach((f, i) => {
      const r = f.rotY ?? 0;
      dummy.rotation.set(0, r, 0);
      dummy.scale.setScalar(1);
      dummy.position.set(f.x, f.y + 0.72, f.z);
      dummy.updateMatrix();
      railInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.x, f.y + 0.47, f.z);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    });
    [railInst, postInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      root.add(m);
    });
  }

  // Road dashed center stripes = 1 draw call!
  if (dashes.length > 0) {
    const dashInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(3.8, 0.02, 0.24)), dashMat, dashes.length);
    dashes.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0, d.alongX ? 0 : Math.PI * 0.5, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dashInst.setMatrixAt(i, dummy.matrix);
    });
    dashInst.instanceMatrix.needsUpdate = true;
    root.add(dashInst);
  }

  // Parked cars (colored bodies + dark cabin + wheels) = 3 draw calls!
  if (cars.length > 0) {
    const bodyMat = makeMat({ color: 0xffffff, roughness: 0.4, metalness: 0.45 });
    const bodyInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1.9, 0.72, 4.1)), bodyMat, cars.length);
    const cabinInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1.62, 0.62, 2.05)), carGlassMat, cars.length);
    const wheelInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.32, 0.32, 2.02, 10)), carWheelMat, cars.length * 2);
    const col = new THREE.Color();
    cars.forEach((c, i) => {
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.position.set(c.x, c.y + 0.58, c.z);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      col.setHex(c.color);
      bodyInst.setColorAt(i, col);

      dummy.position.set(c.x - Math.sin(c.rotY) * -0.15, c.y + 1.18, c.z - Math.cos(c.rotY) * -0.15);
      dummy.updateMatrix();
      cabinInst.setMatrixAt(i, dummy.matrix);

      for (let wi = 0; wi < 2; wi++) {
        const dz = wi === 0 ? 1.25 : -1.25;
        dummy.position.set(c.x + Math.sin(c.rotY) * dz, c.y + 0.32, c.z + Math.cos(c.rotY) * dz);
        dummy.rotation.set(0, c.rotY, Math.PI * 0.5);
        dummy.updateMatrix();
        wheelInst.setMatrixAt(i * 2 + wi, dummy.matrix);
      }
    });
    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    cabinInst.instanceMatrix.needsUpdate = true;
    wheelInst.instanceMatrix.needsUpdate = true;
    root.add(bodyInst, cabinInst, wheelInst);
  }

  scene.add(root);

  return {
    dispose: () => {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
