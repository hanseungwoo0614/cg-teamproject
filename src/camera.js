'use strict';

// ============================================================================
// 카메라 (Ch.05 정점 처리 - View / Projection 변환)
//
// lookAt / perspective 는 HW1 (= HW0 강의자료) 의 함수를 그대로 사용한다.
//  - 이 perspective 는 near → NDC z=+1, far → NDC z=-1 로 보내므로
//    main.js 에서 HW1 과 똑같이 clearDepth(0) + depthFunc(GREATER) 를 쓴다.
//
// 시점 3가지 (HW2 의 cameraMode 분기를 확장):
//   1. 3인칭 추적 : 포탑이 바라보는 방향 뒤쪽에서 따라감 (부드럽게 보간)
//   2. 포수 조준경 : 포신 좌표계(계층 변환 결과)에 붙은 1인칭 시점, 좁은 FOV = 줌
//   3. 전체 조망  : 사격장 전체를 내려다봄. 마우스 드래그로 회전, 휠로 줌
// ============================================================================

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

function lookAt(eye, at, up) {
  const n = norm3(sub(eye, at));   // forward (카메라 뒤쪽)
  const u = norm3(cross3(up, n));  // right
  const v = cross3(n, u);          // corrected up
  return new Float32Array([
    u[0], v[0], n[0], 0,
    u[1], v[1], n[1], 0,
    u[2], v[2], n[2], 0,
    -dot3(u, eye), -dot3(v, eye), -dot3(n, eye), 1,
  ]);
}

function perspective(fovyDeg, aspect, near, far) {
  const cot = 1.0 / Math.tan((fovyDeg * Math.PI / 180) / 2);
  return new Float32Array([
    cot / aspect, 0, 0, 0,
    0, cot, 0, 0,
    0, 0, (far + near) / (far - near), -1,
    0, 0, (2 * near * far) / (far - near), 0,
  ]);
}

/** 4x4 행렬로 점 변환 (w = 1) */
function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

const CAMERA_MODES = ['3인칭 추적', '포수 조준경', '전체 조망'];

class Camera {
  constructor() {
    this.mode = 0;
    this.eye = [0, 8, -14];
    this.target = [0, 1, 0];
    this.fov = 55;
    // 전체 조망 궤도 카메라 (구면 좌표)
    this.orbitYaw = Math.PI * 0.25;
    this.orbitPitch = 0.75;
    this.orbitRadius = 75;
  }

  setMode(mode) {
    this.mode = mode;
    this.snap = true; // 모드 전환 직후에는 보간 없이 바로 이동
  }

  /** 마우스 드래그 (전체 조망 모드에서만 사용) */
  orbit(dx, dy) {
    if (this.mode !== 2) return;
    this.orbitYaw -= dx * 0.005;
    this.orbitPitch = Math.min(1.45, Math.max(0.15, this.orbitPitch + dy * 0.005));
  }

  zoom(delta) {
    if (this.mode !== 2) return;
    this.orbitRadius = Math.min(140, Math.max(15, this.orbitRadius * (1 + delta * 0.001)));
  }

  update(dt, tank) {
    let desiredEye, desiredTarget;

    if (this.mode === 0) {
      // 3인칭: 차체 방향 + 포탑 회전 = 포탑이 실제로 바라보는 world 방향
      const yaw = tank.heading + tank.turretYaw;
      const dir = [Math.sin(yaw), 0, Math.cos(yaw)];
      const p = tank.position;
      desiredEye = [p[0] - dir[0] * 11, p[1] + 5, p[2] - dir[2] * 11];
      desiredTarget = [p[0] + dir[0] * 8, p[1] + 1.5, p[2] + dir[2] * 8];
      this.fov = 55;
    } else if (this.mode === 1) {
      // 포수 조준경: tank.barrelMatrix 는 포신 관절의 world 행렬 (계층 변환 결과)
      // 포신 좌표계 기준 위쪽·뒤쪽에 눈을 두고, 포신 앞 먼 곳을 바라본다.
      desiredEye = transformPoint(tank.barrelMatrix, [0, 0.45, -0.4]);
      desiredTarget = transformPoint(tank.barrelMatrix, [0, 0.45, 60]);
      this.fov = 22; // 좁은 화각 = 조준경 확대 효과
    } else {
      const r = this.orbitRadius, pitch = this.orbitPitch, yaw = this.orbitYaw;
      desiredEye = [
        r * Math.cos(pitch) * Math.sin(yaw),
        r * Math.sin(pitch),
        r * Math.cos(pitch) * Math.cos(yaw),
      ];
      desiredTarget = [0, 0, 0];
      this.fov = 50;
    }

    // 조준경은 포신에 딱 붙어 있어야 하므로 보간하지 않는다.
    if (this.snap || this.mode === 1) {
      this.eye = desiredEye;
      this.target = desiredTarget;
      this.snap = false;
    } else {
      const t = 1 - Math.exp(-dt * 6); // 프레임레이트와 무관한 지수 보간
      for (let i = 0; i < 3; i++) {
        this.eye[i] += (desiredEye[i] - this.eye[i]) * t;
        this.target[i] += (desiredTarget[i] - this.target[i]) * t;
      }
    }
  }

  viewMatrix() {
    return lookAt(this.eye, this.target, [0, 1, 0]);
  }

  projectionMatrix(aspect) {
    return perspective(this.fov, aspect, 0.1, 400);
  }
}
