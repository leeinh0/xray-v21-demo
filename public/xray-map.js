// Rendering only: all lesson, participant and statistic values come from XRayDemo.
(() => {
  'use strict';
  const hosts = new WeakMap();
  const node = (graph, id) => graph?.nodes?.find(n => n.id === id) ?? null;
  const parent = (graph, id) => graph?.edges?.find(e => e.target === id)?.source ?? null;
  function path(graph, id) {
    const result = [], seen = new Set();
    for (let current = id; current && !seen.has(current); current = parent(graph, current)) {
      const n = node(graph, current);
      if (!n) break;
      result.unshift(n);
      seen.add(current);
    }
    return result;
  }
  function children(graph, id) {
    return (graph?.edges ?? []).filter(e => e.source === id).map(e => node(graph, e.target)).filter(Boolean);
  }
  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function formatPercent(value) {
    return Number.isFinite(value) ? new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(value) + '%' : '—';
  }
  // Pan the entire map locally, independently of the shared lecture state.
  function applyPan(state) {
    if (state.stage) state.stage.style.transform = `translate3d(${state.panX}px, ${state.panY}px, 0)`;
  }
  function panWithinView(container, state, x, y) {
    if (!state.board?.isConnected || container.clientWidth === 0 || container.clientHeight === 0) return;
    const viewport = container.getBoundingClientRect(), rect = state.board.getBoundingClientRect();
    // Keep a reachable part of the board visible; all of its detail remains reachable by dragging/scrolling.
    const baseX = rect.left - viewport.left - state.panX;
    const baseY = rect.top - viewport.top - state.panY;
    const visibleX = Math.min(64, rect.width, container.clientWidth / 2);
    const visibleY = Math.min(64, rect.height, container.clientHeight / 2);
    state.panX = Math.max(visibleX - baseX - rect.width, Math.min(container.clientWidth - visibleX - baseX, x));
    state.panY = Math.max(visibleY - baseY - rect.height, Math.min(container.clientHeight - visibleY - baseY, y));
    applyPan(state);
  }
  function bindPan(container, state) {
    const clear = () => {
      state.drag = null;
      container.classList.remove('xr-map-dragging');
    };
    container.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || !state.board?.isConnected || state.board.classList.contains('xr-map-empty')) return;
      // Never grab the native scrollbar or prevent a normal button tap/focus.
      const rect = container.getBoundingClientRect();
      if (event.clientX >= rect.left + container.clientWidth || event.clientY >= rect.top + container.clientHeight) return;
      state.suppressClick = false;
      state.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: state.panX, panY: state.panY, moved: false };
    });
    container.addEventListener('pointermove', event => {
      const drag = state.drag;
      if (!drag || event.pointerId !== drag.id) return;
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) { clear(); return; }
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 6) return;
        drag.moved = true;
        state.suppressClick = true;
        container.classList.add('xr-map-dragging');
        // Capture only after a true drag, preserving ordinary clicks on nodes.
        try { container.setPointerCapture(event.pointerId); } catch (_) { /* Pointer may have ended. */ }
      }
      event.preventDefault();
      // The preview iframe may be visually scaled down. Convert screen movement to layout pixels.
      const rect = container.getBoundingClientRect();
      const scaleX = rect.width / container.offsetWidth || 1;
      const scaleY = rect.height / container.offsetHeight || 1;
      panWithinView(container, state, drag.panX + dx / scaleX, drag.panY + dy / scaleY);
    });
    const finish = event => {
      if (state.drag?.id !== event.pointerId) return;
      clear();
      if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
    };
    container.addEventListener('pointerup', finish);
    container.addEventListener('pointercancel', finish);
    container.addEventListener('lostpointercapture', event => {
      // Touch capture initially belongs to the touched node; transferring it to
      // the map must not end the drag when that node loses capture.
      if (event.target === container) finish(event);
    });
    container.addEventListener('pointerleave', event => {
      if (state.drag?.id === event.pointerId && !state.drag.moved) clear();
    });
    container.addEventListener('dragstart', event => event.preventDefault());
    container.addEventListener('click', event => {
      if (state.suppressClick && event.detail !== 0) {
        state.suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }
  function resetPan(container) {
    const state = hosts.get(container);
    if (!state) return;
    state.panX = state.panY = 0;
    applyPan(state);
    container.scrollTop = container.scrollLeft = 0;
  }
  function setZoom(container, value) {
    const state = hosts.get(container);
    if (!state) return;
    state.zoom = Math.min(1.6, Math.max(0.7, Number(value) || 1));
    state.board.style.zoom = String(state.zoom);
    if (state.panX || state.panY) panWithinView(container, state, state.panX, state.panY);
  }
  function render(container, { graph, mode = 'student', activeId = null, selectedId = null,
    expandedId = null, stats = [], topics = [], onPick = () => {} } = {}) {
    const state = hosts.get(container) ?? { board: null, stage: null, zoom: 1, panX: 0, panY: 0, drag: null, suppressClick: false };
    if (!hosts.has(container)) { hosts.set(container, state); bindPan(container, state); }
    const focused = container.contains(document.activeElement) ? document.activeElement?.dataset?.node : null;
    const scroll = { top: container.scrollTop, left: container.scrollLeft };
    const root = graph?.nodes?.find(n => n.kind === 'title') ?? graph?.nodes?.[0];
    container.classList.add('xr-map-host');
    container.dataset.mapMode = mode;
    const board = el('div', 'xr-map-board');
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', '강의 개념 지도');
    if (!root) {
      board.classList.add('xr-map-empty');
      board.append(el('p', 'xr-map-note', '아직 공개된 강의 자료가 없습니다.'));
    } else {
      const sections = children(graph, root.id);
      const expanded = sections.find(n => n.id === expandedId && children(graph, n.id).length > 0) ?? null;
      const activePath = new Set(path(graph, activeId).map(n => n.id));
      const allowed = new Set(topics);
      const statMap = new Map(stats.map(s => [s.topic, s]));
      const makeNode = (n, kind) => {
        const button = el('button', 'xr-map-node xr-map-' + kind);
        button.type = 'button';
        button.dataset.node = n.id;
        if (allowed.has(n.id)) button.dataset.topic = n.id;
        const isActive = n.id === activeId;
        const isSelected = n.id === selectedId;
        const isExpanded = expanded?.id === n.id;
        button.setAttribute('aria-label', n.label);
        button.setAttribute('aria-pressed', String(isSelected || isActive || isExpanded));
        if (children(graph, n.id).length && n.id !== root.id) button.setAttribute('aria-expanded', String(isExpanded));
        if (isActive) { button.classList.add('xr-active'); button.setAttribute('aria-current', 'true'); }
        if (isSelected && !isActive) button.classList.add('xr-selected');
        if (isExpanded) button.classList.add('xr-expanded');
        if (activePath.has(n.id) && !isActive) button.classList.add('xr-on-path');
        const title = el('span', 'xr-map-label', n.label);
        button.append(title);
        const descendants = children(graph, n.id);
        const stat = statMap.get(n.id);
        let meta = '';
        if (kind === 'root') meta = '강의 개요';
        else if (descendants.length) meta = descendants.length + '개 소주제' + (activePath.has(n.id) ? ' · 강의 중' : '');
        else if (mode === 'teacher' && stat) meta = '이해 안 됨 ' + formatPercent(stat.noPercent);
        else if (isActive) meta = '현재 강의 중';
        if (meta) {
          const hint = el('span', 'xr-map-meta', meta);
          if (mode === 'teacher' && stat && stat.noPercent >= 40) hint.classList.add('xr-critical');
          button.append(hint);
        }
        const activate = () => onPick(n.id);
        button.addEventListener('click', activate);
        return button;
      };
      const rootColumn = el('div', 'xr-map-root-col');
      rootColumn.append(makeNode(root, 'root'));
      board.append(rootColumn);
      if (sections.length) {
        const sectionColumn = el('div', 'xr-map-sections');
        for (const section of sections) {
          const item = el('div', 'xr-map-branch-item');
          item.append(makeNode(section, children(graph, section.id).length ? 'section' : 'topic'));
          sectionColumn.append(item);
        }
        board.append(sectionColumn);
      }
      if (expanded) {
        board.classList.add('xr-map-open');
        const topicColumn = el('div', 'xr-map-topics');
        topicColumn.append(el('div', 'xr-map-topic-heading', expanded.label));
        const list = el('div', 'xr-map-topic-list');
        for (const item of children(graph, expanded.id)) list.append(makeNode(item, 'topic'));
        topicColumn.append(list);
        board.append(topicColumn);
      }
      if (!expanded && sections.some(n => children(graph, n.id).length > 0)) {
        board.append(el('p', 'xr-map-note', '단원을 선택하면 연결된 소주제가 펼쳐집니다.'));
      }
    }
    board.style.zoom = String(state.zoom);
    const stage = el('div', 'xr-map-stage');
    stage.append(board);
    state.board = board;
    state.stage = stage;
    applyPan(state);
    container.replaceChildren(stage);
    container.scrollTop = scroll.top;
    container.scrollLeft = scroll.left;
    if (state.panX || state.panY) panWithinView(container, state, state.panX, state.panY);
    if (focused) [...board.querySelectorAll('[data-node]')].find(n => n.dataset.node === focused)?.focus({ preventScroll: true });
  }
  function details(container, n) {
    container.replaceChildren();
    if (!Array.isArray(n?.details) || !n.details.length) return;
    const label = el('div', 'xr-detail-heading', '세부 항목 (' + n.details.length + ')');
    const list = el('ul', 'xr-detail-list');
    for (const entry of n.details) list.append(el('li', '', String(entry)));
    container.append(label, list);
  }
  window.XRayMap = Object.freeze({ node, parent, path, render, details, setZoom, resetPan, formatPercent });
})();
