'use strict';

// ============================================================================
// [팀원 A 자유 기능 2] 탄도 예측선   (담당: 고영민)
//
//  T : 예측선 켜기 / 끄기
//
//  포신을 움직이면, Space 로 쏘았을 때 포탄이 날아갈 길을 점선으로 미리 보여 준다.
//  땅에 떨어질 자리에는 착탄 표시(납작한 원판)를, 표적에 맞을 길이면 빨간색으로 바꾼다.
//
//  1) 출발값  - 포구 위치 p0 와 처음 속도 v0 = 방향 · 속력 은 fire.js 와 똑같이
//               tank.getMuzzle() (계층 변환 결과)에서 얻는다.                (Ch.04)
//  2) 포물선  - 중력만 받는 물체의 위치는 시간 t 의 식으로 바로 계산된다.
//                  p(t) = p0 + v0·t + ½·g·t²      (g = (0, -9.8, 0))        (Ch.02 벡터)
//               fire.js 는 프레임마다 조금씩 더해 가며(오일러) 움직이고,
//               여기서는 같은 운동을 "식"으로 미리 계산해 점을 찍는다.
//  3) 착탄점  - p(t) 의 y 가 0 이 되는 t 를 2차방정식 근의 공식으로 구한다.
//  4) 명중 예측 - 점과 점 사이 선분마다 fire.js 의 findHitTarget(표적판 역행렬 검사)을
//               그대로 재사용한다. → 예측과 실제 판정이 같은 규칙을 쓴다.     (Ch.04)
//               맞는 구간을 찾으면 이분 탐색으로 표적판에 닿는 정확한 지점을 구한다.
//  5) 그리기  - 점 하나하나는 구 메시를 T · S Model 행렬로 재사용한다.
//               점들이 포구 → 착탄점 방향으로 흘러가도록 시간에 따라 살짝 민다. (Ch.03, Ch.04)
// ============================================================================

const TRAJ = {
  STEP: 0.08,          // 점 사이 시간 간격 (s) → 점 간격 = 속력 × STEP
  DOT_RADIUS: 0.18,    // 점 크기 (m)
  FLOW_SPEED: 0.6,     // 점이 흘러가는 속도 (간격/s)
  MARK_RADIUS: 1.6,    // 착탄 표시 원판 반지름 (m)
  COLOR: [1.4, 1.15, 0.3],       // 기본: 노란색 (1 보다 크게 → 안개 속에서도 밝게)
  HIT_COLOR: [1.6, 0.25, 0.2],   // 표적에 맞을 때: 빨간색
};

