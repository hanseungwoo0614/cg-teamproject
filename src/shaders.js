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

// [팀원 B 자유 기능] 전조등 스포트라이트 2개 (좌/우)
//  - 원뿔(cutoff) 안쪽만 밝히고, 가장자리는 smoothstep 으로 부드럽게
//  - 거리 감쇠: 1 / (1 + k1·d + k2·d²)
uniform float uSpotIntensity;   // 0 = 꺼짐, 1 = 켜짐 (켜고 끌 때 서서히 변함)
uniform vec3  uSpotPos[2];      // 전조등 위치 (world)
uniform vec3  uSpotDir[2];      // 전조등이 비추는 방향 (world, 단위 벡터)
uniform vec3  uSpotColor;
uniform float uSpotCosInner;    // cos(안쪽 각도): 이 안은 100% 밝기
uniform float uSpotCosOuter;    // cos(바깥 각도): 이 밖은 0%
uniform vec2  uSpotAtten;       // (k1, k2)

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

  vec3 color = ambient + diffuse + specular;

  // [팀원 B] 전조등: 광원마다 같은 Phong 식에 (원뿔 계수 × 거리 감쇠)를 곱해서 더한다.
  if (uSpotIntensity > 0.0) {
    for (int i = 0; i < 2; i++) {
      vec3 toLight = uSpotPos[i] - vWorldPos;
      float d = length(toLight);
      vec3 Ls = toLight / d;

      // 광원 → 표면 방향과 전조등 방향 사이 각도의 cos 로 원뿔 안쪽인지 판정
      float cosTheta = dot(-Ls, normalize(uSpotDir[i]));
      float cone = smoothstep(uSpotCosOuter, uSpotCosInner, cosTheta);
      if (cone <= 0.0) continue;

      float atten = 1.0 / (1.0 + uSpotAtten.x * d + uSpotAtten.y * d * d);
      float NdotLs = max(dot(N, Ls), 0.0);
      float specS = NdotLs > 0.0 ? pow(max(dot(reflect(-Ls, N), V), 0.0), uShininess) : 0.0;

      vec3 spot = (uKd * NdotLs * base + uKs * specS) * uSpotColor;
      color += spot * cone * atten * uSpotIntensity;
    }
  }

  float fog = smoothstep(uFogNear, uFogFar, distance(uCameraPos, vWorldPos));
  outColor = vec4(mix(color, uFogColor, fog), 1.0);
}
`;
