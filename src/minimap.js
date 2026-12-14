'use strict';

// ============================================================================
// 미니맵 (Ch.05 정점 처리 - 투영 변환 2가지 비교)
//
//  메인 화면 : 원근 투영(perspective)  → 멀수록 작게 보임 (사람 눈)
//  미니맵    : 직교 투영(orthographic) → 거리와 관계없이 크기 유지 (지도)
//
//  같은 장면을 한 프레임에 두 번 그린다.
//   1) 전체 화면 viewport 에 메인 카메라로 그리고
//   2) 오른쪽 아래 작은 viewport(+ scissor) 에 "탱크 바로 위에서 내려다보는"
//      카메라와 직교 투영으로 한 번 더 그린다.
//  미니맵에서만 보이는 표시(탱크 화살표, 표적 점, 포탑 방향선)는 조명 없이(unlit) 그린다.
//
//  M : 미니맵 켜기/끄기
// ============================================================================

const MINIMAP = {
  SIZE_CSS: 220,        // 화면에서의 크기 (CSS px)
  MARGIN_CSS: 14,
  HALF_RANGE: 45,       // 미니맵 한 변의 절반 = 45m → 90m x 90m 범위를 보여줌
  EYE_HEIGHT: 150,
  MARKER_Y: 20,         // 표시는 모든 물체보다 위에 그려 가려지지 않게
  BG: [0.10, 0.12, 0.10],
};

/**
 * 직교 투영 행렬 (강의자료 perspective 와 같은 깊이 규칙: near → NDC z=+1, far → -1)
 * x: [l, r] → [-1, 1],  y: [b, t] → [-1, 1],  z(view): [-n, -f] → [+1, -1]
 */
function orthographic(l, r, b, t, n, f) {
  return new Float32Array([
    2 / (r - l), 0, 0, 0,
    0, 2 / (t - b), 0, 0,
    0, 0, 2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), (f + n) / (f - n), 1,
  ]);
}

const Minimap = {
  visible: true,
  suppressed: false,   // 포수 조준경 시점에서는 조준경 화면을 가리지 않도록 숨김

  init() {
    this.frame = document.getElementById('minimap');
    this.updateFrame();
  },

  onKeyDown(code) {
    if (code === 'KeyM') {
      this.visible = !this.visible;
      this.updateFrame();
    }
  },

  /** 포수 조준경 시점에서 숨김 (main.js 의 setCameraMode 에서 호출) */
  setSuppressed(value) {
    this.suppressed = value;
    this.updateFrame();
  },

  isShown() {
    return this.visible && !this.suppressed;
  },

  updateFrame() {
    if (!this.frame) return;
    const s = MINIMAP.SIZE_CSS, m = MINIMAP.MARGIN_CSS;
    Object.assign(this.frame.style, {
      display: this.isShown() ? 'block' : 'none',
      width: `${s}px`, height: `${s}px`, right: `${m}px`, bottom: `${m}px`,
    });
  },

  /** 메인 장면을 그린 뒤 호출. U = main.js 의 uniform location 모음 */
  render(gl, U, r, assets, scene, tank) {
    if (!this.isShown()) return;

    // CSS px → canvas 픽셀 (고해상도 화면에서는 devicePixelRatio 배)
    const scale = gl.canvas.width / gl.canvas.clientWidth;
    const size = Math.round(MINIMAP.SIZE_CSS * scale);
    const margin = Math.round(MINIMAP.MARGIN_CSS * scale);
    const x = gl.canvas.width - size - margin;
    const y = margin; // WebGL viewport 의 y 는 아래쪽 기준

    // 1) 이 영역만 그리고 지우도록 viewport + scissor
    gl.viewport(x, y, size, size);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x, y, size, size);
    gl.clearColor(...MINIMAP.BG, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 2) 카메라: 탱크 바로 위에서 아래를 내려다봄.
    //    up = +Z (월드 앞쪽) → 출발할 때 탱크가 미니맵 위쪽을 향한다.
    const p = tank.position;
    const view = lookAt([p[0], MINIMAP.EYE_HEIGHT, p[2]], [p[0], 0, p[2]], [0, 0, 1]);
    const h = MINIMAP.HALF_RANGE;
    const proj = orthographic(-h, h, -h, h, 1, MINIMAP.EYE_HEIGHT + 10);
    gl.uniformMatrix4fv(U.uView, false, view);
    gl.uniformMatrix4fv(U.uProj, false, proj);
    gl.uniform3fv(U.uCameraPos, [p[0], MINIMAP.EYE_HEIGHT, p[2]]);

    // 지도는 밤에도 읽을 수 있도록 항상 낮 조명, 안개 없음
    gl.uniform3fv(U.uLightColor, [1, 1, 1]);
    gl.uniform3fv(U.uAmbientColor, [0.75, 0.75, 0.75]);
    gl.uniform1f(U.uFogNear, 1e4);
    gl.uniform1f(U.uFogFar, 2e4);

    // 3) 실제 장면 (같은 메시·텍스처를 그대로 다시 그림)
    scene.draw(r, assets);
    tank.draw(r, assets);

    // 4) 지도 표시
    this.drawMarkers(r, assets, scene, tank);

    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  },

  drawMarkers(r, assets, scene, tank) {
    const { cube, cylinder } = assets.meshes;
    const white = assets.textures.metal; // unlit + tint 로 색만 쓰므로 어떤 텍스처든 무방
    const M = assets.materials.metal;
    const Y = MINIMAP.MARKER_Y;

    // 표적: 서 있으면 빨간 점, 쓰러지면 회색 점
    for (const tg of scene.targets) {
      const m = mat4.create();
      mat4.translate(m, m, [tg.position[0], Y, tg.position[2]]);
      mat4.scale(m, m, [1.6, 0.1, 1.6]);
      const tint = tg.fall > 0.5 ? [1.2, 1.2, 1.2] : [4.0, 0.6, 0.5];
      r.draw(cylinder, m, white, M, { tint, unlit: true });
    }

    // 탱크: 차체 방향 화살표 (계층: 탱크 위치·방향 frame 의 자식)
    const body = mat4.create();
    mat4.translate(body, body, [tank.position[0], Y + 1, tank.position[2]]);
    mat4.rotateY(body, body, tank.heading);
    const yellow = [4.0, 3.4, 0.6];
    r.draw(cube, part(body, [0, 0, -0.4], null, [1.3, 0.1, 1.6]), white, M,
      { tint: yellow, unlit: true });
    r.draw(cube, part(body, [0, 0, 1.6], [0, 45, 0], [0.95, 0.1, 0.95]), white, M,
      { tint: yellow, unlit: true });

    // 포탑 방향선: body frame 의 자식으로 turretYaw 만큼 더 회전
    const turret = mat4.clone(body);
    mat4.rotateY(turret, turret, tank.turretYaw);
    r.draw(cube, part(turret, [0, 0.5, 6], null, [0.25, 0.1, 6]), white, M,
      { tint: [3.5, 3.5, 3.5], unlit: true });
  },
};
