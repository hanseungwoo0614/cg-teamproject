'use strict';

// ============================================================================
// WebGL 공통 유틸리티
//  - createShader / createProgram : HW2 app.js 의 함수를 WebGL2 용으로 그대로 사용
//  - createTexture                : HW2 app.js 의 createTexture 를 확장
//                                   (REPEAT 래핑 + mipmap 필터링 추가)
//  - createMesh                   : 위치/법선/UV/인덱스 버퍼를 VAO 하나로 묶음
// ============================================================================

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader 컴파일 오류:\n${message}`);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, createShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, createShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Program 연결 오류:\n${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

/**
 * 이미지 텍스처 생성.
 * 이미지가 로드되기 전에는 1x1 단색(defaultColor)으로 그려서 화면이 깨지지 않게 한다. (HW2 방식)
 *
 * options.repeat : true 이면 REPEAT 래핑 (바닥·위장무늬처럼 UV 를 1 이상으로 늘려 반복 타일링)
 *                  false 이면 CLAMP_TO_EDGE (표적처럼 한 장만 붙이는 경우)
 * options.mipmap : true 이면 generateMipmap + LINEAR_MIPMAP_LINEAR (trilinear)
 *                  → 멀리 있는 바닥이 반짝이며 깨지는(aliasing) 현상을 줄인다.
 */
function createTexture(gl, imagePath, defaultColor, options = {}) {
  const { repeat = true, mipmap = true } = options;
  const texture = gl.createTexture();

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array([...defaultColor, 255]));
  setTextureParameters(gl, repeat, false);

  if (imagePath) {
    const image = new Image();
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      // 이미지 좌표(위→아래)와 텍스처 좌표(아래→위)의 v 방향을 맞춘다.
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
      setTextureParameters(gl, repeat, mipmap);
    };
    image.onerror = () => console.warn(`텍스처 로딩 실패: ${imagePath}`);
    image.src = imagePath;
  }
  return texture;
}

function setTextureParameters(gl, repeat, mipmap) {
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
    mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

/**
 * geometry.js 가 만든 { positions, normals, texCoords, indices } 를 GPU 로 올린다.
 * attribute location 은 셰이더의 layout(location = N) 과 맞춘다.
 */
const ATTRIB = { POSITION: 0, NORMAL: 1, TEXCOORD: 2 };

function createMesh(gl, data) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  addAttribute(gl, data.positions, ATTRIB.POSITION, 3);
  addAttribute(gl, data.normals, ATTRIB.NORMAL, 3);
  addAttribute(gl, data.texCoords, ATTRIB.TEXCOORD, 2);

  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return { vao, count: data.indices.length };
}

function addAttribute(gl, array, location, size) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
}
