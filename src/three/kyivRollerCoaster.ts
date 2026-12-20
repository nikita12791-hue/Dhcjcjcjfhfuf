import * as THREE from 'three';
import { markDynamic } from './sceneOptimizer';

export interface RollerCoasterRideState {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forward: THREE.Vector3;
  up: THREE.Vector3;
  speedKmh: number;
}

export interface KyivRollerCoasterController {
  isNearStation: (pos: THREE.Vector3) => boolean;
  getBoardPosition: () => THREE.Vector3;
  getExitPosition: () => THREE.Vector3;
  setRiding: (riding: boolean) => void;
  isRiding: () => boolean;
  getRideState: () => RollerCoasterRideState;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

// Placed on the clear open outdoor plaza immediately WEST of ТРЦ «Respublika Park»
// (Respublika building ends at x=-286; infill buildings excluded x:-396..-180, z:-876..-728)
export const COASTER_CENTER = new THREE.Vector3(-336, 0.08, -809);
const STATION_WORLD = new THREE.Vector3(-303.0, 3.08, -809);

interface SampleFrame {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3; // Points "UP" relative to the track (inverts cleanly at top of vertical loop!)
  binormal: THREE.Vector3;
  speedScale: number;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function makeSignTexture(title: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#090d1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.textAlign = 'center';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(title, 256, 80);
  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(subtitle, 256, 124);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a closed 3D roller coaster loop path (relative to COASTER_CENTER)
 * featuring: Station -> Chain Lift Hill -> Steep Drop -> TRUE 360° Vertical Loop ->
 * Airtime Camelback -> Banked Return Curve -> Brake Run -> Station.
 */
function buildCoasterSamples(totalSamples = 420): SampleFrame[] {
  const pts: THREE.Vector3[] = [];

  // 1. Station straight (local x=28, z: -12 -> +14, flat y=3.2)
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector3(28, 3.2, -12 + t * 26));
  }

  // 2. Smooth turn onto Chain Lift Hill (south edge z=+28 -> west climbing to y=30.5)
  pts.push(
    new THREE.Vector3(27, 3.2, 22),
    new THREE.Vector3(20, 4.2, 30),
    new THREE.Vector3(8, 8.5, 31),
    new THREE.Vector3(-6, 17.0, 31),
    new THREE.Vector3(-20, 26.0, 30),
    new THREE.Vector3(-30, 30.5, 24),
  );

  // 3. Summit turn & Steep drop along west side toward the Vertical Loop
  pts.push(
    new THREE.Vector3(-34, 29.0, 12),
    new THREE.Vector3(-32, 16.5, 0),
    new THREE.Vector3(-28, 4.8, -14),
    new THREE.Vector3(-20, 3.4, -23),
  );

  // 4. TRUE 360° VERTICAL LOOP (shifted slightly in Z to prevent rail overlap)
  const loopCx = -4;
  const loopCy = 15.0;
  const loopR = 11.4;
  const loopZStart = -23.0;
  const loopZSpan = -5.2;
  const loopSteps = 44;
  for (let i = 0; i <= loopSteps; i++) {
    const a = (i / loopSteps) * Math.PI * 2;
    const lx = loopCx + Math.sin(a) * loopR;
    const ly = loopCy - Math.cos(a) * loopR;
    const lz = loopZStart + (i / loopSteps) * loopZSpan;
    pts.push(new THREE.Vector3(lx, ly, lz));
  }

  // 5. High-speed Airtime Camelback Hill & Banked Return Curve back to station
  pts.push(
    new THREE.Vector3(11, 4.2, -28.0),
    new THREE.Vector3(23, 14.2, -26.5),
    new THREE.Vector3(31, 6.2, -22.5),
    new THREE.Vector3(30, 3.5, -18.0),
  );

  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.35);

  const samples: SampleFrame[] = [];
  const tempPos = new THREE.Vector3();
  const tempTan = new THREE.Vector3();
  const prevTan = new THREE.Vector3();
  const curUp = new THREE.Vector3(0, 1, 0);
  const rotAxis = new THREE.Vector3();
  const dq = new THREE.Quaternion();

