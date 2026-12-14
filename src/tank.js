'use strict';

// ============================================================================
// 탱크 (Ch.04 좌표계와 변환 - 계층적 변환)
//
// HW1 drawRobotArm() 의 구조를 그대로 확장했다.
//   - 관절(frame) 행렬은 부모를 clone 해서 이어 붙이고
//   - 부품 모양(geometry) 행렬에만 scale 을 적용해 자식에게 scale 이 상속되지 않게 한다.
//
//   tankRoot  = T(position) · Ry(heading)                  ← W/S/A/D
//   ├─ 차체, 경사장갑, 궤도 (geometry)
//   ├─ 바퀴 x10 = tankRoot · T(바퀴 위치) · Rx(wheelSpin)   ← 이동 거리만큼 회전
//   └─ turretFrame = tankRoot · T(포탑 링) · Ry(turretYaw)  ← ← / →
//       ├─ 포탑, 해치, 안테나 (geometry)
//       └─ barrelFrame = turretFrame · T(포이) · Rx(-pitch) ← ↑ / ↓
//           ├─ 방패(mantlet), 포신, 포구 (geometry)
//           └─ (포구 끝 = barrelFrame 의 (0, 0, MUZZLE_Z))
//
// 좌표 규칙: 탱크 local 의 +Z 가 앞, +Y 가 위.
// ============================================================================

const { mat4 } = glMatrix;
const DEG = Math.PI / 180;

const TANK = {
  MOVE_SPEED: 9,          // m/s
  TURN_SPEED: 70 * DEG,   // rad/s (차체 회전)
  TURRET_SPEED: 60 * DEG, // rad/s
  PITCH_SPEED: 25 * DEG,
  PITCH_MIN: -5 * DEG,
  PITCH_MAX: 25 * DEG,
  WHEEL_RADIUS: 0.38,
  FIELD_LIMIT: 92,        // 사격장 밖으로 나가지 않도록
  MUZZLE_Z: 3.15,         // barrelFrame 기준 포구 끝 위치
};

class Tank {
  constructor() {
    this.position = [0, 0, -40];
    this.heading = 0;       // 차체 방향 (Y 축 회전)
    this.turretYaw = 0;     // 차체 기준 포탑 회전
    this.barrelPitch = 5 * DEG;
    this.wheelSpin = 0;

    // 매 프레임 draw() 에서 계산되는 world 행렬 (카메라·포탄 발사에서 사용)
    this.rootMatrix = mat4.create();
    this.turretMatrix = mat4.create();
    this.barrelMatrix = mat4.create();
    this.buildMatrices();
  }

  /** 키보드 입력(누르고 있는 키 집합)에 따라 상태 갱신 */
  update(dt, keys) {
    // 차체 회전 / 전후진
    let turn = 0, move = 0;
    if (keys.has('KeyA')) turn += 1;
    if (keys.has('KeyD')) turn -= 1;
    if (keys.has('KeyW')) move += 1;
    if (keys.has('KeyS')) move -= 1;
    // 후진할 때는 실제 차량처럼 조향 방향을 반대로
    this.heading += turn * TANK.TURN_SPEED * dt * (move < 0 ? -1 : 1);

    const dist = move * TANK.MOVE_SPEED * dt;
    this.position[0] += Math.sin(this.heading) * dist;
    this.position[2] += Math.cos(this.heading) * dist;
    this.position[0] = clamp(this.position[0], -TANK.FIELD_LIMIT, TANK.FIELD_LIMIT);
    this.position[2] = clamp(this.position[2], -TANK.FIELD_LIMIT, TANK.FIELD_LIMIT);

    // 바퀴는 굴러간 거리 / 반지름 만큼 회전 (호의 길이 = r·θ)
    // 제자리 회전 시에도 조금 굴러가 보이도록 turn 성분을 더한다.
    this.wheelSpin += (dist + turn * dt * 1.5) / TANK.WHEEL_RADIUS;

    // 포탑 / 포신
    if (keys.has('ArrowLeft')) this.turretYaw += TANK.TURRET_SPEED * dt;
    if (keys.has('ArrowRight')) this.turretYaw -= TANK.TURRET_SPEED * dt;
    if (keys.has('ArrowUp')) this.barrelPitch += TANK.PITCH_SPEED * dt;
    if (keys.has('ArrowDown')) this.barrelPitch -= TANK.PITCH_SPEED * dt;
    this.barrelPitch = clamp(this.barrelPitch, TANK.PITCH_MIN, TANK.PITCH_MAX);

    this.buildMatrices();
  }

