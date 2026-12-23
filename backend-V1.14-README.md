# 이해도 X-Ray V1.14 | 주차장법 시연 연동 안내

프론트엔드 Codex는 이 문서를 먼저 읽고 기존 교수자·학생 화면의 디자인을 유지하면서 동봉된 `xray-demo.js`를 연결해 주세요. 기존 코드와 겹치는 부분은 변경 사항을 비교한 뒤 한 번만 연결하세요.

## 우선 연결할 흐름

1. 기존 정적 미리보기 서버(4173)에서 같은 브라우저, 같은 프로필, 같은 출처로 teacher.html과 student.html을 연다. 두 페이지 모두 초기화 코드 전에 `<script src="./xray-demo.js"></script>`를 로드한다. 파일 하나에 샘플 데이터, 집계 모듈, 두 창 공유 코드가 들어 있다. 별도 JSON 요청, API, SSE, 외부 AI, DB, npm 설치가 필요 없다. 이전 offline-votes.mjs와 중복 실행하지 않는다.
2. 각 페이지에서 한 번만 연결한다. 교수자 창은 teacher1, 학생 창은 student1부터 student30까지 선택한다. 역할은 각 페이지에서 독립적으로 결정한다. 두 창의 roomId는 동일하게 설정한다. 값이 바뀌면 다른 강의실이다.
3. 기존 고정 노드, 통계, 응답 잠금 코드를 교체한다. 아래 함수명의 render는 기존 UI에 맞게 직접 구현한다. 본문과 의견은 textContent로 표시한다. 같은 탭의 자기 변경과 다른 탭의 변경 모두 subscribe에서 처리한다.

~~~js
// teacher.html
const room = XRayDemo.connect({name:'teacher1', roomId:'stage'})
const graph = room.graph(3)
const stop = room.subscribe(state => renderTeacher(state, graph, room.weeks))
// 노드 클릭 시 활성 주제만 선택한다. 0, 1, 2는 최초, 중간, 마지막 상태다.
// await room.select(room.topics[0], 2)
// await room.kick('demo-student2')
// await room.finish()     // 강의 종료
// await room.reset()      // 리허설 전체 초기화 전용
~~~

~~~js
// student.html
const room = XRayDemo.connect({name:'student1', roomId:'stage'})
let displayed
const stop = room.subscribe(state => {
  displayed = state
  renderStudent(state, room.graph(3))
})
// 입력창을 열 때 displayed.revision을 보관한 뒤 제출할 때 사용한다.
// await room.submit(revisionAtOpen, 'no', optionalComment)
// await room.submit(revisionAtOpen, 'yes')
// await room.disconnect() 또는 await room.reconnect()
~~~

## 데이터와 유의 사항

- room.title, room.weeks, room.graph(주차번호)를 사용한다. 1~2주차는 예시 열람, 3주차는 실제 건축법규 제10장 주차장법 PDF 분석 자료, 4주차는 예정으로 graph가 null이다. 그래프 노드는 id, kind, label, content, page이며 연결은 source와 target이다. 이 자료는 제목 1개, 단원 5개, 소주제 44개로 노드 50개와 연결 49개다. 첫 화면은 단원 중심으로 표시하고 단원을 선택하면 하위 소주제를 펼친다. 세부 항목 180개는 노드의 details에 있다. mapPage는 개념 지도 쪽수, sourcePages는 본문 쪽수다. 개수나 ID를 화면에 고정하지 않는다.
- room.topics에 들어 있는 노드만 응답 주제로 선택한다. 다른 노드는 설명만 표시한다. 자동 재생이 필요하면 교수자만 순서대로 select(id,0), select(id,1), select(id,2)를 실행한다. 주제 전환, 종료, 초기화 시 이전 타이머를 중단한다. 재선택 시 저장된 단계로 복귀한다. 같은 단계의 숫자를 누적해 더하지 않는다.
- 공통 상태는 role, name, status, topic, index, revision이다. 학생의 away, removed, ended 상태에서는 응답 화면을 닫고 안내만 표시한다. 학생의 myVote가 null이면 미응답이다. 응답 수정 가능, no만 선택 의견을 받고 yes로 바꾸면 기존 의견을 삭제한다. 재접속은 본인 응답을 복원한다. 강퇴 시 재입장 불가다.
- 교수자 상태의 attendance는 connected, away, removed, total을 제공한다. total은 접속 및 일시 이탈 인원 합계다. roster는 명단이다. stats에서 topic으로 해당 주제를 찾아 yes, no, unanswered 인원과 각각의 Percent 필드(0~100)를 표시한다. comments는 익명 문자열 배열이다. ranking은 이해 안 됨 비율순 주제 ID 배열이다. 의견과 명단을 연결하지 않는다.
- 종료 시 교수자 result는 total, topicCount, yesPercent, noPercent, unansweredPercent, commentCount, top3를 제공한다. top3는 topic과 noPercent이며 제목은 graph.nodes에서 찾는다. 비율 null은 — 로 표시한다. 목록 복귀 시 reset하지 않는다.
- 모든 변경 함수는 Promise를 반환한다. topic_changed면 이전 입력을 자동 재제출하지 말고 현재 주제를 확인하게 한다. 오류 시 room.snapshot()으로 상태를 다시 읽는다. 화면을 해제할 때 stop()과 room.close()를 호출한다. 브라우저 저장소 삭제, 사생활 보호 모드, 다른 출처나 별도 기기에서는 상태 공유를 보장하지 않는다.
- 모든 계정과 응답, QR은 시연용이라고 표시한다. 실제 휴대폰 접속은 불필요하다. 원본 분석 자료가 바뀌면 새 JS를 받거나 XRayDemo.connect(options, 새JSON객체)로 양쪽에 같은 자료를 전달한다. 다른 자료에는 새 course.id를 사용한다.

## 확인 후 회신

첫 주제를 마지막 단계로 선택하면 15/9/6, student1이 이해로 바꾸면 16/8/6이다. 두 페이지 모두 새로고침 없이 확인한다. 이어 두 번째와 세 번째 주제를 마지막 단계까지 추가 선택하고 종료하면 30명·3주제·의견 2건이다. 교수자 화면에 결과가 표시되고 학생이 제출할 수 없어야 한다. 프론트엔드에서 직접 확인한 기능과 미검증 항목을 구분해 회신해 줘.

