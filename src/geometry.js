'use strict';

// ============================================================================
// 기본 도형 메시 (Ch.03 모델링)
//  모든 도형은 "중심 0, 한 변(지름/높이) 길이 2" 로 만든다 (HW1 정육면체와 같은 규칙).
//  → modelMatrix 의 scale 로 원하는 크기의 부품을 만든다.
//
//  HW1 정육면체는 정점 8개를 공유해서 면마다 다른 법선/UV 를 줄 수 없었다.
//  조명(법선)과 텍스처(UV)를 위해 면마다 정점 4개씩, 총 24개로 다시 만든다.
// ============================================================================

function createCube() {
  // 각 면: 법선, 그리고 면 위의 두 축(u 방향, v 방향)
  const faces = [
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },    // +Z (앞)
    { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },  // -Z (뒤)
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },   // +X (오른쪽)
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },   // -X (왼쪽)
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },   // +Y (위)
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },   // -Y (아래)
  ];
  const positions = [], normals = [], texCoords = [], indices = [];

  faces.forEach((f, i) => {
    // 네 모서리: (-u,-v) (+u,-v) (+u,+v) (-u,+v)  → 바깥에서 볼 때 CCW
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of corners) {
      positions.push(
        f.n[0] + a * f.u[0] + b * f.v[0],
        f.n[1] + a * f.u[1] + b * f.v[1],
        f.n[2] + a * f.u[2] + b * f.v[2],
      );
      normals.push(...f.n);
      texCoords.push((a + 1) / 2, (b + 1) / 2);
    }
    const s = i * 4;
    indices.push(s, s + 1, s + 2, s, s + 2, s + 3);
  });

  return pack(positions, normals, texCoords, indices);
}

// HW2 task1_geometry.js 의 createSphere 를 그대로 사용 (반지름 1)
function createSphere(latitudeBands = 24, longitudeBands = 32) {
  const positions = [], normals = [], texCoords = [], indices = [];

  for (let lat = 0; lat <= latitudeBands; lat++) {
    const theta = lat * Math.PI / latitudeBands;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    for (let lon = 0; lon <= longitudeBands; lon++) {
      const phi = lon * 2 * Math.PI / longitudeBands;
      const x = Math.cos(phi) * sinT, y = cosT, z = Math.sin(phi) * sinT;
      positions.push(x, y, z);
      normals.push(x, y, z);
      texCoords.push(1 - lon / longitudeBands, 1 - lat / latitudeBands);
    }
  }
  for (let lat = 0; lat < latitudeBands; lat++) {
    for (let lon = 0; lon < longitudeBands; lon++) {
      const first = lat * (longitudeBands + 1) + lon;
      const second = first + longitudeBands + 1;
      indices.push(first, second, first + 1);
      indices.push(second, second + 1, first + 1);
    }
  }
  return pack(positions, normals, texCoords, indices);
}

/**
 * 원기둥: Y 축 방향, 높이 2 (y = -1 ~ 1), 반지름 1, 위·아래 뚜껑 포함.
 * 포신, 바퀴, 해치 등에 사용. (포신처럼 Z 방향이 필요하면 rotateX(90°) 로 눕힌다)
 */
function createCylinder(segments = 32) {
  const positions = [], normals = [], texCoords = [], indices = [];

  // 옆면: 옆면 법선은 (cos, 0, sin) → 둥글게 보이도록 부드러운 법선 사용
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, a = t * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    positions.push(c, -1, s, c, 1, s);
    normals.push(c, 0, s, c, 0, s);
    texCoords.push(t, 0, t, 1);
  }
  for (let i = 0; i < segments; i++) {
    const b = i * 2;
    indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }

  // 뚜껑: 중심점 + 테두리 (뚜껑은 평평하므로 법선이 ±Y 로 옆면과 따로 필요)
  for (const y of [1, -1]) {
    const center = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, y, 0);
    texCoords.push(0.5, 0.5);
    for (let i = 0; i <= segments; i++) {
      const a = i / segments * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      positions.push(c, y, s);
      normals.push(0, y, 0);
      texCoords.push(0.5 + c * 0.5, 0.5 + s * 0.5);
    }
    for (let i = 0; i < segments; i++) {
      const p = center + 1 + i;
      // 바깥(+y 또는 -y)에서 볼 때 CCW 가 되도록 방향을 맞춘다
      if (y > 0) indices.push(center, p + 1, p);
      else indices.push(center, p, p + 1);
    }
  }
  return pack(positions, normals, texCoords, indices);
}

/** XZ 평면 위의 사각형 (y = 0, -1 ~ 1). 바닥용. */
function createPlane() {
  return pack(
    [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1],
    [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 1, 2, 0, 2, 3],
  );
}

function pack(positions, normals, texCoords, indices) {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    texCoords: new Float32Array(texCoords),
    indices: new Uint16Array(indices),
  };
}
