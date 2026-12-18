# 탱크 포격 훈련장 (CG Term Project)

WebGL2로 만든 인터랙티브 3D 탱크 사격장입니다. Three.js는 쓰지 않고, 행렬 연산에만 HW1에서 쓴 gl-matrix를 사용합니다.

## 실행 방법

`index.html` 을 더블클릭해서 Chrome / Edge 로 열면 됩니다. 별도 서버가 필요 없습니다.

로컬 서버로 열어도 똑같이 동작합니다.

```bash
# 이 폴더(텀프로젝트)에서
py -m http.server 8000        # 또는 python3 -m http.server 8000
```

> **텍스처를 data URI 로 넣은 이유:** `file://` 로 열면 브라우저가 로컬 PNG 를 cross-origin 으로 보고 WebGL 텍스처 업로드를 막습니다. 그래서 텍스처 없이 단색으로만 보입니다.
> 그래서 `textures/*.png` 를 base64 data URI 로 바꾼 `src/texture-data.js` 를 대신 불러옵니다.

텍스처를 다시 만들려면 `py tools/make_textures.py` 를 실행합니다. PNG 와 `src/texture-data.js` 가 함께 갱신됩니다.

## 조작 키

| 키 | 동작 |
|---|---|
| W / S | 전진 / 후진 |
| A / D | 차체 좌 / 우 회전 |
| ← / → | 포탑 회전 |
| ↑ / ↓ | 포신 각도 (-5° ~ 25°) |
| C | 시점 전환: 3인칭 추적 → 포수 조준경 → 전체 조망 순서로 돌아감 |
| 마우스 드래그, 휠 | 전체 조망 모드에서 카메라 회전, 줌 |
| Space | 포탄 발사 (재장전 0.8초) |
| R | 쓰러진 표적 다시 세우기 |
| T | 탄도 예측선 켜기 / 끄기 |
| N | 낮 / 밤 전환 (2초 동안 서서히) |
| L | 전조등 켜기 / 끄기 |
| M | 미니맵 켜기 / 끄기 |

## 파일 구조

```
index.html               캔버스, HUD, 조준경 오버레이, 스크립트 로드 순서
lib/gl-matrix-min.js     HW1 에서 사용한 행렬 라이브러리
src/texture-data.js      텍스처 PNG 를 담은 data URI (자동 생성)
src/gl-utils.js          셰이더·프로그램·텍스처·메시(VAO) 생성
src/geometry.js          큐브(24정점) · 구 · 원기둥 · 평면 메시
src/shaders.js           정점 / 프래그먼트 셰이더 (Phong + 안개)
src/camera.js            lookAt, perspective, 3가지 시점
src/minimap.js           미니맵: 직교 투영 + 두 번째 viewport
src/tank.js              탱크 상태, 키 입력, 계층적 변환, 그리기
src/scene.js             바닥 · 표적 · 상자 · 방벽, 재질과 광원 값
src/features/fire.js         [고영민] 자유 기능: 포탄 발사 + 명중 판정 + 표적 쓰러짐
src/features/trajectory.js   [고영민] 추가 기능: 탄도 예측선
src/features/lighting.js     [한승우] 자유 기능: 낮/밤 전환 + 전조등 스포트라이트
src/main.js              초기화, 입력, 렌더 루프
textures/                생성한 텍스처 (ground, camo, metal, wood, target)
tools/make_textures.py   텍스처 생성 스크립트
```

## 필수 조건 반영 위치

| # | 조건 | 구현 위치 |
|---|---|---|
| 1 | N(=2)개 이상 객체 | 탱크, 표적 6개, 나무 상자, 콘크리트 방벽 (`tank.js`, `scene.js`) |
| 2 | 계층적 변환 | 차체 → 포탑 → 포신, 차체 → 바퀴 10개, 표적 받침 → 경첩 → 표적판 (`tank.js` `buildMatrices`, `draw`) |
| 3 | 키보드 입력 | 누르고 있는 키를 `Set` 에 담아 매 프레임 `dt` 만큼 갱신 (`main.js`, `tank.js` `update`) |
| 4 | 이미지 텍스처링 | 바닥은 `REPEAT` + UV 40배 반복 + mipmap(`LINEAR_MIPMAP_LINEAR`), 표적은 `CLAMP_TO_EDGE` (`gl-utils.js` `createTexture`) |
| 5 | Phong 라이팅 | ambient + diffuse + specular, 재질별 계수 (금속 ks 0.9 / shininess 64, 흙 ks 0.02) (`shaders.js`, `scene.js` `MATERIALS`) |
| 6 | 시점 전환 / 카메라 이동 | 3인칭 추적(지수 보간), 포신 좌표계에 붙은 조준경(FOV 22°), 마우스 궤도 카메라 (`camera.js`) |
| 7 | 자유 기능 N개 | 고영민 `features/fire.js` (포탄 발사 + 명중 판정), 한승우 `features/lighting.js` (낮/밤 + 전조등) |

## HW 코드 재사용과 AI 활용

