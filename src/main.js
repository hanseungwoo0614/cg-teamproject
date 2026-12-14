'use strict';

// ============================================================================
// 탱크 포격 훈련장 - 메인
//  초기화 → 입력 처리 → 매 프레임 update → draw (HW2 의 requestAnimationFrame 루프)
// ============================================================================

const canvas = document.getElementById('glCanvas');
const gl = canvas.getContext('webgl2');
if (!gl) throw new Error('WebGL2 를 지원하지 않는 브라우저입니다.');

const program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
gl.useProgram(program);

const U = {};
for (const name of [
  'uModel', 'uView', 'uProj', 'uNormalMatrix', 'uUvScale', 'uTexture', 'uTint',
  'uLightDir', 'uLightColor', 'uAmbientColor', 'uCameraPos',
  'uKa', 'uKd', 'uKs', 'uShininess', 'uUnlit', 'uFogColor', 'uFogNear', 'uFogFar',
]) {
  U[name] = gl.getUniformLocation(program, name);
}

// ---------------------------------------------------------------------------
// 리소스
// ---------------------------------------------------------------------------
const assets = {
  meshes: {
    cube: createMesh(gl, createCube()),
    sphere: createMesh(gl, createSphere()),
    cylinder: createMesh(gl, createCylinder()),
    plane: createMesh(gl, createPlane()),
  },
  // 이미지 소스는 texture-data.js 의 data URI (textures/*.png 와 같은 이미지).
  // file:// 로 열어도 cross-origin 제한 없이 텍스처가 로드된다.
  textures: {
    ground: createTexture(gl, TEXTURE_DATA.ground, [80, 105, 50]),
    camo: createTexture(gl, TEXTURE_DATA.camo, [80, 90, 50]),
    metal: createTexture(gl, TEXTURE_DATA.metal, [100, 100, 100]),
    wood: createTexture(gl, TEXTURE_DATA.wood, [140, 100, 60]),
    // 표적은 한 장만 붙이므로 CLAMP_TO_EDGE
    target: createTexture(gl, TEXTURE_DATA.target, [220, 60, 50], { repeat: false }),
  },
  materials: MATERIALS,
};

// ---------------------------------------------------------------------------
// Renderer: 메시 하나를 Model 행렬·텍스처·재질과 함께 그린다.
// ---------------------------------------------------------------------------
const normalMatrix = glMatrix.mat3.create();

const renderer = {
  draw(mesh, model, texture, material, opts = {}) {
    gl.uniformMatrix4fv(U.uModel, false, model);
    glMatrix.mat3.normalFromMat4(normalMatrix, model); // transpose(inverse(model))
    gl.uniformMatrix3fv(U.uNormalMatrix, false, normalMatrix);

    gl.uniform2fv(U.uUvScale, opts.uvScale || [1, 1]);
    gl.uniform3fv(U.uTint, opts.tint || [1, 1, 1]);
    gl.uniform1i(U.uUnlit, opts.unlit ? 1 : 0);

    gl.uniform1f(U.uKa, material.ka);
    gl.uniform1f(U.uKd, material.kd);
    gl.uniform1f(U.uKs, material.ks);
    gl.uniform1f(U.uShininess, material.shininess);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(U.uTexture, 0);

    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  },
};

// ---------------------------------------------------------------------------
// 장면 객체
// ---------------------------------------------------------------------------
const tank = new Tank();
const scene = new Scene();
const camera = new Camera();

// ---------------------------------------------------------------------------
// 입력 (Ch.04 입력에 따른 변환)
//  HW1 은 keydown 한 번에 각도를 한 번 바꿨지만, 탱크는 "누르고 있는 동안" 움직여야 하므로
//  눌린 키를 Set 에 저장해 두고 매 프레임 dt 만큼 갱신한다.
// ---------------------------------------------------------------------------
const keys = new Set();
const hudMode = document.getElementById('cameraMode');
const crosshair = document.getElementById('crosshair');
const scope = document.getElementById('scope');

