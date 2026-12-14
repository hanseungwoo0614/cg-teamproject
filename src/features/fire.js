'use strict';

// ============================================================================
// [팀원 A 자유 기능] 포탄 발사 · 표적 명중 판정 · 표적 쓰러짐   (담당: 고영민)
//
//  Space : 발사      R : 쓰러진 표적 다시 세우기
//
//  1) 발사   - 포구 위치·방향을 tank.barrelMatrix(계층 변환 결과)에서 꺼낸다.  (Ch.04)
//  2) 비행   - 매 프레임 속도에 중력을 더하고, 위치 += 속도 · dt.            (Ch.02 벡터)
//  3) 명중   - 포탄의 world 좌표에 "표적판 Model 행렬의 역행렬"을 곱해
//              표적판 local 좌표로 옮긴 뒤, 표적판 상자 범위 안인지 검사한다. (Ch.04 좌표계 변환)
//  4) 쓰러짐 - target.fall 을 0 → 1 로 올리면 scene.js 의 경첩(hinge) 프레임이
//              Rx(-fall · 90°) 로 회전하며 표적판·기둥이 함께 넘어간다.       (Ch.04 계층 변환)
//  5) 그리기 - 포탄과 폭발은 구 메시 하나를 T · S Model 행렬로 재사용한다.     (Ch.03, Ch.04)
// ============================================================================

const FIRE = {
  SHELL_SPEED: 60,      // 발사 속도 (m/s)
  GRAVITY: 9.8,         // 중력 가속도 (m/s²)
  RELOAD_TIME: 0.8,     // 재장전 시간 (s) - 연사 방지
  SHELL_RADIUS: 0.12,   // 포탄 반지름 (m)
  MAX_AGE: 6,           // 이 시간이 지나면 포탄 제거
  BLAST_TIME: 0.45,     // 폭발 이펙트 지속 시간 (s)
  FALL_ACCEL: 6,        // 표적이 넘어질 때 각가속도 (fall 단위 / s²)

  // 표적판 크기: scene.js 의 part(hinge, [0, 2.4, 0], null, [1.3, 1.3, 0.05]) 와 같은 값
  // (큐브 메시는 -1 ~ 1 이므로 scale 값이 곧 "중심에서 면까지 거리")
  BOARD_CENTER_Y: 2.4,
  BOARD_HALF: [1.3, 1.3, 0.05],
};