const TrajectoryFeature = {
  enabled: true,
  dots: [],          // 그릴 점들의 world 위치
  landing: null,     // 착탄점 (땅에 떨어질 때)
  hitTarget: null,   // 맞을 표적 (있으면)
  hitPoint: null,    // 표적에 맞는 위치
  flow: 0,           // 점 흐름 애니메이션 (0 ~ 1)

  onKeyDown(code) {
    if (code === 'KeyT') this.enabled = !this.enabled;
  },

  // 2) 포물선 위의 한 점:  p(t) = p0 + v0·t + ½·g·t²
  positionAt(p0, v0, t) {
    return [
      p0[0] + v0[0] * t,
      p0[1] + v0[1] * t - 0.5 * FIRE.GRAVITY * t * t,
      p0[2] + v0[2] * t,
    ];
  },

  update(dt, tank, scene) {
    this.dots = [];
    this.landing = null;
    this.hitTarget = null;
    this.hitPoint = null;
    if (!this.enabled) return;

    this.flow = (this.flow + TRAJ.FLOW_SPEED * dt) % 1;

    // 1) 출발값: fire.js 의 fire() 와 같은 값
    const { position: p0, direction } = tank.getMuzzle();
    const v0 = direction.map((d) => d * FIRE.SHELL_SPEED);

    // 3) 착탄 시간: y(t) = y0 + vy·t - ½g·t² = 0
    //    → ½g·t² - vy·t - y0 = 0 의 양수 근  t = (vy + √(vy² + 2g·y0)) / g
    const g = FIRE.GRAVITY;
    const vy = v0[1];
    const tLand = (vy + Math.sqrt(vy * vy + 2 * g * p0[1])) / g;
    const tEnd = Math.min(tLand, FIRE.MAX_AGE);

    // 4) 명중 예측: 점 사이 선분(prev → position)을 fire.js 의 판정에 넘긴다
    let prev = p0, tPrev = 0;
    for (let i = 1; ; i++) {
      const t = Math.min(i * TRAJ.STEP, tEnd);
      const p = this.positionAt(p0, v0, t);
      const target = FireFeature.findHitTarget({ prev, position: p }, scene);
      if (target) {
        // 이분 탐색: [tPrev, t] 구간을 반씩 줄여 표적판에 처음 닿는 시간을 찾는다
        let lo = tPrev, hi = t;
        for (let k = 0; k < 10; k++) {
          const mid = (lo + hi) / 2;
          const seg = { prev: this.positionAt(p0, v0, lo), position: this.positionAt(p0, v0, mid) };
          if (FireFeature.findHitTarget(seg, scene)) hi = mid; else lo = mid;
        }
        this.hitTarget = target;
        this.hitPoint = this.positionAt(p0, v0, hi);
        break;
      }
      if (t >= tEnd) {
        if (tLand <= FIRE.MAX_AGE) this.landing = [p[0], 0, p[2]];
        break;
      }
      prev = p;
      tPrev = t;
    }
    const tStop = this.hitPoint ? null : tEnd;

    // 5) 그릴 점: 간격 STEP 마다, flow 만큼 밀어서 → 점이 앞으로 흘러가 보인다
    for (let k = 0; ; k++) {
      const t = (k + this.flow) * TRAJ.STEP;
      if (t < TRAJ.STEP * 0.5) continue;            // 포구 바로 앞 점은 생략
      const p = this.positionAt(p0, v0, t);
      if (tStop !== null && t > tStop) break;
      if (tStop === null && this.passed(p0, this.hitPoint, p)) break;
      this.dots.push(p);
      if (k > 200) break;
    }
  },

  // 점 p 가 포구에서 볼 때 명중 지점보다 멀리 있으면 true (명중 지점에서 점선을 끊기 위해)
  passed(p0, hit, p) {
    const dx = hit[0] - p0[0], dz = hit[2] - p0[2];
    const along = (p[0] - p0[0]) * dx + (p[2] - p0[2]) * dz;
    return along > dx * dx + dz * dz;
  },

  draw(r, assets) {
    if (!this.enabled) return;
    const { sphere, cylinder } = assets.meshes;
    const { metal } = assets.textures;
    const M = assets.materials;
    const color = this.hitTarget ? TRAJ.HIT_COLOR : TRAJ.COLOR;
    const d = TRAJ.DOT_RADIUS;

    // 점선: 구 메시 하나를 T(위치) · S(작게) 로 여러 번 그린다. 스스로 빛나는 표시라 unlit.
    for (const p of this.dots) {
      const m = mat4.create();
      mat4.translate(m, m, p);
      mat4.scale(m, m, [d, d, d]);
      r.draw(sphere, m, metal, M.metal, { unlit: true, tint: color });
    }

    // 명중 지점: 조금 큰 빨간 구
    if (this.hitPoint) {
      const m = mat4.create();
      mat4.translate(m, m, this.hitPoint);
      mat4.scale(m, m, [0.3, 0.3, 0.3]);
      r.draw(sphere, m, metal, M.metal, { unlit: true, tint: color });
    }

    // 착탄 표시: 원기둥을 아주 납작하게 눌러(S) 땅 위에 깐 원판. 크기가 숨 쉬듯 변한다.
    if (this.landing) {
      const pulse = 1 + 0.15 * Math.sin(this.flow * 2 * Math.PI);
      const s = TRAJ.MARK_RADIUS * pulse;
      const m = mat4.create();
      mat4.translate(m, m, [this.landing[0], 0.03, this.landing[2]]);
      mat4.scale(m, m, [s, 0.02, s]);
      r.draw(cylinder, m, metal, M.metal, { unlit: true, tint: color });
    }
  },
};