  /** 관절(frame) 행렬만 계산한다. 부품 geometry 행렬은 draw() 에서 만든다. */
  buildMatrices() {
    const root = mat4.create();
    mat4.translate(root, root, this.position);
    mat4.rotateY(root, root, this.heading);
    this.rootMatrix = root;

    const turret = mat4.clone(root);
    mat4.translate(turret, turret, [0, 1.3, -0.2]);   // 포탑 링 위치
    mat4.rotateY(turret, turret, this.turretYaw);
    this.turretMatrix = turret;

    const barrel = mat4.clone(turret);
    mat4.translate(barrel, barrel, [0, 0.3, 1.0]);    // 포이(포신 회전축) 위치
    // Rx(θ) 는 +Z 를 (0, -sinθ, cosθ) 로 보내므로 -pitch 를 주어야 포신이 위로 든다.
    mat4.rotateX(barrel, barrel, -this.barrelPitch);
    this.barrelMatrix = barrel;
  }

  /** 포구 끝 위치와 발사 방향 (팀원 A 포탄 발사에서 사용) */
  getMuzzle() {
    const m = this.barrelMatrix;
    const position = transformPoint(m, [0, 0, TANK.MUZZLE_Z]);
    const direction = norm3([m[8], m[9], m[10]]); // barrelFrame 의 local +Z 축
    return { position, direction };
  }

  draw(r, assets) {
    const { cube, cylinder } = assets.meshes;
    const { camo, metal } = assets.textures;
    const M = assets.materials;

    // --- 차체 (root 의 자식) -------------------------------------------------
    r.draw(cube, part(this.rootMatrix, [0, 0.95, 0], null, [1.1, 0.35, 1.8]),
      camo, M.paint, { uvScale: [2, 1] });
    // 앞쪽 경사 장갑: 기울어진 판
    r.draw(cube, part(this.rootMatrix, [0, 0.82, 1.95], [-35, 0, 0], [1.05, 0.22, 0.3]),
      camo, M.paint);
    // 뒤쪽 엔진 덮개
    r.draw(cube, part(this.rootMatrix, [0, 1.32, -1.3], null, [0.95, 0.05, 0.45]),
      metal, M.metal, { tint: [0.45, 0.48, 0.4] });

    // 궤도 (좌/우)
    for (const side of [-1, 1]) {
      r.draw(cube, part(this.rootMatrix, [side * 1.25, 0.48, 0], null, [0.32, 0.42, 2.05]),
        metal, M.rubber, { tint: [0.28, 0.28, 0.26], uvScale: [3, 1] });
    }

    // 바퀴 x10: Rz(90°) 로 원기둥 축(Y)을 X 축으로 눕힌 뒤, 바퀴 축(X) 기준으로 굴린다.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const z = -1.6 + i * 0.8;
        const wheel = mat4.clone(this.rootMatrix);
        mat4.translate(wheel, wheel, [side * 1.62, 0.42, z]);
        mat4.rotateX(wheel, wheel, this.wheelSpin);
        mat4.rotateZ(wheel, wheel, 90 * DEG);
        mat4.scale(wheel, wheel, [TANK.WHEEL_RADIUS, 0.1, TANK.WHEEL_RADIUS]);
        r.draw(cylinder, wheel, metal, M.metal, { tint: [0.55, 0.57, 0.5] });
      }
    }

    // --- 포탑 (turretFrame 의 자식) -----------------------------------------
    r.draw(cube, part(this.turretMatrix, [0, 0.3, 0], null, [0.85, 0.3, 1.05]),
      camo, M.paint);
    r.draw(cylinder, part(this.turretMatrix, [0.35, 0.65, -0.35], null, [0.28, 0.06, 0.28]),
      metal, M.metal, { tint: [0.5, 0.52, 0.45] });
    r.draw(cube, part(this.turretMatrix, [-0.6, 1.4, -0.8], null, [0.015, 0.8, 0.015]),
      metal, M.metal, { tint: [0.2, 0.2, 0.2] });

    // --- 포신 (barrelFrame 의 자식) -----------------------------------------
    r.draw(cube, part(this.barrelMatrix, [0, 0, 0.05], null, [0.38, 0.22, 0.18]),
      camo, M.paint);
    // 원기둥(Y 축)을 Rx(90°) 로 눕혀 Z 축(앞) 방향 포신으로 만든다.
    r.draw(cylinder, part(this.barrelMatrix, [0, 0, 1.6], [90, 0, 0], [0.09, 1.45, 0.09]),
      metal, M.metal, { tint: [0.6, 0.62, 0.58] });
    r.draw(cylinder, part(this.barrelMatrix, [0, 0, 3.0], [90, 0, 0], [0.14, 0.15, 0.14]),
      metal, M.metal, { tint: [0.5, 0.5, 0.48] });
  }
}

/**
 * 부모 frame 을 복사한 뒤 T · R · S 를 적용한 부품 geometry 행렬.
 * (HW1 의 upperArm = clone(shoulder) → translate → scale 과 같은 패턴)
 */
function part(parent, t, rotDeg, s) {
  const m = mat4.clone(parent);
  mat4.translate(m, m, t);
  if (rotDeg) {
    mat4.rotateX(m, m, rotDeg[0] * DEG);
    mat4.rotateY(m, m, rotDeg[1] * DEG);
    mat4.rotateZ(m, m, rotDeg[2] * DEG);
  }
  mat4.scale(m, m, s);
  return m;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