const FireFeature = {
  shells: [],     // { position, velocity, age }
  blasts: [],     // { position, age, hit }
  reload: 0,
  hits: 0,
  shots: 0,
  hud: null,

  onKeyDown(code, tank, scene) {
    if (code === 'Space') this.fire(tank);
    if (code === 'KeyR') this.resetTargets(scene);
    // 자유 기능 2 (trajectory.js): main.js 를 고치지 않도록 포격 기능 안에서 함께 호출
    if (typeof TrajectoryFeature !== 'undefined') TrajectoryFeature.onKeyDown(code);
  },

  // --------------------------------------------------------------------------
  // 1) 발사: 계층 변환으로 계산된 포신 행렬에서 포구 위치와 방향을 얻는다.
  //    tank.getMuzzle() 은 barrelMatrix · (0, 0, MUZZLE_Z, 1) 로 포구 끝(점)을,
  //    barrelMatrix 의 3번째 열(local +Z 축)로 포신 방향(벡터)을 구한다.
  //    → 차체를 돌리든 포탑·포신을 돌리든, 부모 변환이 모두 곱해진 결과라 그대로 맞는다.
  // --------------------------------------------------------------------------
  fire(tank) {
    if (this.reload > 0) return;
    const { position, direction } = tank.getMuzzle();
    this.shells.push({
      position: position.slice(),
      velocity: [
        direction[0] * FIRE.SHELL_SPEED,
        direction[1] * FIRE.SHELL_SPEED,
        direction[2] * FIRE.SHELL_SPEED,
      ],
      age: 0,
    });
    // 포구 화염: 포구 위치에 작은 폭발 이펙트
    this.blasts.push({ position: position.slice(), age: 0, small: true });
    this.reload = FIRE.RELOAD_TIME;
    this.shots++;
  },

  resetTargets(scene) {
    for (const tg of scene.targets) {
      tg.fall = 0;
      tg.fallSpeed = 0;
      tg.falling = false;
    }
  },

  update(dt, tank, scene) {
    this.reload = Math.max(0, this.reload - dt);

    // ------------------------------------------------------------------------
    // 2) 비행: 속도에 중력을 더하고(아래 방향), 위치를 속도만큼 옮긴다.
    //    v ← v + g·dt,   p ← p + v·dt   → 프레임마다 반복하면 포물선이 된다.
    // ------------------------------------------------------------------------
    for (const s of this.shells) {
      s.prev = s.position.slice();          // 명중 판정용: 이번 프레임 시작 위치
      s.velocity[1] -= FIRE.GRAVITY * dt;
      s.position[0] += s.velocity[0] * dt;
      s.position[1] += s.velocity[1] * dt;
      s.position[2] += s.velocity[2] * dt;
      s.age += dt;
    }

    // 3) 명중 판정 → 맞은 포탄과 땅에 떨어진 포탄 제거
    this.shells = this.shells.filter((s) => {
      const target = this.findHitTarget(s, scene);
      if (target) {
        target.falling = true;
        target.fallSpeed = target.fallSpeed || 0;
        this.blasts.push({ position: s.position.slice(), age: 0, hit: true });
        this.hits++;
        return false;
      }
      if (s.position[1] <= 0) {             // 바닥(y = 0) 에 닿음
        s.position[1] = 0;
        this.blasts.push({ position: s.position.slice(), age: 0 });
        return false;
      }
      return s.age < FIRE.MAX_AGE;
    });

    // 4) 쓰러지는 표적: 처음엔 천천히, 점점 빨리 넘어간다 (fall: 0 → 1)
    for (const tg of scene.targets) {
      if (!tg.falling || tg.fall >= 1) continue;
      tg.fallSpeed += FIRE.FALL_ACCEL * dt;
      tg.fall = Math.min(1, tg.fall + tg.fallSpeed * dt);
    }

    for (const b of this.blasts) b.age += dt;
    this.blasts = this.blasts.filter((b) => b.age < FIRE.BLAST_TIME);

    if (typeof TrajectoryFeature !== 'undefined') TrajectoryFeature.update(dt, tank, scene);
    this.updateHud(scene);
  },

  // --------------------------------------------------------------------------
  // 3) 명중 판정: 표적판의 local 좌표계에서 검사한다.
  //
  //   표적판 Model 행렬  M = T(표적 위치) · Ry(yaw) · Rx(-fall·90°) · T(0, 2.4, 0)
  //   (scene.js 의 base → hinge → 표적판 계층과 같은 순서)
  //
  //   world 의 점 p 를 표적판 local 로 옮기려면 M 의 역행렬을 곱한다:  p_local = M⁻¹ · p
  //   local 에서는 표적판이 축에 나란한 상자(-1.3~1.3, -1.3~1.3, -0.05~0.05)라서
  //   "범위 안에 있는가"만 비교하면 된다. 표적이 어느 방향을 보고 있든 상관없다.
  //
  //   포탄은 한 프레임에 1 m 가까이 움직여서 두께 0.1 m 판을 건너뛸 수 있다.
  //   그래서 "이번 프레임 시작점 → 끝점" 선분이 판의 면(local z = 0)을 지나는지 보고,
  //   지난다면 그 교점의 x, y 가 판 안인지 확인한다.
  // --------------------------------------------------------------------------
  findHitTarget(shell, scene) {
    const r = FIRE.SHELL_RADIUS;
    for (const tg of scene.targets) {
      if (tg.falling) continue;             // 이미 맞은 표적은 제외

      const M = mat4.create();
      mat4.translate(M, M, tg.position);
      mat4.rotateY(M, M, tg.yaw);
      mat4.rotateX(M, M, -tg.fall * 90 * DEG);
      mat4.translate(M, M, [0, FIRE.BOARD_CENTER_Y, 0]);
      const inv = mat4.create();
      mat4.invert(inv, M);

      const a = transformPoint(inv, shell.prev);      // 선분 시작 (local)
      const b = transformPoint(inv, shell.position);  // 선분 끝 (local)
      const [hx, hy] = FIRE.BOARD_HALF;

      // 판 면(z = 0)을 이번 프레임에 지났거나, 지금 판 두께 안에 있으면 검사
      const crossed = (a[2] - 0) * (b[2] - 0) <= 0;
      const inside = Math.abs(b[2]) <= FIRE.BOARD_HALF[2] + r;
      if (!crossed && !inside) continue;

      // 교점: a + t·(b - a), z = 0 이 되는 t
      let p = b;
      if (crossed && a[2] !== b[2]) {
        const t = a[2] / (a[2] - b[2]);
        p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
      }
      if (Math.abs(p[0]) <= hx + r && Math.abs(p[1]) <= hy + r) return tg;
    }
    return null;
  },

  // --------------------------------------------------------------------------
  // 5) 그리기: 구 메시 하나를 Model 행렬 T(위치) · S(크기) 로 재사용
  // --------------------------------------------------------------------------
  draw(r, assets) {
    const { sphere } = assets.meshes;
    const { metal } = assets.textures;
    const M = assets.materials;

    for (const s of this.shells) {
      const m = mat4.create();
      mat4.translate(m, m, s.position);
      mat4.scale(m, m, [FIRE.SHELL_RADIUS, FIRE.SHELL_RADIUS, FIRE.SHELL_RADIUS]);
      r.draw(sphere, m, metal, M.metal, { tint: [1.1, 0.95, 0.6] });  // 금속 → specular 하이라이트
    }

    // 폭발: 시간이 지날수록 커지고(scale ↑) 색이 노랑 → 빨강 → 어둡게.
    // 스스로 빛나는 불꽃이므로 조명 계산을 끈다(unlit).
    for (const b of this.blasts) {
      const t = b.age / FIRE.BLAST_TIME;                 // 0 → 1
      const maxSize = b.small ? 0.5 : (b.hit ? 1.6 : 1.2);
      const size = maxSize * (0.3 + 0.7 * Math.sin(t * Math.PI));
      const m = mat4.create();
      mat4.translate(m, m, b.position);
      mat4.scale(m, m, [size, size, size]);
      const fade = 1 - t;
      r.draw(sphere, m, metal, M.metal, {
        unlit: true,
        tint: [2.2 * fade + 0.3, (1.6 - 1.4 * t) * fade, 0.3 * fade],
      });
    }

    if (typeof TrajectoryFeature !== 'undefined') TrajectoryFeature.draw(r, assets);
  },

  updateHud(scene) {
    if (!this.hud) {
      this.hud = document.createElement('div');
      this.hud.className = 'hud';
      this.hud.style.cssText = 'right:14px; font-size:15px;';
      document.body.appendChild(this.hud);
    }
    // 오른쪽 위 시점/조명 상자(#status) 바로 아래에 붙인다 (화면 배율이 달라도 겹치지 않게)
    const status = document.getElementById('status');
    if (status) this.hud.style.top = `${status.getBoundingClientRect().bottom + 8}px`;
    const down = scene.targets.filter((t) => t.falling).length;
    const ready = this.reload > 0 ? `재장전 ${this.reload.toFixed(1)}s` : '발사 준비';
    this.hud.textContent =
      `명중 ${this.hits} / 발사 ${this.shots}  ·  표적 ${down}/${scene.targets.length}  ·  ${ready}`;
  },
};
