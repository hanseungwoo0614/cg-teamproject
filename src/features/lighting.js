'use strict';

// ============================================================================
// [팀원 B 자유 기능] 낮/밤 전환 + 전조등 스포트라이트 (광원 제어)
//
//  N : 낮 ↔ 밤 전환. 태양빛·주변광·하늘색·안개 거리를 2초 동안 서서히 보간한다.
//  L : 전조등 켜기/끄기. 차체 앞 좌/우에 스포트라이트 2개.
//
//  필수 조건 5(태양 1개 + Phong)를 확장한 부분
//   - 두 번째 종류의 광원: 위치가 있는 스포트라이트 (원뿔 cutoff + 거리 감쇠)
//   - 전조등 위치/방향을 탱크 계층 변환 결과(tank.rootMatrix)로 world 좌표로 변환
//     → 탱크가 이동·회전하면 빛도 함께 따라간다.
//   - 광원 상태 변화를 시간에 따라 보간 (갑자기 바뀌지 않음)
// ============================================================================

const NIGHT_PRESET = {
  sunColor: [0.13, 0.16, 0.26],     // 달빛: 어둡고 푸른 방향광
  ambientColor: [0.10, 0.12, 0.20],
  skyColor: [0.02, 0.03, 0.07],
  fogNear: 35,
  fogFar: 150,
};

const HEADLIGHT = {
  LAMPS_X: [-0.8, 0.8],             // 차체 local x (좌/우)
  LAMP_Y: 1.38,                     // 차체 윗면 바로 위
  LAMP_Z: 1.6,                      // 차체 앞쪽
  DIR: [0, -0.16, 1],               // 차체 local 에서 약간 아래 앞쪽을 비춤
  COLOR: [2.6, 2.45, 2.1],          // 1 보다 크게 주어 감쇠 후에도 충분히 밝게
  INNER_DEG: 13,
  OUTER_DEG: 24,
  ATTEN: [0.045, 0.0075],           // 약 100m 범위용 감쇠 계수
};

