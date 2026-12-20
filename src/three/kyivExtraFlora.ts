import * as THREE from 'three';

export interface KyivExtraFloraController {
  dispose: () => void;
}

/**
 * Adds rich winter vegetation across Kyiv using fast InstancedMesh batches:
 * - Snowy evergreen spruces/pines
 * - Frosted white-bark winter birches
 * - Snow-capped ornamental shrubs/bushes
 * - Warm glowing wooden planter boxes near Respublika Park, Roller Coaster, Club Pier, and Podil!
 */
export function buildKyivExtraFlora(scene: THREE.Scene): KyivExtraFloraController {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'KyivExtraFlora';

  const pineSpots: Array<[number, number, number, number]> = []; // x, y, z, scale
  const birchSpots: Array<[number, number, number, number]> = [];
  const bushSpots: Array<[number, number, number, number]> = [];
  const planterSpots: Array<[number, number, number]> = [];

  // 1) Ring of lush trees & shrubs framing the Roller Coaster Plaza & ТРЦ «Respublika Park»
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    pineSpots.push([-376 + t * 80, 0.08, -856, 1.05 + (i % 3) * 0.2]);
    pineSpots.push([-376 + t * 80, 0.08, -762, 1.0 + ((i + 1) % 3) * 0.22]);
    if (i % 2 === 0) {
      bushSpots.push([-372 + t * 72, 0.08, -851, 0.9 + (i % 3) * 0.15]);
      bushSpots.push([-372 + t * 72, 0.08, -767, 0.95 + (i % 2) * 0.2]);
    }
  }
  for (let z = -846; z <= -772; z += 12) {
    pineSpots.push([-382, 0.08, z, 1.15 + (Math.abs(z) % 4) * 0.1]);
    // Keep birches strictly west of the connecting road (x <= -296) and clear of the coaster stairs opening!
    if (z < -820 || z > -798) {
      birchSpots.push([-296.5, 0.08, z, 0.95 + (Math.abs(z) % 3) * 0.12]);
    }
  }
  // Planters framing the Respublika <-> Coaster crosswalk & Mall East Entrance (strictly clear of rpWestAve!)
  for (const [px, pz] of [
    [-294, -802],
    [-294, -816],
    [-280, -802],
    [-280, -816],
    [-204, -801],
    [-204, -817],
    [-196, -801],
    [-196, -817],
    [-245, -768],
    [-225, -768],
    [-265, -768],
    [-245, -848],
    [-225, -848],
    [-265, -848],
  ]) {
    planterSpots.push([px, 0.08, pz]);
  }

  // 2) Night Club Waterfront Pier & Naberezhna Promenade greenery
  for (const [px, pz] of [
    [60, 29],
    [60, 35],
    [60, 59],
    [72, 29],
    [84, 29],
    [91, 31],
    [91, 57],
    [35.5, 48.0],
    [35.5, 60.0],
    [35.5, -200.0],
    [35.5, -212.0],
  ]) {
    planterSpots.push([px, 0.02, pz]);
  }

  // 3) Richer Podil / Poshtova / Khreshchatyk boulevard birches, pines & shrubs
  for (let z = -380; z <= 390; z += 26) {
    // West sidewalk border of Naberezhna (x=33.8, clear of road x:22.75..32.25)
    if (z > -216 && z < -194) continue;
    if (z > -92 && z < -46) continue;
    if (z > -38 && z < 64) continue;
    if (z > 104 && z < 118) continue;
    if (z > 156 && z < 236) continue;
    bushSpots.push([33.3, 0.02, z, 0.78 + (Math.abs(z) % 3) * 0.1]);
  }
  for (let z = 34; z <= 310; z += 28) {
    // Podil Sahaidachnoho/Kostiantynivska edges (safe off asphalt)
    if (z > 118 && z < 152) continue;
    birchSpots.push([-19.2, 0.02, z, 0.9 + (z % 5) * 0.06]);
    if (z % 56 === 34) {
      bushSpots.push([5.4, 0.02, z, 0.75]);
    }
  }
  // Along Kontraktova & North Podil edge
  for (let x = -74; x <= 20; x += 18) {
    if (Math.abs(x + 2) < 8 || Math.abs(x + 26) < 7 || Math.abs(x + 48) < 7) continue;
    birchSpots.push([x, 0.02, 332, 1.0]);
    bushSpots.push([x + 4, 0.02, 330, 0.82]);
  }
  // South boulevard around JK «Веселка» & Respublika bypass
  for (let x = -340; x <= -120; x += 22) {
    birchSpots.push([x, 0.08, -733, 1.0 + (Math.abs(x) % 4) * 0.1]);
    bushSpots.push([x + 6, 0.08, -735, 0.85]);
    if (x < -198 || x > -186) {
      pineSpots.push([x, 0.08, -877, 1.0 + (Math.abs(x) % 3) * 0.18]);
    }
  }
  // Extra lush trees flanking Lypky Metro terrace & Mariinskyi edge
  for (const [bx, bz] of [
    [60, -220],
    [68, -220],
    [84, -220],
    [93, -220],
    [93, -198],
    [60, -198],
  ]) {
    planterSpots.push([bx, 0.02, bz]);
  }

  // Materials
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.92 }));
  const birchBarkMat = track(new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.85 }));
  const pineMat = track(new THREE.MeshStandardMaterial({ color: 0x165b33, roughness: 0.88 }));
  const pineSnowMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.94 }));
  const twigMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }));
  const shrubMat = track(new THREE.MeshStandardMaterial({ color: 0x1b6d3c, roughness: 0.9 }));
  const woodBoxMat = track(new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.82 }));
  const lightBulbMat = track(new THREE.MeshBasicMaterial({ color: 0xfde68a }));

  const dummy = new THREE.Object3D();

  // Instanced Pines (trunk + 2 leafy tiers + snow cap)
  if (pineSpots.length > 0) {
    const n = pineSpots.length;
    const tInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.18, 0.28, 1.7, 7)), trunkMat, n);
    const c1Inst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(1.7, 3.2, 8)), pineMat, n);
    const c2Inst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(1.25, 2.7, 8)), pineMat, n);
    const snInst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(0.82, 1.15, 8)), pineSnowMat, n);
    for (let i = 0; i < n; i++) {
      const [x, y, z, s] = pineSpots[i];
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.setScalar(s);
      dummy.position.set(x, y + 0.85 * s, z);
      dummy.updateMatrix();
      tInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 2.45 * s, z);
      dummy.updateMatrix();
      c1Inst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 3.95 * s, z);
      dummy.updateMatrix();
      c2Inst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 4.95 * s, z);
      dummy.updateMatrix();
      snInst.setMatrixAt(i, dummy.matrix);
    }
    tInst.instanceMatrix.needsUpdate = true;
    c1Inst.instanceMatrix.needsUpdate = true;
    c2Inst.instanceMatrix.needsUpdate = true;
    snInst.instanceMatrix.needsUpdate = true;
    root.add(tInst, c1Inst, c2Inst, snInst);
  }

  // Instanced Frosted Birch Trees (white trunk + frosty silver canopy puff)
  if (birchSpots.length > 0) {
    const n = birchSpots.length;
    const btInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.11, 0.19, 4.4, 7)), birchBarkMat, n);
    const bcInst = new THREE.InstancedMesh(track(new THREE.DodecahedronGeometry(1.35, 0)), twigMat, n);
    const bsInst = new THREE.InstancedMesh(track(new THREE.DodecahedronGeometry(0.95, 0)), pineSnowMat, n);
    for (let i = 0; i < n; i++) {
      const [x, y, z, s] = birchSpots[i];
      dummy.rotation.set(0, i * 1.7, 0);
      dummy.scale.setScalar(s);
      dummy.position.set(x, y + 2.2 * s, z);
      dummy.updateMatrix();
      btInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 4.7 * s, z);
      dummy.updateMatrix();
      bcInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x + 0.12 * s, y + 5.25 * s, z);
      dummy.updateMatrix();
      bsInst.setMatrixAt(i, dummy.matrix);
    }
    btInst.instanceMatrix.needsUpdate = true;
    bcInst.instanceMatrix.needsUpdate = true;
    bsInst.instanceMatrix.needsUpdate = true;
    root.add(btInst, bcInst, bsInst);
  }

  // Instanced Evergreen Winter Shrubs with snow caps
  if (bushSpots.length > 0) {
    const n = bushSpots.length;
    const bInst = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.75, 8, 7)), shrubMat, n);
    const bsInst = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.55, 7, 5)), pineSnowMat, n);
    for (let i = 0; i < n; i++) {
      const [x, y, z, s] = bushSpots[i];
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(s * 1.18, s * 0.78, s * 1.12);
      dummy.position.set(x, y + 0.42 * s, z);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
      dummy.scale.set(s * 0.9, s * 0.35, s * 0.85);
      dummy.position.set(x, y + 0.84 * s, z);
      dummy.updateMatrix();
      bsInst.setMatrixAt(i, dummy.matrix);
    }
    bInst.instanceMatrix.needsUpdate = true;
    bsInst.instanceMatrix.needsUpdate = true;
    root.add(bInst, bsInst);
  }

  // Festive Glowing Planter Boxes (wooden box + mini spruce + warm bulb topper)
  if (planterSpots.length > 0) {
    const n = planterSpots.length;
    const pBox = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1.15, 0.72, 1.15)), woodBoxMat, n);
    const pTree = new THREE.InstancedMesh(track(new THREE.ConeGeometry(0.52, 1.5, 7)), pineMat, n);
    const pBulb = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.11, 7, 7)), lightBulbMat, n);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = planterSpots[i];
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(x, y + 0.36, z);
      dummy.updateMatrix();
      pBox.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 1.42, z);
      dummy.updateMatrix();
      pTree.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 2.22, z);
      dummy.updateMatrix();
      pBulb.setMatrixAt(i, dummy.matrix);
    }
    pBox.instanceMatrix.needsUpdate = true;
    pTree.instanceMatrix.needsUpdate = true;
    pBulb.instanceMatrix.needsUpdate = true;
    root.add(pBox, pTree, pBulb);
  }

  scene.add(root);

  return {
    dispose: () => {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