  for (let i = 0; i < totalSamples; i++) {
    const u = i / totalSamples;
    curve.getPointAt(u, tempPos);
    curve.getTangentAt(u, tempTan).normalize();

    if (i === 0) {
      const right = new THREE.Vector3().crossVectors(tempTan, new THREE.Vector3(0, 1, 0)).normalize();
      curUp.crossVectors(right, tempTan).normalize();
    } else {
      const dot = THREE.MathUtils.clamp(prevTan.dot(tempTan), -1, 1);
      const angle = Math.acos(dot);
      if (angle > 1e-5) {
        rotAxis.crossVectors(prevTan, tempTan).normalize();
        dq.setFromAxisAngle(rotAxis, angle);
        curUp.applyQuaternion(dq).normalize();
      }
      const right = new THREE.Vector3().crossVectors(tempTan, curUp).normalize();
      curUp.crossVectors(right, tempTan).normalize();
    }

    if (tempPos.x > 22 && tempPos.y < 5.0 && curUp.y > 0.4) {
      curUp.lerp(new THREE.Vector3(0, 1, 0), 0.14).normalize();
      const right = new THREE.Vector3().crossVectors(tempTan, curUp).normalize();
      curUp.crossVectors(right, tempTan).normalize();
    }

    prevTan.copy(tempTan);

    const h = tempPos.y;
    const isLift = tempPos.z > 24 && tempPos.x < 18 && tempPos.x > -24 && tempTan.y > 0.15;
    let speedScale = 1.0;
    if (isLift) {
      speedScale = 0.46;
    } else if (tempPos.x > 24 && tempPos.z > -10 && tempPos.z < 12) {
      speedScale = 0.42;
    } else {
      speedScale = THREE.MathUtils.clamp(0.55 + Math.sqrt(Math.max(0.2, 33.0 - h)) * 0.24, 0.55, 2.05);
    }

    const binormal = new THREE.Vector3().crossVectors(tempTan, curUp).normalize();
    samples.push({
      pos: tempPos.clone(),
      tangent: tempTan.clone(),
      normal: curUp.clone(),
      binormal,
      speedScale,
    });
  }

  return samples;
}