- **HW1:** `drawRobotArm()` 의 계층 구조 패턴(frame 은 clone 으로 이어 붙이고 scale 은 geometry 에만 적용) → `tank.js`. `lookAt`, `perspective`, `clearDepth(0)` + `depthFunc(GREATER)` 깊이 규칙 → `camera.js`, `main.js`. gl-matrix 라이브러리.
- **HW2:** `createSphere` → `geometry.js`. `createShader`, `createProgram`, `createTexture` → `gl-utils.js` (REPEAT·mipmap 추가). Ambient + Diffuse 셰이더 → `shaders.js` (specular, normal matrix 추가). `cameraMode` 분기와 `requestAnimationFrame` 루프 → `camera.js`, `main.js`.
- **새로 작성:** 법선과 UV가 있는 24정점 큐브, 원기둥, 평면, Phong specular, normal matrix, 3인칭 보간 카메라, 조준경 카메라, 텍스처 생성 스크립트.
- **AI 활용:** Claude(Claude Code)로 프로젝트 뼈대(위 파일들)를 생성했습니다.

## 자유 기능 1: 포탄 발사 + 명중 판정 (고영민)

- **발사:** 포신 행렬(`tank.barrelMatrix`)로 포구 위치와 발사 방향을 구하고, 60 m/s 로 발사합니다.
- **비행:** 매 프레임 속도에 중력 9.8 m/s² 를 반영해 포물선으로 날아갑니다.
- **명중 판정:** 표적판 Model 행렬의 역행렬로 포탄을 표적판 local 좌표로 옮긴 뒤, 이전 위치와 현재 위치를 잇는 선분이 표적판을 지나는지 검사합니다.
- **표적 쓰러짐:** 명중하면 경첩 좌표계가 90° 회전해 기둥과 표적판이 함께 넘어갑니다.
- **탄도 예측선 (추가 기능):** `p0 + v0·t + ½·g·t²` 로 궤적을 미리 계산해 점으로 표시합니다. 명중이 예상되면 빨간색, 아니면 노란색입니다.

## 자유 기능 2: 낮/밤 전환 + 전조등 (한승우)

- **N 낮/밤:** `LIGHTING` 의 태양빛·주변광·하늘색·안개 거리를 낮 값과 밤 값(`NIGHT_PRESET`) 사이에서 2초 동안 smoothstep 으로 보간합니다.
- **L 전조등:** 차체 앞 좌/우에 스포트라이트 2개를 둡니다 (`shaders.js` 의 `uSpotPos[2]`, `uSpotDir[2]`).
  - 원뿔 판정: 광원→표면 방향과 전조등 방향의 cos 값을 안쪽(13°)·바깥(24°) cutoff 사이에서 `smoothstep` → 가장자리가 부드럽게 흐려집니다.
  - 거리 감쇠: `1 / (1 + 0.045·d + 0.0075·d²)`
  - 각 전조등에도 태양과 같은 Phong 식(diffuse + specular)을 적용합니다.
- **계층 변환 활용:** 전조등 위치·방향을 차체 local 좌표로 정의하고 `tank.rootMatrix` 로 world 좌표로 바꿉니다. 위치는 점(w=1), 방향은 벡터(w=0)로 변환해서 탱크가 움직이고 돌면 빛도 따라갑니다. 램프 모형도 차체의 자식으로 그립니다.
- **켜고 끄기:** 밝기를 0.25초 동안 서서히 바꾸고, 켜진 동안 렌즈는 조명 계산 없이(unlit) 밝게 그립니다.

## 추가 기능: 미니맵 (Ch.05 투영 변환)

- 화면 오른쪽 아래에 탱크 바로 위에서 내려다본 지도를 그립니다. M 키로 켜고 끕니다. 포수 조준경 시점에서는 조준경을 가리지 않도록 숨깁니다.
- **한 프레임에 장면을 두 번 그립니다.** 메인 화면은 원근 투영(`perspective`)으로, 미니맵은 작은 `viewport` + `scissor` 영역에 **직교 투영**(`orthographic`)으로 그립니다. 직교 투영은 거리와 관계없이 크기가 유지되어 지도에 적합합니다.
- `orthographic` 은 강의자료 `perspective` 와 같은 깊이 규칙(near → NDC z=+1)으로 만들어 `depthFunc(GREATER)` 를 그대로 씁니다.
- 카메라는 `lookAt(탱크 위 150m, 탱크, up = +Z)` 라서 출발할 때 탱크가 지도 위쪽을 향합니다.
- 지도 표시(조명 없이 단색으로 그림): 탱크 화살표(차체 방향), 포탑 방향선(화살표 frame 의 자식으로 `turretYaw` 만큼 추가 회전), 표적 점(서 있으면 빨강, 쓰러지면 회색).
- 밤에도 지도를 읽을 수 있도록 미니맵을 그릴 때는 조명을 낮 값으로 고정하고 안개를 끕니다.

## 외부 자료

- gl-matrix 3.4.3 (MIT License) - HW1 에서 제공된 파일
- 텍스처: `tools/make_textures.py` 로 직접 생성 (외부 이미지 없음)
- 외부 3D 모델: 사용하지 않음
