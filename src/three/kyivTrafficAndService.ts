import * as THREE from 'three';
import { markDynamic } from './sceneOptimizer';

export interface TrafficAndServiceController {
  isNearCarService: (pos: THREE.Vector3) => boolean;
  toggleLift: () => boolean;
  startCarWash: () => void;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
  ) => {
    sirenNearby: boolean;
    liftRaised: boolean;
    washActive: boolean;
    trafficLightPhase: 'green' | 'yellow' | 'red';
  };
  dispose: () => void;
}

const SERVICE_POS = new THREE.Vector3(-14.5, 0, 136);

function makeSignTexture(title: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c1626';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 7;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(title, 256, 62);
  ctx.fillStyle = accent;
  ctx.font = '600 24px sans-serif';
  ctx.fillText(subtitle, 256, 102);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTrafficAndService(scene: THREE.Scene): TrafficAndServiceController {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'TrafficLightsAndAutoService';

  const metalMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 }));
  const yellowMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.3 }));
  const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.12, metalness: 0.7 }));
  const snowMat = track(new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.9 }));

  // =========================================================================
  // 1. TRAFFIC LIGHTS (Светофоры на Подоле и Набережной)
  // =========================================================================
  const lightStopZ = 48; // Main intersection stop line along Naberezhna (x = 29..32)
  const lightPairs: Array<{ red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }> = [];

  for (const [lx, lz, rot] of [
    [25.6, lightStopZ - 2, 0],
    [33.4, lightStopZ + 6, Math.PI],
    [-6.0, 74, 0],
  ] as const) {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    g.rotation.y = rot;
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.13, 5.2, 10)), metalMat);
    pole.position.y = 2.6;
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.14, 0.14)), metalMat);
    arm.position.set(1.2, 4.9, 0);
    const box = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 1.45, 0.42)), darkMat);
    box.position.set(2.2, 4.2, 0);
    const redMat = track(new THREE.MeshBasicMaterial({ color: 0x3b0a0a }));
    const yelMat = track(new THREE.MeshBasicMaterial({ color: 0x3b2c0a }));
    const grnMat = track(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    const r = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 10)), redMat);
    r.position.set(2.2, 4.62, 0.18);
    const y = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 10)), yelMat);
    y.position.set(2.2, 4.2, 0.18);
    const gr = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 10)), grnMat);
    gr.position.set(2.2, 3.78, 0.18);
    g.add(pole, arm, box, r, y, gr);
    root.add(g);
    lightPairs.push({ red: redMat, yellow: yelMat, green: grnMat });
  }

  // =========================================================================
  // 2. RUSH-HOUR TRAFFIC QUEUE + POLICE & AMBULANCE WITH SIRENS
  // =========================================================================
  interface TrafficVehicle {
    group: THREE.Group;
    brakeMat: THREE.MeshBasicMaterial;
    kind: 'civilian' | 'police' | 'ambulance';
    laneX: number;
    z: number;
    dir: number; // +1 or -1
    maxSpeed: number;
    speed: number;
    sirenL?: THREE.MeshBasicMaterial;
    sirenR?: THREE.MeshBasicMaterial;
  }

  const vehicles: TrafficVehicle[] = [];
  const createVehicle = (
    kind: 'civilian' | 'police' | 'ambulance',
    laneX: number,
    z: number,
    dir: number,
    bodyColor: number,
    maxSpeed: number,
  ): TrafficVehicle => {
    const g = new THREE.Group();
    const bodyMat = track(new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.3, metalness: 0.55 }));
    const isAmb = kind === 'ambulance';
    const chassis = new THREE.Mesh(
      track(new THREE.BoxGeometry(isAmb ? 2.1 : 1.92, isAmb ? 0.9 : 0.65, isAmb ? 4.9 : 4.15)),
      bodyMat,
    );
    chassis.position.y = isAmb ? 0.78 : 0.62;
    chassis.castShadow = true;
    const cabin = new THREE.Mesh(
      track(new THREE.BoxGeometry(isAmb ? 2.04 : 1.64, isAmb ? 1.05 : 0.62, isAmb ? 3.5 : 2.0)),
      kind === 'police' ? track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 })) : bodyMat,
    );
    cabin.position.set(0, isAmb ? 1.62 : 1.22, isAmb ? -0.35 : -0.15);
    const win = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.42, 1.72)), glassMat);
    win.position.set(0, isAmb ? 1.56 : 1.22, isAmb ? 1.0 : -0.15);
    const hlMat = track(new THREE.MeshBasicMaterial({ color: 0xfff8dc }));
    const brakeMat = track(new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const hlL = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.16, 0.08)), hlMat);
    hlL.position.set(-0.62, 0.68, 2.08);
    const hlR = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.16, 0.08)), hlMat);
    hlR.position.set(0.62, 0.68, 2.08);
    const blL = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.16, 0.08)), brakeMat);
    blL.position.set(-0.62, 0.68, -2.08);
    const blR = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.16, 0.08)), brakeMat);
    blR.position.set(0.62, 0.68, -2.08);

    const wGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12));
    wGeo.rotateZ(Math.PI * 0.5);
    for (const wx of [-0.96, 0.96]) {
      for (const wz of [-1.28, 1.28]) {
        const w = new THREE.Mesh(wGeo, darkMat);
        w.position.set(wx, 0.34, wz);
        g.add(w);
      }
    }

    g.add(chassis, cabin, win, hlL, hlR, blL, blR);

    let sirenL: THREE.MeshBasicMaterial | undefined;
    let sirenR: THREE.MeshBasicMaterial | undefined;
    if (kind === 'police' || kind === 'ambulance') {
      sirenL = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      sirenR = track(new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      const sb1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.18, 0.28)), sirenL);
      sb1.position.set(-0.32, isAmb ? 2.26 : 1.62, isAmb ? 0.8 : -0.1);
      const sb2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.18, 0.28)), sirenR);
      sb2.position.set(0.32, isAmb ? 2.26 : 1.62, isAmb ? 0.8 : -0.1);
      g.add(sb1, sb2);
      if (isAmb) {
        const crossMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
        const c1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.56, 0.2)), crossMat);
        c1.position.set(1.06, 1.55, -0.4);
        const c2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.2, 0.56)), crossMat);
        c2.position.set(1.06, 1.55, -0.4);
        g.add(c1, c2);
      }
    }

    g.position.set(laneX, 0, z);
    g.rotation.y = dir > 0 ? 0 : Math.PI;
    markDynamic(g);
    root.add(g);
    return { group: g, brakeMat, kind, laneX, z, dir, maxSpeed, speed: maxSpeed, sirenL, sirenR };
  };

  // Rush-hour northbound queue (laneX = 27.2, dir = +1)
  vehicles.push(createVehicle('civilian', 27.2, 16, 1, 0x2563eb, 9.2));
  vehicles.push(createVehicle('civilian', 27.2, 4, 1, 0xdc2626, 8.8));
  vehicles.push(createVehicle('civilian', 27.2, -10, 1, 0x059669, 9.0));
  vehicles.push(createVehicle('police', 27.2, -26, 1, 0xf1f5f9, 12.2));
  // Southbound lane (laneX = 31.6, dir = -1)
  vehicles.push(createVehicle('civilian', 31.6, 86, -1, 0xd97706, 9.4));
  vehicles.push(createVehicle('civilian', 31.6, 106, -1, 0x7c3aed, 8.6));
  vehicles.push(createVehicle('ambulance', 31.6, 134, -1, 0xffffff, 11.8));

  // =========================================================================
  // 3. AUTO SERVICE & CAR WASH WITH HYDRAULIC LIFT (x: -13.5, z: 136)
  // =========================================================================
  const srv = new THREE.Group();
  srv.position.copy(SERVICE_POS);

  const srvFloor = new THREE.Mesh(track(new THREE.BoxGeometry(13.4, 0.14, 13.0)), metalMat);
  srvFloor.position.set(0, 0.04, 0);
  srvFloor.receiveShadow = true;
  const backW = new THREE.Mesh(track(new THREE.BoxGeometry(13.2, 5.2, 0.4)), darkMat);
  backW.position.set(0, 2.7, 6.2);
  const sideL = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 5.2, 12.4)), darkMat);
  sideL.position.set(-6.4, 2.7, 0);
  const sideR = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 5.2, 12.4)), darkMat);
  sideR.position.set(6.4, 2.7, 0);
  const roof = new THREE.Mesh(track(new THREE.BoxGeometry(13.6, 0.5, 13.2)), metalMat);
  roof.position.set(0, 5.45, 0);
  const roofSnow = new THREE.Mesh(track(new THREE.BoxGeometry(13.4, 0.18, 12.9)), snowMat);
  roofSnow.position.set(0, 5.79, 0);
  srv.add(srvFloor, backW, sideL, sideR, roof, roofSnow);

  const signTex = track(makeSignTexture('АВТОСЕРВІС · МИЙКА', 'ПІДЙОМНИК · ПІНА · ДЕТЕЙЛІНГ', '#38bdf8'));
  const sign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(10.8, 2.3)),
    track(new THREE.MeshBasicMaterial({ map: signTex })),
  );
  sign.position.set(0, 6.75, -6.4);
  sign.rotation.y = Math.PI;
  srv.add(sign);

  // Left Bay: 2-Post Hydraulic Car Lift with Raiseable Sports Car!
  const postGeo = track(new THREE.BoxGeometry(0.35, 4.1, 0.35));
  const postL = new THREE.Mesh(postGeo, yellowMat);
  postL.position.set(-5.3, 2.15, 0.4);
  const postR = new THREE.Mesh(postGeo, yellowMat);
  postR.position.set(-1.3, 2.15, 0.4);
  srv.add(postL, postR);

  const liftPlatform = new THREE.Group();
  liftPlatform.position.set(-3.3, 0.25, 0.4);
  const liftDeck = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.18, 4.8)), yellowMat);
  const liftCarMat = track(new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.72, roughness: 0.22 }));
  const liftCarBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.58, 4.0)), liftCarMat);
  liftCarBody.position.y = 0.56;
  const liftCarCab = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.52, 1.85)), liftCarMat);
  liftCarCab.position.set(0, 1.06, -0.15);
  liftPlatform.add(liftDeck, liftCarBody, liftCarCab);
  markDynamic(liftPlatform);
  srv.add(liftPlatform);

  // Right Bay: Car Wash Foam Arch & Animated Water Curtain
  const archMat = track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.5 }));
  const archL = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 3.8, 0.6)), archMat);
  archL.position.set(1.5, 2.0, 0.2);
  const archR = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 3.8, 0.6)), archMat);
  archR.position.set(5.3, 2.0, 0.2);
  const archTop = new THREE.Mesh(track(new THREE.BoxGeometry(4.25, 0.5, 0.65)), archMat);
  archTop.position.set(3.4, 3.85, 0.2);
  srv.add(archL, archR, archTop);

  // Wash water/foam particles
  const foamCount = 85;
  const foamPos = new Float32Array(foamCount * 3);
  for (let i = 0; i < foamCount; i++) {
    foamPos[i * 3] = 1.9 + Math.random() * 3.0;
    foamPos[i * 3 + 1] = Math.random() * 3.6;
    foamPos[i * 3 + 2] = 0.2 + (Math.random() - 0.5) * 0.6;
  }
  const foamGeo = track(new THREE.BufferGeometry());
  foamGeo.setAttribute('position', new THREE.BufferAttribute(foamPos, 3));
  const foamPts = new THREE.Points(
    foamGeo,
    track(new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.28, transparent: true, opacity: 0.85 })),
  );
  foamPts.visible = false;
  markDynamic(foamPts);
  srv.add(foamPts);

  root.add(srv);
  scene.add(root);

  let liftRaised = false;
  let liftY = 0.25;
  let washTimer = 0;

  return {
    isNearCarService: (pos: THREE.Vector3) =>
      Math.hypot(pos.x - SERVICE_POS.x, pos.z - SERVICE_POS.z) < 13.5 &&
      Math.abs(pos.y - SERVICE_POS.y) < 6.0,
    toggleLift: () => {
      liftRaised = !liftRaised;
      return liftRaised;
    },
    startCarWash: () => {
      washTimer = 7.5;
    },
    update: (dt, elapsed, playerPos) => {
      // Traffic light cycle: 8s green -> 2s yellow -> 7s red
      const cycle = elapsed % 17;
      const phase: 'green' | 'yellow' | 'red' = cycle < 8 ? 'green' : cycle < 10 ? 'yellow' : 'red';
      for (const lp of lightPairs) {
        lp.red.color.setHex(phase === 'red' ? 0xff3b30 : 0x3b0a0a);
        lp.yellow.color.setHex(phase === 'yellow' ? 0xffcc00 : 0x3b2c0a);
        lp.green.color.setHex(phase === 'green' ? 0x22c55e : 0x0a2e16);
      }

      // Move vehicles with red-light braking & rush-hour queuing
      const flash = Math.floor(elapsed * 8) % 2 === 0;
      let sirenNearby = false;
      for (const v of vehicles) {
        let shouldStop = false;
        // Stop before intersection on red light (unless emergency vehicle flashing through!)
        if (phase === 'red' && v.kind === 'civilian') {
          if (v.dir > 0 && v.z > lightStopZ - 9 && v.z < lightStopZ - 2) shouldStop = true;
          if (v.dir < 0 && v.z < lightStopZ + 12 && v.z > lightStopZ + 4) shouldStop = true;
        }
        // Check car ahead in the same lane to form a real queue
        for (const other of vehicles) {
          if (other === v || Math.abs(other.laneX - v.laneX) > 1.2 || other.dir !== v.dir) continue;
          const ahead = (other.z - v.z) * v.dir;
          if (ahead > 0 && ahead < 7.6) {
            shouldStop = true;
            break;
          }
        }
        v.speed = THREE.MathUtils.damp(v.speed, shouldStop ? 0 : v.maxSpeed, 4.5, dt);
        v.z += v.dir * v.speed * dt;
        if (v.z > 158) v.z = -92;
        if (v.z < -94) v.z = 156;
        v.group.position.set(v.laneX, 0, v.z);
        v.brakeMat.color.setHex(shouldStop ? 0xff2222 : 0x7f1d1d);

        if (v.sirenL && v.sirenR) {
          v.sirenL.color.setHex(flash ? 0xff1f1f : 0x2a0808);
          v.sirenR.color.setHex(flash ? 0x0a1c42 : 0x3b82f6);
          if (Math.hypot(playerPos.x - v.laneX, playerPos.z - v.z) < 28) {
            sirenNearby = true;
          }
        }
      }

      // Hydraulic Lift smooth animation
      const targetLiftY = liftRaised ? 2.15 : 0.25;
      liftY = THREE.MathUtils.damp(liftY, targetLiftY, 3.0, dt);
      liftPlatform.position.y = liftY;

      // Car Wash foam animation
      if (washTimer > 0) {
        washTimer = Math.max(0, washTimer - dt);
        foamPts.visible = true;
        const attr = foamGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          let ny = attr.getY(i) - 5.2 * dt;
          if (ny < 0.1) ny = 3.55;
          attr.setY(i, ny);
        }
        attr.needsUpdate = true;
      } else {
        foamPts.visible = false;
      }

      return { sirenNearby, liftRaised, washActive: washTimer > 0, trafficLightPhase: phase };
    },
    dispose: () => {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
