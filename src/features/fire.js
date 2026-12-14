'use strict';

// ============================================================================
// [팀원 A 자유 기능] 포탄 발사 · 표적 명중 판정 · 표적 쓰러짐
//
// 아직 구현되지 않은 뼈대입니다. main.js 가 아래 함수들을 이미 호출하고 있으니
// 이 파일만 채우면 됩니다.
//
// 구현 아이디어
//  1) onKeyDown: Space 를 누르면 tank.getMuzzle() 로 포구 위치·방향을 얻어
//     포탄 { position, velocity = direction * 속도, age } 를 shells 배열에 추가
//     (연사 방지용 재장전 시간도 두면 좋음)
//  2) update: 포탄마다 중력 적용 (포물선)
//        velocity[1] -= 9.8 * dt;   position += velocity * dt;
//     - 바닥(y <= 0)에 닿으면 제거 (+ 착탄 이펙트)
//     - 표적판과의 거리로 명중 판정 → 해당 target.fallVelocity 등을 설정
//     - 넘어지는 중인 표적의 target.fall 을 0 → 1 로 증가 (scene.js 가 fall 로 회전)
//  3) draw: 포탄을 sphere 메시로 그리기 (assets.meshes.sphere, M.metal)
//
// 보고서 포인트: 포구 위치/방향을 "계층 변환으로 얻은 barrelMatrix" 에서 꺼내 쓴다는 점,
//               포물선 운동, 충돌 판정 방식
// ============================================================================

const FireFeature = {
  shells: [],

  onKeyDown(code, tank, scene) {
    // TODO
  },

  update(dt, tank, scene) {
    // TODO
  },

  draw(r, assets) {
    // TODO
  },
};