const LightingFeature = {
  night: 0,           // 0 = 낮, 1 = 밤 (보간 중에는 그 사이)
  nightTarget: 0,
  headlightOn: false,
  headlightLevel: 0,  // 0 ~ 1 (켜고 끌 때 0.25초 동안 서서히)
  spotPos: new Float32Array(6),
  spotDir: new Float32Array(6),
  tank: null,

  init(gl, program) {
    this.gl = gl;
    this.U = {};
    for (const name of ['uSpotIntensity', 'uSpotPos', 'uSpotDir', 'uSpotColor',
      'uSpotCosInner', 'uSpotCosOuter', 'uSpotAtten']) {
      this.U[name] = gl.getUniformLocation(program, name);
    }
    // 낮 값은 scene.js 의 LIGHTING 초기값을 복사해 둔다.
    this.day = {
      sunColor: [...LIGHTING.sunColor],
      ambientColor: [...LIGHTING.ambientColor],
      skyColor: [...LIGHTING.skyColor],
      fogNear: LIGHTING.fogNear,
      fogFar: LIGHTING.fogFar,
    };
    this.hud = document.getElementById('lightStatus');
    this.updateHud();
  },

  onKeyDown(code) {
    if (code === 'KeyN') this.nightTarget = this.nightTarget ? 0 : 1;
    if (code === 'KeyL') this.headlightOn = !this.headlightOn;
    if (code === 'KeyN' || code === 'KeyL') this.updateHud();
  },

  updateHud() {
    if (!this.hud) return;
    this.hud.textContent = `${this.nightTarget ? '밤' : '낮'} · 전조등 ${this.headlightOn ? 'ON' : 'OFF'}`;
  },

  update(dt, tank) {
    this.tank = tank;

    // 1) 낮/밤 값을 목표 쪽으로 이동 (2초에 걸쳐) 후 smoothstep 으로 부드럽게 보간
    this.night = approach(this.night, this.nightTarget, dt / 2.0);
    const t = this.night * this.night * (3 - 2 * this.night);
    for (const key of ['sunColor', 'ambientColor', 'skyColor']) {
      for (let i = 0; i < 3; i++) {
        LIGHTING[key][i] = lerpNum(this.day[key][i], NIGHT_PRESET[key][i], t);
      }
    }
    LIGHTING.fogNear = lerpNum(this.day.fogNear, NIGHT_PRESET.fogNear, t);
    LIGHTING.fogFar = lerpNum(this.day.fogFar, NIGHT_PRESET.fogFar, t);

    // 2) 전조등 밝기
    this.headlightLevel = approach(this.headlightLevel, this.headlightOn ? 1 : 0, dt / 0.25);

    // 3) 전조등 위치/방향: 차체 local 좌표 → world (tank.rootMatrix = T · Ry(heading))
    //    위치는 점(w = 1) 변환, 방향은 벡터(w = 0) 변환이라 이동 성분을 빼고 회전만 적용한다.
    const m = tank.rootMatrix;
    const d = HEADLIGHT.DIR;
    const dir = norm3([
      m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
      m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
      m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
    ]);
    HEADLIGHT.LAMPS_X.forEach((x, i) => {
      // 램프 렌즈보다 살짝 앞에 광원을 두어 램프 자신의 면은 비추지 않게 한다.
      const p = transformPoint(m, [x, HEADLIGHT.LAMP_Y, HEADLIGHT.LAMP_Z + 0.2]);
      this.spotPos.set(p, i * 3);
      this.spotDir.set(dir, i * 3);
    });
  },

  /** main.js 의 frame() 에서 태양광 uniform 과 함께 호출 */
  applyUniforms() {
    const gl = this.gl, U = this.U;
    gl.uniform1f(U.uSpotIntensity, this.headlightLevel);
    gl.uniform3fv(U.uSpotPos, this.spotPos);
    gl.uniform3fv(U.uSpotDir, this.spotDir);
    gl.uniform3fv(U.uSpotColor, HEADLIGHT.COLOR);
    gl.uniform1f(U.uSpotCosInner, Math.cos(HEADLIGHT.INNER_DEG * DEG));
    gl.uniform1f(U.uSpotCosOuter, Math.cos(HEADLIGHT.OUTER_DEG * DEG));
    gl.uniform2fv(U.uSpotAtten, HEADLIGHT.ATTEN);
  },

  /** 전조등 램프 모형: 차체(rootMatrix)의 자식. 켜지면 렌즈가 조명 없이(unlit) 밝게 빛난다. */
  draw(r, assets) {
    if (!this.tank) return;
    const { cylinder } = assets.meshes;
    const { metal } = assets.textures;
    const M = assets.materials;
    const root = this.tank.rootMatrix;
    const glow = this.headlightLevel;

    for (const x of HEADLIGHT.LAMPS_X) {
      // 원기둥(Y 축)을 Rx(90°) 로 눕혀 앞(+Z)을 보게 한다.
      r.draw(cylinder, part(root, [x, HEADLIGHT.LAMP_Y, HEADLIGHT.LAMP_Z], [90, 0, 0],
        [0.14, 0.08, 0.14]), metal, M.metal, { tint: [0.35, 0.36, 0.32] });
      // 렌즈: 꺼져 있으면 어두운 유리, 켜지면 흰빛
      const lens = [lerpNum(0.25, 3.0, glow), lerpNum(0.25, 2.9, glow), lerpNum(0.22, 2.5, glow)];
      r.draw(cylinder, part(root, [x, HEADLIGHT.LAMP_Y, HEADLIGHT.LAMP_Z + 0.085], [90, 0, 0],
        [0.11, 0.01, 0.11]), metal, M.metal, { tint: lens, unlit: glow > 0.01 });
    }
  },
};

function approach(value, target, step) {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}