export function buildKyivRollerCoaster(scene: THREE.Scene): KyivRollerCoasterController {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'KyivRespublikaRollerCoaster';
  root.position.copy(COASTER_CENTER);

  // Rich procedural textures so every surface looks crisp & detailed
  const paverTex = track(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#475569';
        ctx.fillRect(0, 0, w, h);
        const cols = 4;
        const rows = 4;
        const tw = w / cols;
        const th = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const ox = (r % 2) * (tw * 0.5);
            const shade = 64 + ((r * 13 + c * 29) % 24);
            ctx.fillStyle = `rgb(${shade}, ${shade + 10}, ${shade + 22})`;
            ctx.fillRect((c * tw + ox) % w + 2, r * th + 2, tw - 4, th - 4);
            // light snow dusting in joints
            ctx.strokeStyle = 'rgba(226, 236, 248, 0.45)';
            ctx.lineWidth = 2;
            ctx.strokeRect((c * tw + ox) % w + 1, r * th + 1, tw - 2, th - 2);
          }
        }
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)';
          ctx.fillRect((i * 73) % w, (i * 137) % h, 2, 2);
        }
      },
      10,
      10,
    ),
  );

  const woodPlankTex = track(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#7c4a28';
        ctx.fillRect(0, 0, w, h);
        const planks = 8;
        const ph = h / planks;
        for (let p = 0; p < planks; p++) {
          const baseR = 110 + ((p * 17) % 26);
          const baseG = 66 + ((p * 13) % 18);
          const baseB = 34 + ((p * 7) % 12);
          ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
          ctx.fillRect(0, p * ph + 1, w, ph - 2);
          ctx.strokeStyle = 'rgba(40,20,8,0.45)';
          ctx.lineWidth = 1.5;
          for (let g = 0; g < 6; g++) {
            const gy = p * ph + 4 + g * (ph / 6);
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(w * 0.3, gy + ((p + g) % 3) - 1, w * 0.7, gy - ((p + g) % 3) + 1, w, gy);
            ctx.stroke();
          }
          // bolt dots
          ctx.fillStyle = '#27170d';
          ctx.fillRect(10, p * ph + 6, 3, 3);
          ctx.fillRect(w - 13, p * ph + 6, 3, 3);
          ctx.fillRect(10, p * ph + ph - 9, 3, 3);
          ctx.fillRect(w - 13, p * ph + ph - 9, 3, 3);
        }
      },
      2,
      6,
    ),
  );

  const concreteTex = track(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#64748b';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#536275';
        ctx.fillRect(0, 0, w, 12);
        ctx.fillRect(0, h * 0.5, w, 10);
        for (let i = 0; i < 650; i++) {
          ctx.fillStyle = i % 3 === 0 ? 'rgba(241,245,249,0.12)' : 'rgba(15,23,42,0.14)';
          ctx.fillRect((i * 59) % w, (i * 97) % h, 3, 2);
        }
        ctx.strokeStyle = 'rgba(30,41,59,0.45)';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, w - 4, h - 4);
      },
      2,
      4,
    ),
  );

  const hazardTex = track(
    makeCanvasTex(
      256,
      64,
      (ctx, w, h) => {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0f172a';
        for (let x = -h; x < w + h; x += 36) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 18, 0);
          ctx.lineTo(x - 18 + h, h);
          ctx.lineTo(x - 36 + h, h);
          ctx.closePath();
          ctx.fill();
        }
      },
      8,
      1,
    ),
  );

  const steelRailTex = track(
    makeCanvasTex(
      256,
      64,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#fca5a5');
        g.addColorStop(0.28, '#ef4444');
        g.addColorStop(0.75, '#b91c1c');
        g.addColorStop(1, '#7f1d1d');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        for (let x = 0; x < w; x += 32) {
          ctx.fillRect(x, 0, 4, h);
        }
      },
      18,
      1,
    ),
  );

  const snowTex = track(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#eef4fc';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 600; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.7)' : 'rgba(203,213,225,0.35)';
          ctx.beginPath();
          ctx.arc((i * 89) % w, (i * 151) % h, 2 + (i % 4), 0, Math.PI * 2);
          ctx.fill();
        }
      },
      3,
      3,
    ),
  );

  const stairTreadTex = track(
    makeCanvasTex(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#4b5563';
        ctx.fillRect(0, 0, w, h);
        for (let y = 8; y < h; y += 16) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(0, y, w, 5);
          ctx.fillStyle = 'rgba(226,232,240,0.22)';
          ctx.fillRect(0, y - 2, w, 2);
        }
        // Subtle yellow anti-slip nosing strip
        ctx.fillStyle = '#facc15';
        ctx.fillRect(w - 14, 0, 10, h);
      },
      1,
      2,
    ),
  );

  const carBodyTex = track(
    makeCanvasTex(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, h * 0.42, w, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, h * 0.37, w, 5);
        ctx.fillRect(0, h * 0.56, w, 5);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        for (let x = 8; x < w; x += 24) {
          ctx.fillRect(x, 10, 4, 4);
          ctx.fillRect(x, h - 14, 4, 4);
        }
      },
      1,
      1,
    ),
  );

  const plazaMat = track(
    new THREE.MeshStandardMaterial({ map: paverTex, roughness: 0.84, metalness: 0.08 }),
  );
  const snowMat = track(
    new THREE.MeshStandardMaterial({ map: snowTex, roughness: 0.92, metalness: 0.02 }),
  );
  const railMat = track(
    new THREE.MeshStandardMaterial({ map: steelRailTex, roughness: 0.28, metalness: 0.65 }),
  );
  const spineMat = track(
    new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xf1f5f9, roughness: 0.36, metalness: 0.48 }),
  );
  const pillarMat = track(
    new THREE.MeshStandardMaterial({ map: concreteTex, color: 0x94a3b8, roughness: 0.48, metalness: 0.58 }),
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({ map: woodPlankTex, roughness: 0.78, metalness: 0.05 }),
  );
  const stairMat = track(
    new THREE.MeshStandardMaterial({ map: stairTreadTex, roughness: 0.82, metalness: 0.1 }),
  );
  const hazardMat = track(
    new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55, metalness: 0.12 }),
  );
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.75 }));
  const neonCyanMat = track(new THREE.MeshBasicMaterial({ color: 0x22e8ff }));
  const neonPinkMat = track(new THREE.MeshBasicMaterial({ color: 0xff3ea5 }));
  const neonGoldMat = track(new THREE.MeshBasicMaterial({ color: 0xfde047 }));

  // 1. Concrete Paver & Snow-Trimmed Outdoor Coaster Plaza (78 x 76m)
  const plazaSlab = new THREE.Mesh(track(new THREE.BoxGeometry(78, 0.22, 76)), plazaMat);
  plazaSlab.position.set(-2, -0.09, 0);
  plazaSlab.receiveShadow = true;
  root.add(plazaSlab);

  // Decorative perimeter snow curb framing the coaster plaza
  for (const [sx, sz, sw, sd] of [
    [-20, 0, 22, 16],
    [10, 12, 14, 18],
    [-4, -10, 18, 12],
  ]) {
    const patch = new THREE.Mesh(track(new THREE.BoxGeometry(sw, 0.08, sd)), snowMat);
    patch.position.set(sx, 0.03, sz);
    patch.receiveShadow = true;
    root.add(patch);
  }

  // 2. Build Track Samples & Smooth Dual Steel Rails + Central Spine
  const samples = buildCoasterSamples(420);
  const railGauge = 0.68;
  const railPtsL: THREE.Vector3[] = [];
  const railPtsR: THREE.Vector3[] = [];
  const spinePts: THREE.Vector3[] = [];
  for (const s of samples) {
    railPtsL.push(s.pos.clone().addScaledVector(s.binormal, -railGauge));
    railPtsR.push(s.pos.clone().addScaledVector(s.binormal, railGauge));
    spinePts.push(s.pos.clone().addScaledVector(s.normal, -0.52));
  }

  const curveL = new THREE.CatmullRomCurve3(railPtsL, true);
  const curveR = new THREE.CatmullRomCurve3(railPtsR, true);
  const curveS = new THREE.CatmullRomCurve3(spinePts, true);

  const railGeoL = track(new THREE.TubeGeometry(curveL, 380, 0.14, 8, true));
  const railGeoR = track(new THREE.TubeGeometry(curveR, 380, 0.14, 8, true));
  const spineGeo = track(new THREE.TubeGeometry(curveS, 380, 0.29, 8, true));
  const railMeshL = new THREE.Mesh(railGeoL, railMat);
  const railMeshR = new THREE.Mesh(railGeoR, railMat);
  const spineMesh = new THREE.Mesh(spineGeo, spineMat);
  railMeshL.castShadow = true;
  railMeshR.castShadow = true;
  root.add(railMeshL, railMeshR, spineMesh);

  // Instanced cross-ties connecting left rail, right rail & central spine
  const tieCount = 140;
  const tieGeo = track(new THREE.BoxGeometry(railGauge * 2.18, 0.11, 0.24));
  const ties = new THREE.InstancedMesh(tieGeo, spineMat, tieCount);
  const dummy = new THREE.Object3D();
  const basisMat = new THREE.Matrix4();
  for (let i = 0; i < tieCount; i++) {
    const s = samples[Math.floor((i / tieCount) * samples.length)];
    dummy.position.copy(s.pos).addScaledVector(s.normal, -0.18);
    basisMat.makeBasis(s.binormal, s.normal, s.tangent);
    dummy.quaternion.setFromRotationMatrix(basisMat);
    dummy.updateMatrix();
    ties.setMatrixAt(i, dummy.matrix);
  }
  ties.instanceMatrix.needsUpdate = true;
  root.add(ties);

  // Glowing LED chase bulbs around the Vertical Loop
  const loopBulbs: THREE.Mesh[] = [];
  const bulbGeo = track(new THREE.SphereGeometry(0.24, 8, 8));
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const mat = track(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff3ea5 : 0x22e8ff }));
    const bulb = new THREE.Mesh(bulbGeo, mat);
    bulb.position.set(
      -4 + Math.sin(a) * 11.4,
      15.0 - Math.cos(a) * 11.4,
      -23.0 + (i / 24) * -5.2 - 0.9,
    );
    loopBulbs.push(bulb);
    root.add(bulb);
  }

  // Grounded textured concrete/steel support pillars + concrete footings
  const cylGeo = track(new THREE.CylinderGeometry(0.32, 0.44, 1, 8));
  const footGeo = track(new THREE.BoxGeometry(1.4, 0.45, 1.4));
  for (let i = 0; i < samples.length; i += 14) {
    const s = samples[i];
    if (s.pos.z < -21 && s.pos.y > 12 && Math.abs(s.pos.x + 4) < 12) continue;
    if (s.pos.y < 1.2) continue;
    const h = s.pos.y - 0.35;
    const col = new THREE.Mesh(cylGeo, pillarMat);
    col.scale.set(1, h, 1);
    col.position.set(s.pos.x, h * 0.5, s.pos.z);
    col.castShadow = true;
    const foot = new THREE.Mesh(footGeo, plazaMat);
    foot.position.set(s.pos.x, 0.16, s.pos.z);
    root.add(col, foot);
  }

  // Vertical Loop outer brace columns flanking the 360° loop
  for (const bx of [-16.2, 8.2]) {
    const brace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.65, 15.5, 10)), pillarMat);
    brace.position.set(bx, 7.75, -25.6);
    const braceFoot = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.55, 2.1)), plazaMat);
    braceFoot.position.set(bx, 0.22, -25.6);
    root.add(brace, braceFoot);
  }

  // 3. Walkable Boarding Station Platform, Safety Railings & Wide 10-Step Stairs (world x: -308.1..-300.9, stairs -293.0..-300.9)
  const station = new THREE.Group();
  station.position.set(31.5, 0, 0);
  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 3.0, 26.0)), woodMat);
  deck.position.set(0, 1.5, 0);
  deck.receiveShadow = true;
  deck.castShadow = true;
  const edgeHazard = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.06, 25.8)), hazardMat);
  edgeHazard.position.set(-3.3, 3.02, 0);
  const canopyRoof = new THREE.Mesh(track(new THREE.BoxGeometry(8.8, 0.5, 27.6)), pillarMat);
  canopyRoof.position.set(0, 6.9, 0);
  const canopyTrim = new THREE.Mesh(track(new THREE.BoxGeometry(9.0, 0.22, 27.8)), neonPinkMat);
  canopyTrim.position.set(0, 6.65, 0);
  station.add(deck, edgeHazard, canopyRoof, canopyTrim);

  // Station canopy columns & protective railings along ends & back (leaving stair opening z: -3.6..+3.6 clear!)
  for (const px of [-3.2, 3.2]) {
    for (const pz of [-11.5, 0, 11.5]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 4.0, 0.32)), pillarMat);
      post.position.set(px, 4.9, pz);
      station.add(post);
    }
  }
  // North & south back railings on east edge leaving center stair gap open
  for (const [rz, rLen] of [
    [-8.2, 9.0],
    [8.2, 9.0],
  ]) {
    const railTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.12, rLen)), goldMat);
    railTop.position.set(3.45, 4.05, rz);
    const railMid = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.08, rLen)), pillarMat);
    railMid.position.set(3.45, 3.55, rz);
    station.add(railTop, railMid);
  }
  // Short north/south end guardrails
  for (const ez of [-12.8, 12.8]) {
    const eRail = new THREE.Mesh(track(new THREE.BoxGeometry(7.0, 0.14, 0.14)), goldMat);
    eRail.position.set(0, 4.05, ez);
    station.add(eRail);
  }

  // Wide walkable 10-step concrete staircase descending East: local x 3.6..11.5 -> world x -300.9..-293.0, width 7.2m (z: -3.6..+3.6)
  // Matches groundHeightAt() ramp EXACTLY (y: 0.08 -> 3.08)!
  const stairSteps = 10;
  const stairStartX = 3.6;
  const stairRun = 7.9;
  const stepDepth = stairRun / stairSteps;
  const stepHeight = 3.0 / stairSteps;
  for (let i = 0; i < stairSteps; i++) {
    const sh = (stairSteps - i) * stepHeight;
    const sx = stairStartX + (i + 0.5) * stepDepth;
    const step = new THREE.Mesh(track(new THREE.BoxGeometry(stepDepth + 0.04, sh, 7.2)), stairMat);
    step.position.set(sx, sh * 0.5, 0);
    step.receiveShadow = true;
    step.castShadow = true;
    station.add(step);
  }
  // Sloped safety handrails on both sides of the staircase
  const handLen = Math.hypot(stairRun, 3.0);
  const handPitch = -Math.atan2(3.0, stairRun);
  for (const hz of [-3.55, 3.55]) {
    const handRail = new THREE.Mesh(track(new THREE.BoxGeometry(handLen, 0.14, 0.14)), goldMat);
    handRail.position.set(stairStartX + stairRun * 0.5, 2.55, hz);
    handRail.rotation.z = handPitch;
    const sideWall = new THREE.Mesh(track(new THREE.BoxGeometry(stairRun, 0.9, 0.2)), pillarMat);
    sideWall.position.set(stairStartX + stairRun * 0.5, 0.45, hz);
    const botPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.1, 0.16)), pillarMat);
    botPost.position.set(stairStartX + stairRun - 0.1, 0.55, hz);
    const topPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.1, 0.16)), pillarMat);
    topPost.position.set(stairStartX + 0.1, 3.55, hz);
    station.add(handRail, sideWall, botPost, topPost);
  }

  // Glowing Entrance Sign «KYIV LOOP»
  const signTex = track(makeSignTexture('KYIV LOOP · ГОРКИ', 'МЁРТВАЯ ПЕТЛЯ · 110 КМ/Ч · (E)', '#22e8ff'));
  const signBoard = new THREE.Mesh(
    track(new THREE.PlaneGeometry(10.8, 3.1)),
    track(new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })),
  );
  signBoard.position.set(4.6, 8.6, 0);
  signBoard.rotation.y = Math.PI * 0.5;
  const signBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 3.4, 11.2)), pillarMat);
  signBack.position.set(4.4, 8.6, 0);
  station.add(signBoard, signBack);

  // Entrance neon welcome arch framing the bottom of the stairs
  const archL = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 5.2, 0.28)), neonCyanMat);
  archL.position.set(11.6, 2.6, -3.7);
  const archR = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 5.2, 0.28)), neonPinkMat);
  archR.position.set(11.6, 2.6, 3.7);
  const archTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.28, 7.8)), neonGoldMat);
  archTop.position.set(11.6, 5.2, 0);
  station.add(archL, archR, archTop);

  root.add(station);

  // 4. 3-Car Coaster Train with Livery Texture & Headlights
  const buildCar = (tintHex: number, isLead: boolean): THREE.Group => {
    const g = new THREE.Group();
    const bodyMat = track(
      new THREE.MeshStandardMaterial({ map: carBodyTex, color: tintHex, roughness: 0.28, metalness: 0.65 }),
    );
    const seatMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 }));
    const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.58, 2.9)), bodyMat);
    chassis.position.y = 0.42;
    const nose = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.42, 0.72)), goldMat);
    nose.position.set(0, 0.48, 1.5);
    const backRest = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 0.8, 0.26)), seatMat);
    backRest.position.set(0, 0.92, -1.0);
    const lapBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 0.11, 0.12)), goldMat);
    lapBar.position.set(0, 0.98, 0.35);
    g.add(chassis, nose, backRest, lapBar);
    if (isLead) {
      const hl = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 0.18, 0.12)), neonGoldMat);
      hl.position.set(0, 0.5, 1.88);
      g.add(hl);
    }
    return g;
  };

  const trainCars = [buildCar(0xffffff, true), buildCar(0xfde68a, false), buildCar(0xffffff, false)];
  markDynamic(...trainCars);
  trainCars.forEach((c) => root.add(c));

  scene.add(root);

  let sampleIdxF = 6;
  let riding = false;
  const rideState: RollerCoasterRideState = {
    position: new THREE.Vector3().copy(STATION_WORLD),
    quaternion: new THREE.Quaternion(),
    forward: new THREE.Vector3(0, 0, 1),
    up: new THREE.Vector3(0, 1, 0),
    speedKmh: 0,
  };

  const tmpMat = new THREE.Matrix4();
  const carWorldPos = new THREE.Vector3();

  const applyCarTransform = (car: THREE.Group, fIdx: number) => {
    const n = samples.length;
    const wrapped = ((fIdx % n) + n) % n;
    const i0 = Math.floor(wrapped);
    const i1 = (i0 + 1) % n;
    const alpha = wrapped - i0;
    const a = samples[i0];
    const b = samples[i1];

    const pos = a.pos.clone().lerp(b.pos, alpha);
    const tan = a.tangent.clone().lerp(b.tangent, alpha).normalize();
    const nrm = a.normal.clone().lerp(b.normal, alpha).normalize();
    const bin = new THREE.Vector3().crossVectors(tan, nrm).normalize();
    nrm.crossVectors(bin, tan).normalize();

    car.position.copy(pos).addScaledVector(nrm, 0.14);
    tmpMat.makeBasis(bin.clone().negate(), nrm, tan);
    car.quaternion.setFromRotationMatrix(tmpMat);

    return { pos, tan, nrm };
  };

  return {
    isNearStation: (pos: THREE.Vector3) =>
      pos.x >= -312.0 && pos.x <= -286.0 && pos.z >= -825.0 && pos.z <= -793.0 && pos.y >= -1.0 && pos.y <= 9.0,
    getBoardPosition: () => STATION_WORLD.clone(),
    getExitPosition: () => new THREE.Vector3(-302.5, 3.08, -809.0),
    setRiding: (next) => {
      riding = next;
      if (next) {
        sampleIdxF = 10;
      }
    },
    isRiding: () => riding,
    getRideState: () => rideState,
    update: (dt, elapsed) => {
      const curIdx = Math.floor(((sampleIdxF % samples.length) + samples.length) % samples.length);
      const curSpeedScale = samples[curIdx].speedScale;
      const baseRate = riding ? 21.5 : 14.0;
      sampleIdxF = (sampleIdxF + dt * baseRate * curSpeedScale) % samples.length;

      let leadInfo = { pos: new THREE.Vector3(), tan: new THREE.Vector3(0, 0, 1), nrm: new THREE.Vector3(0, 1, 0) };
      for (let c = 0; c < trainCars.length; c++) {
        const res = applyCarTransform(trainCars[c], sampleIdxF - c * 4.4);
        if (c === 0) leadInfo = res;
      }

      carWorldPos.copy(leadInfo.pos).add(COASTER_CENTER).addScaledVector(leadInfo.nrm, 1.35);
      rideState.position.copy(carWorldPos);
      rideState.forward.copy(leadInfo.tan);
      rideState.up.copy(leadInfo.nrm);
      rideState.quaternion.copy(trainCars[0].quaternion);
      rideState.speedKmh = Math.round(curSpeedScale * 56);

      for (let i = 0; i < loopBulbs.length; i++) {
        const hue = (elapsed * 0.4 + i / loopBulbs.length) % 1;
        (loopBulbs[i].material as THREE.MeshBasicMaterial).color.setHSL(hue, 1.0, 0.58);
      }
    },
    dispose: () => {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
