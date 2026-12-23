// V1.14 student presentation. The imported module owns all room and voting state.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const choices = Array.from(document.querySelectorAll('.choice'));
  const account = $('studentAccount');
  const roomId = new URLSearchParams(location.search).get('room') || 'stage';
  const initialName = new URLSearchParams(location.search).get('student');
  for (let i = 1; i <= 30; i++) {
    const option = document.createElement('option');
    option.value = `student${i}`;
    option.textContent = option.value;
    account.appendChild(option);
  }
  if (Array.from(account.options).some(o => o.value === initialName)) account.value = initialName;

  let room = null, stop = null, graph = null, displayed = null;
  let selected = null, expanded = null, busy = false, feedback = '';
  let draft = { revision: null, answer: null, comment: '', dirty: false };
  const answerLabel = value => value === 'yes' ? '이해' : '이해 안 됨';

  function draftFrom(state) {
    draft = {
      revision: state?.revision ?? null,
      answer: state?.myVote?.answer ?? null,
      comment: state?.myVote?.answer === 'no' ? state.myVote.comment ?? '' : '',
      dirty: false
    };
  }
  function eligible() {
    return Boolean(displayed?.status === 'connected' && displayed.topic &&
      selected === displayed.topic && room?.topics.includes(displayed.topic));
  }
  function sectionOf(id) {
    if (!id || !graph) return null;
    const path = XRayMap.path(graph, id);
    return path.find(n => n.kind === 'section')?.id ?? null;
  }
  function pick(id) {
    if (!graph || displayed?.status !== 'connected' || !XRayMap.node(graph, id)) return;
    selected = id;
    expanded = sectionOf(id);
    feedback = '';
    render();
  }
  function renderMap() {
    if (!graph) { $('graphWrap').replaceChildren(); return; }
    XRayMap.render($('graphWrap'), {
      graph, mode: 'student', activeId: displayed?.topic ?? null,
      selectedId: selected, expandedId: expanded, stats: [], topics: room.topics, onPick: pick
    });
  }
  function renderFocus() {
    const node = selected && XRayMap.node(graph, selected);
    const path = node ? XRayMap.path(graph, selected) : [];
    const active = Boolean(node && selected === displayed?.topic);
    $('focusLabel').textContent = active ? '현재 강의 주제' : node ? '개념 미리보기' : '현재 강의 주제';
    $('topicTitle').textContent = node?.label ?? '강의 주제 대기 중';
    $('topicDescription').textContent = node?.content ?? '교수자가 주제를 선택하면 자동으로 표시됩니다. 개념 지도에서 단원을 미리 살펴볼 수도 있어요.';
    $('returnButton').style.display = displayed?.topic && !active ? 'inline-block' : 'none';
    const crumb = $('topicPath');
    crumb.replaceChildren();
    path.forEach((part, i) => {
      if (i) { const separator = document.createElement('span'); separator.textContent = '›'; crumb.append(separator); }
      const label = document.createElement(i === path.length - 1 ? 'b' : 'span');
      label.textContent = part.label; crumb.append(label);
    });
    const pages = node?.sourcePages?.length ? node.sourcePages : node?.page != null ? [node.page] : [];
    const descriptions = [];
    if (pages.length) descriptions.push(`강의 자료 ${pages.join(', ')}쪽`);
    if (node?.mapPage != null) descriptions.push(`개념 지도 ${node.mapPage}쪽`);
    const source = $('sourcePages');
    source.hidden = !descriptions.length;
    source.textContent = descriptions.join(' · ');
    if (node) XRayMap.details($('topicDetails'), node);
    else $('topicDetails').replaceChildren();
  }
  function renderResponse() {
    const active = eligible();
    const vote = displayed?.myVote;
    $('responseTitle').textContent = '지금 주제를 이해했나요?';
    $('responseNote').textContent = !displayed?.topic
      ? '교수자가 강의 주제를 선택하면 응답할 수 있어요.'
      : !active ? '현재 강의 주제로 돌아오면 응답할 수 있어요.'
      : vote ? `현재 응답: ${answerLabel(vote.answer)} · 다른 답을 선택하여 수정할 수 있어요.`
      : '현재 강의 주제에 대한 이해 여부를 선택해 주세요.';
    choices.forEach(button => {
      const checked = active && button.dataset.answer === draft.answer;
      button.disabled = busy || !active;
      button.classList.toggle('is-selected', checked);
      button.setAttribute('aria-pressed', String(checked));
    });
    const comment = $('comment');
    $('commentBox').hidden = !active || draft.answer !== 'no';
    comment.disabled = busy;
    if (comment.value !== draft.comment) comment.value = draft.comment;
    const submit = $('submit');
    submit.disabled = busy || !active || !draft.answer || !draft.dirty || !draft.revision;
    submit.textContent = busy ? '처리 중…' : vote ? '응답 수정' : '응답 제출';
    const status = $('status');
    status.hidden = !feedback;
    status.textContent = feedback;
  }
  function renderSession() {
    const state = displayed?.status;
    const connected = state === 'connected';
    $('studentWorkspace').hidden = !connected;
    $('sessionNotice').hidden = connected;
    $('leaveButton').hidden = !connected;
    $('leaveButton').disabled = busy;
    $('reconnectButton').hidden = state !== 'away';
    $('reconnectButton').disabled = busy;
    account.disabled = busy;
    $('liveStatus').textContent = ({ connected: displayed?.topic ? '강의 진행 중' : '주제 선택 대기', away: '일시 이탈', removed: '강제 퇴장', ended: '강의 종료' })[state] ?? '연결 오류';
    if (connected) return true;
    const [title, message] = ({
      away: ['강의실에서 잠시 나갔습니다.', '다시 참여하면 이전에 제출한 응답이 복원됩니다.'],
      removed: ['강의실에서 퇴장되었습니다.', '강제 퇴장된 시연 계정은 이 강의실에 다시 참여할 수 없습니다.'],
      ended: ['강의가 종료되었습니다.', '제10장 주차장법 강의 및 응답이 종료되었습니다. 참여해 주셔서 감사합니다.']
    })[state] ?? ['강의실에 연결할 수 없습니다.', '시연 모듈 및 브라우저 저장소 상태를 확인하고 다시 시도해 주세요.'];
    $('sessionTitle').textContent = title;
    $('sessionText').textContent = feedback ? `${message} ${feedback}` : message;
    return false;
  }
  function render() {
    if (!renderSession()) return;
    renderMap(); renderFocus(); renderResponse();
  }
  function onState(next) {
    const switched = !displayed || displayed.status !== next.status || displayed.topic !== next.topic || displayed.revision !== next.revision;
    displayed = next;
    if (switched) {
      // Never retain an input bound to a previous revision or account.
      selected = next.topic ?? null;
      expanded = sectionOf(selected);
      feedback = '';
      draftFrom(next);
    } else if (!draft.dirty) {
      // Simulation frames may update the existing response without changing revision.
      draftFrom(next);
    }
    render();
  }
  function close() {
    if (stop) stop();
    stop = null;
    if (room) room.close();
    room = null;
  }
  function connect(name) {
    close(); displayed = null; graph = null; selected = null; expanded = null; busy = false; feedback = '';
    draftFrom(null);
    try {
      room = XRayDemo.connect({ name, roomId });
      graph = room.graph(3);
      $('courseTitle').textContent = `강의실 · ${room.title}`;
      $('lectureTitle').textContent = room.weeks.find(w => w.number === 3)?.title ?? '강의 자료';
      stop = room.subscribe(onState);
    } catch (error) {
      close(); displayed = null;
      feedback = '브라우저 저장소 사용 여부를 확인해 주세요.';
      renderSession();
      console.error('X-Ray demo student connection:', error);
    }
  }
  function showFailure(error) {
    try { if (room) onState(room.snapshot()); } catch (cause) { console.error(cause); }
    if (error?.message === 'topic_changed') {
      // The new topic is already shown by snapshot() if it changed; never auto-submit.
      selected = displayed?.topic ?? null;
      expanded = sectionOf(selected);
      draftFrom(displayed);
      feedback = '강의 주제가 변경되었습니다. 현재 주제를 확인한 뒤 다시 선택해 주세요.';
    } else feedback = '시연 상태가 변경되었거나 연결에 문제가 생겼습니다. 다시 확인해 주세요.';
    console.error('X-Ray demo student action:', error);
  }
  async function transition(method) {
    if (!room || busy) return;
    busy = true; feedback = ''; render();
    try { await room[method](); }
    catch (error) { showFailure(error); }
    finally { busy = false; render(); }
  }
  $('returnButton').addEventListener('click', () => { if (displayed?.topic) pick(displayed.topic); });
  $('resetMapPan').addEventListener('click', () => XRayMap.resetPan($('graphWrap')));
  choices.forEach(button => button.addEventListener('click', () => {
    if (busy || !eligible()) return;
    draft.revision = displayed.revision;
    draft.answer = button.dataset.answer;
    // Positive replies are sent without comment; switching to yes discards the local no draft.
    if (draft.answer === 'yes') draft.comment = '';
    draft.dirty = true; feedback = '';
    renderResponse();
  }));
  $('comment').addEventListener('input', event => {
    if (busy || !eligible() || draft.answer !== 'no') return;
    draft.revision = displayed.revision;
    draft.comment = event.target.value;
    draft.dirty = true; feedback = '';
    renderResponse();
  });
  $('submit').addEventListener('click', async () => {
    if (busy || !eligible() || !draft.dirty || !draft.revision || !draft.answer) return;
    const currentRoom = room, revision = draft.revision, answer = draft.answer, comment = draft.comment;
    busy = true; feedback = ''; renderResponse();
    account.disabled = true;
    try {
      await (answer === 'no' ? currentRoom.submit(revision, answer, comment) : currentRoom.submit(revision, answer));
      if (room === currentRoom && displayed?.revision === revision && displayed.status === 'connected') {
        draftFrom(displayed);
        feedback = '시연용 응답이 저장되었습니다. 언제든 현재 주제의 응답을 수정할 수 있어요.';
      }
    } catch (error) { showFailure(error); }
    finally { busy = false; render(); }
  });
  account.addEventListener('change', () => connect(account.value));
  $('leaveButton').addEventListener('click', () => transition('disconnect'));
  $('reconnectButton').addEventListener('click', () => transition('reconnect'));
  window.addEventListener('pagehide', close);
  window.addEventListener('pageshow', event => { if (event.persisted && !room) connect(account.value); });
  connect(account.value);
})();
