'use strict';

// ============================================================================
// 사격장 장면 구성: 바닥, 표적, 나무 상자, 콘크리트 방벽, 조명/재질 설정
// ============================================================================

// 재질 (Phong 계수). 재질 특성에 맞게 specular 를 다르게 준다.
const MATERIALS = {
  metal:  { ka: 0.35, kd: 0.75, ks: 0.9,  shininess: 64 }, // 포신·바퀴: 강한 하이라이트
  paint:  { ka: 0.4,  kd: 0.85, ks: 0.3,  shininess: 20 }, // 도장된 장갑: 약한 광택
  rubber: { ka: 0.4,  kd: 0.8,  ks: 0.05, shininess: 4 },  // 궤도
  ground: { ka: 0.45, kd: 0.8,  ks: 0.02, shininess: 2 },  // 흙/풀: 거의 무광
  wood:   { ka: 0.4,  kd: 0.85, ks: 0.08, shininess: 8 },
  target: { ka: 0.45, kd: 0.8,  ks: 0.2,  shininess: 16 },
  concrete: { ka: 0.4, kd: 0.8, ks: 0.05, shininess: 4 },
};

// 광원 (팀원 B 가 낮/밤 전환 등을 할 때 이 값을 바꾸면 된다)
const LIGHTING = {
  sunDir: norm3([0.4, 0.8, -0.45]),   // 표면 → 태양 방향 (사격선 뒤쪽 위에서 비춤 → 표적 앞면이 밝게)
  sunColor: [1.0, 0.96, 0.88],
  ambientColor: [0.55, 0.62, 0.72],   // 하늘빛이 섞인 주변광
  skyColor: [0.62, 0.74, 0.86],       // 배경 + 안개 색
  fogNear: 90,
  fogFar: 260,
};

class Scene {
  constructor() {
    // 표적: 위치, 바라보는 방향, 넘어진 정도(0 = 서 있음, 1 = 완전히 넘어짐)
    this.targets = [
      { position: [0, 0, 10], yaw: 180 * DEG, fall: 0 },
      { position: [-18, 0, 25], yaw: 160 * DEG, fall: 0 },
      { position: [20, 0, 32], yaw: 200 * DEG, fall: 0 },
      { position: [-35, 0, 55], yaw: 170 * DEG, fall: 0 },
      { position: [8, 0, 65], yaw: 185 * DEG, fall: 0 },
      { position: [40, 0, 70], yaw: 210 * DEG, fall: 0 },
    ];

    this.crates = [
      { position: [-8, 0, -20], size: 1.0, yaw: 15 },
      { position: [-9.6, 0, -18.4], size: 0.8, yaw: -10 },
      { position: [12, 0, -10], size: 1.2, yaw: 40 },
      { position: [-25, 0, 8], size: 1.0, yaw: 0 },
      { position: [28, 0, 15], size: 1.0, yaw: 25 },
      { position: [28, 2.0, 15], size: 0.7, yaw: 50 },
    ];

    // 콘크리트 방벽: 출발 지점 양옆에 늘어선 사격 대기선
    this.barriers = [];
    for (const x of [-12, 12]) {
      for (let z = -55; z <= -30; z += 5) {
        this.barriers.push({ position: [x, 0, z], yaw: 90 });
      }
    }
  }

  draw(r, assets) {
    const { cube, plane } = assets.meshes;
    const T = assets.textures;
    const M = assets.materials;

    // 바닥: 200 x 200 m 평면에 텍스처를 40 x 40 번 반복 (REPEAT + mipmap)
    const ground = mat4.create();
    mat4.scale(ground, ground, [100, 1, 100]);
    r.draw(plane, ground, T.ground, M.ground, { uvScale: [40, 40] });

    // 표적: 받침 기둥 2개 + 표적판. 아래쪽 경첩(hinge)을 기준으로 넘어진다.
    for (const tg of this.targets) {
      const base = mat4.create();
      mat4.translate(base, base, tg.position);
      mat4.rotateY(base, base, tg.yaw);
      // hinge frame: 표적판 아래쪽 경첩을 기준으로 뒤로(-Z) 넘어진다.
      const hinge = mat4.clone(base);
      mat4.rotateX(hinge, hinge, -tg.fall * 90 * DEG);

      for (const x of [-1.0, 1.0]) {
        r.draw(cube, part(hinge, [x, 1.0, 0], null, [0.08, 1.0, 0.08]), T.wood, M.wood);
      }
      r.draw(cube, part(hinge, [0, 2.4, 0], null, [1.3, 1.3, 0.05]), T.target, M.target);
      // 바닥 받침 (넘어지지 않는 부분)
      r.draw(cube, part(base, [0, 0.1, 0], null, [1.4, 0.1, 0.3]), T.wood, M.wood,
        { tint: [0.7, 0.7, 0.7] });
    }

    for (const c of this.crates) {
      const s = c.size;
      r.draw(cube, part(mat4.create(), [c.position[0], c.position[1] + s, c.position[2]],
        [0, c.yaw, 0], [s, s, s]), T.wood, M.wood);
    }

    for (const b of this.barriers) {
      const m = mat4.create();
      mat4.translate(m, m, b.position);
      mat4.rotateY(m, m, b.yaw * DEG);
      r.draw(cube, part(m, [0, 0.4, 0], null, [2.2, 0.4, 0.5]), T.metal, M.concrete,
        { tint: [1.5, 1.45, 1.35] });
      r.draw(cube, part(m, [0, 1.1, 0], null, [2.0, 0.3, 0.25]), T.metal, M.concrete,
        { tint: [1.5, 1.45, 1.35] });
    }
  }
}
