'use strict';

// ============================================================================
// [팀원 B 자유 기능] 아래 중 하나(또는 둘)를 골라 구현
//
// 아직 구현되지 않은 뼈대입니다. main.js 가 아래 함수들을 이미 호출하고 있으니
// 이 파일(+ 필요하면 shaders.js 의 TODO 부분)만 채우면 됩니다.
//
// 후보 1. 마우스로 표적 선택 · 이동 (Ch.12 스크린 물체 조작)
//   - onClick(x, y): 화면 좌표 → NDC → inverse(Proj · View) 로 광선(ray) 생성
//   - 광선과 바닥 평면(y = 0) 교점 / 표적과의 교차 검사로 선택
//   - 선택된 표적을 드래그해 위치 이동, 선택 표시(테두리 색 tint) 등
//   * 전체 조망(3번) 모드에서 마우스 드래그는 카메라 회전이므로,
//     "드래그 없이 클릭"한 경우에만 onClick 이 호출됩니다.
//
// 후보 2. 낮/밤 전환 + 전조등 스포트라이트 (광원 제어)
//   - onKeyDown: N 으로 낮/밤 전환 → LIGHTING 의 sunColor/ambientColor/skyColor 변경
//   - L 로 전조등 on/off → shaders.js 에 스포트라이트 uniform 추가
//     (위치 = tank.rootMatrix 로 변환한 차체 앞 점, 방향 = 차체 앞 방향,
//      cutoff 각도 안쪽만 diffuse/specular 추가, 거리 감쇠)
//   - 스포트라이트 uniform 은 main.js 의 frame() 에서 태양광 uniform 을 넘기는 곳 옆에 추가
// ============================================================================

const InteractionFeature = {
  onKeyDown(code, tank, scene) {
    // TODO
  },

  onClick(x, y, camera, scene) {
    // TODO: x, y 는 canvas 기준 픽셀 좌표
  },

  update(dt, tank, scene) {
    // TODO
  },

  draw(r, assets) {
    // TODO: 선택 표시 등 추가로 그릴 것이 있으면
  },
};
