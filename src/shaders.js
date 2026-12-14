'use strict';

// ============================================================================
// 셰이더 (Ch.06 OpenGL ES 와 셰이더, Ch.08 텍스처링, Ch.09 라이팅)
//
// HW2 의 셰이더(Ambient + Diffuse) 를 WebGL2(GLSL 300 es) 로 옮기고
// Specular 항을 추가해 Phong Lighting Model 을 완성했다.
//
//   color = ka * ambient * base                       (주변광)
//         + kd * max(N·L, 0) * lightColor * base      (난반사)
//         + ks * max(R·V, 0)^shininess * lightColor   (정반사, 하이라이트)
//
//   재질마다 ka / kd / ks / shininess 를 다르게 주어
//   금속(포신·바퀴)은 하이라이트가 강하게, 흙바닥·나무는 거의 없게 표현한다.
// ============================================================================

const VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;

uniform mat4 uModel;         // 부품별 Model 행렬 (계층 변환 결과)
uniform mat4 uView;
uniform mat4 uProj;
uniform mat3 uNormalMatrix;  // transpose(inverse(mat3(uModel)))
uniform vec2 uUvScale;       // UV 반복 횟수 (바닥 타일링 등)

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vTexCoord;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  // HW2 는 mat3(uModelMatrix) 를 썼지만, 부품을 축마다 다른 비율로 scale 하면
  // 법선이 기울어지므로 역전치 행렬(normal matrix)로 변환한다.
  vNormal = uNormalMatrix * aNormal;
  vTexCoord = aTexCoord * uUvScale;
  gl_Position = uProj * uView * world;
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vTexCoord;

uniform sampler2D uTexture;
uniform vec3 uTint;          // 텍스처 색에 곱하는 색 (같은 텍스처로 다른 부품 표현)

// 광원: 태양 (방향광)
uniform vec3 uLightDir;      // 표면 → 태양 방향 (world)
uniform vec3 uLightColor;
uniform vec3 uAmbientColor;
uniform vec3 uCameraPos;     // Specular 계산용 시점 위치

// 재질
uniform float uKa;
uniform float uKd;
uniform float uKs;
uniform float uShininess;
uniform bool  uUnlit;        // 조명 미적용 (하늘, 이펙트 등)

// 안개 (원근감)
uniform vec3  uFogColor;
uniform float uFogNear;
uniform float uFogFar;

out vec4 outColor;

void main() {
  vec3 base = texture(uTexture, vTexCoord).rgb * uTint;

  if (uUnlit) {
    outColor = vec4(base, 1.0);
    return;
  }

  vec3 N = normalize(vNormal);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 R = reflect(-L, N);

  float NdotL = max(dot(N, L), 0.0);
  vec3 ambient  = uKa * uAmbientColor * base;
  vec3 diffuse  = uKd * NdotL * uLightColor * base;
  // 빛을 받지 않는 면(NdotL = 0)에는 하이라이트가 생기지 않도록 한다.
  float spec = NdotL > 0.0 ? pow(max(dot(R, V), 0.0), uShininess) : 0.0;
  vec3 specular = uKs * spec * uLightColor;

  // TODO (팀원 B 자유 기능 후보): 전조등 스포트라이트 / 야간 모드를 여기에 더한다.
  vec3 color = ambient + diffuse + specular;

  float fog = smoothstep(uFogNear, uFogFar, distance(uCameraPos, vWorldPos));
  outColor = vec4(mix(color, uFogColor, fog), 1.0);
}
`;