function setCameraMode(mode) {
  camera.setMode(mode);
  hudMode.textContent = `${mode + 1}. ${CAMERA_MODES[mode]}`;
  crosshair.style.display = mode === 1 ? 'block' : 'none';
  scope.style.display = mode === 1 ? 'block' : 'none';
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault(); // 화살표/스페이스로 페이지가 스크롤되지 않게
  }
  if (e.repeat) return; // 키를 누르고 있을 때 반복 이벤트는 무시 (keys 로 처리)
  keys.add(e.code);

  if (e.code === 'Digit1') setCameraMode(0);
  if (e.code === 'Digit2') setCameraMode(1);
  if (e.code === 'Digit3') setCameraMode(2);
  if (e.code === 'KeyC') setCameraMode((camera.mode + 1) % 3);

  FireFeature.onKeyDown(e.code, tank, scene);
  InteractionFeature.onKeyDown(e.code, tank, scene);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// 마우스: 전체 조망 모드에서 드래그 = 카메라 회전, 휠 = 줌.
// 거의 움직이지 않고 뗀 경우는 "클릭"으로 보고 팀원 B 기능에 넘긴다.
let drag = null;
canvas.addEventListener('mousedown', (e) => {
  drag = { x: e.clientX, y: e.clientY, moved: 0 };
});
window.addEventListener('mousemove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = e.clientX;
  drag.y = e.clientY;
  camera.orbit(dx, dy);
});
window.addEventListener('mouseup', (e) => {
  if (drag && drag.moved < 4) {
    const rect = canvas.getBoundingClientRect();
    InteractionFeature.onClick(e.clientX - rect.left, e.clientY - rect.top, camera, scene);
  }
  drag = null;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camera.zoom(e.deltaY);
}, { passive: false });

// ---------------------------------------------------------------------------
// 화면 크기
// ---------------------------------------------------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

// HW1 과 같은 깊이 규칙: 강의자료 perspective 는 near 를 NDC z=+1 로 보내므로
// 가까운 것이 더 큰 깊이 값을 갖는다 → clearDepth(0) + GREATER
gl.enable(gl.DEPTH_TEST);
gl.clearDepth(0.0);
gl.depthFunc(gl.GREATER);

// ---------------------------------------------------------------------------
// 매 프레임
// ---------------------------------------------------------------------------
let lastTime = performance.now();

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05); // 탭 전환 등으로 dt 가 튀는 것 방지
  lastTime = now;

  // --- update ---
  tank.update(dt, keys);
  FireFeature.update(dt, tank, scene);
  InteractionFeature.update(dt, tank, scene);
  camera.update(dt, tank);

  // --- draw ---
  gl.viewport(0, 0, canvas.width, canvas.height);
  const sky = LIGHTING.skyColor;
  gl.clearColor(sky[0], sky[1], sky[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.uniformMatrix4fv(U.uView, false, camera.viewMatrix());
  gl.uniformMatrix4fv(U.uProj, false, camera.projectionMatrix(canvas.width / canvas.height));
  gl.uniform3fv(U.uCameraPos, camera.eye);
  gl.uniform3fv(U.uLightDir, LIGHTING.sunDir);
  gl.uniform3fv(U.uLightColor, LIGHTING.sunColor);
  gl.uniform3fv(U.uAmbientColor, LIGHTING.ambientColor);
  gl.uniform3fv(U.uFogColor, LIGHTING.skyColor);
  gl.uniform1f(U.uFogNear, LIGHTING.fogNear);
  gl.uniform1f(U.uFogFar, LIGHTING.fogFar);

  scene.draw(renderer, assets);
  tank.draw(renderer, assets);
  FireFeature.draw(renderer, assets);
  InteractionFeature.draw(renderer, assets);

  requestAnimationFrame(frame);
}

setCameraMode(0);
requestAnimationFrame(frame);
