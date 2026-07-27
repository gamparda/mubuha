(() => {
  'use strict';

  const { GameState } = window.MubuhaCore;
  const state = new GameState();
  const $ = (selector) => document.querySelector(selector);
  const els = {
    title: $('#title-screen'), play: $('#play-screen'), ending: $('#ending-screen'),
    start: $('#start-btn'), restart: $('#restart-btn'), sound: $('#sound-btn'),
    clock: $('#clock'), modeBadge: $('#mode-badge'), doorBadge: $('#door-badge'),
    scenePanel: $('.scene-panel'), floorDisplay: $('#floor-display'), hallFloor: $('#hall-floor'), direction: $('#direction'),
    doors: $('#doors'), hallway: $('#hallway'), elevator: $('#elevator'), floorSettle: $('#floor-settle'),
    weightBlock: $('#weight-block'), doorBtn: $('#door-btn'), weightBtn: $('#weight-btn'), inspectBtn: $('#inspect-btn'),
    caption: $('#scene-caption'), raw: $('#raw-weight'), baseline: $('#baseline-weight'), passenger: $('#passenger-weight'),
    eventAlert: $('#event-alert'), eventLabel: $('#event-label'), eventDelta: $('#event-delta'), eventDetail: $('#event-detail'),
    weightDelta: $('#weight-delta'), diagnostic: $('.diagnostic'), weightTrace: $('#weight-trace'), evidence: $('#evidence-list'),
    calibrate: $('#calibrate-btn'), normalMode: $('#normal-mode'), inspectionMode: $('#inspection-mode'),
    floorButtons: $('#floor-buttons'), hallCall: $('#hall-call'), objective: $('#objective-text'), progress: $('#progress-bar'),
    isolate: $('#isolate-btn'), shutdown: $('#shutdown-btn'),
    log: $('#log-list'), toast: $('#toast'), endingLine: $('#ending-line'), endingTitle: $('#ending-title'),
    endingEyebrow: $('#ending-eyebrow'), endingRaw: $('#ending-raw'), endingPassenger: $('#ending-passenger'), endingStatus: $('#ending-status')
  };

  let audioCtx = null;
  let soundOn = true;
  let toastTimer = null;
  let simulatedMinutes = 0;
  const weightHistory = [54.2];

  function ensureAudio() {
    if (!soundOn) return null;
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function tone(frequency = 300, duration = .12, gain = .035, type = 'sine', delay = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const oscillator = ctx.createOscillator();
    const volume = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime + delay);
    volume.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    volume.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + delay + .02);
    volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    oscillator.connect(volume).connect(ctx.destination);
    oscillator.start(ctx.currentTime + delay);
    oscillator.stop(ctx.currentTime + delay + duration + .03);
  }

  function motorSound(duration = 1.5) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(42, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(67, ctx.currentTime + duration * .35);
    osc.frequency.linearRampToValueAtTime(38, ctx.currentTime + duration);
    filter.type = 'lowpass'; filter.frequency.value = 180;
    gain.gain.setValueAtTime(.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(.055, ctx.currentTime + .2);
    gain.gain.linearRampToValueAtTime(.0001, ctx.currentTime + duration);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + duration + .05);
  }

  function showToast(message, error = false) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.className = `toast show${error ? ' error' : ''}`;
    toastTimer = setTimeout(() => { els.toast.className = 'toast'; }, 2800);
  }

  function setCaption(text) { els.caption.textContent = text; }

  function formatWeight(value) { return Number(value).toFixed(1); }

  function objectiveState() {
    const found = state.evidenceCount();
    const text = found < 2
      ? '원인을 조사하거나 즉시 처리할 수 있습니다. 호출 기록, 분동, 점검 운전 중 원하는 방법을 선택하십시오.'
      : '확보한 근거를 바탕으로 영점 보정, 층 호출 차단, 운행 중지 중 하나를 결정하십시오.';
    return [text, 12 + found * 20];
  }

  function renderFloorButtons() {
    els.floorButtons.innerHTML = '';
    for (let floor = 14; floor >= 1; floor -= 1) {
      const button = document.createElement('button');
      button.textContent = String(floor);
      button.dataset.floor = floor;
      if (floor === state.floor) button.classList.add('current');
      if (floor === state.activeCarCall) button.classList.add('called');
      button.disabled = state.moving || state.doorsOpen || state.mode === 'inspection';
      button.addEventListener('click', () => travelTo(floor));
      els.floorButtons.appendChild(button);
    }
  }

  function render() {
    els.floorDisplay.textContent = state.floor;
    els.hallFloor.textContent = `${state.floor}F`;
    els.raw.textContent = formatWeight(state.rawWeight());
    els.baseline.textContent = formatWeight(state.baseline);
    els.passenger.textContent = formatWeight(state.passengerWeight());
    els.doors.classList.toggle('open', state.doorsOpen);
    els.hallway.classList.toggle('visible', state.doorsOpen);
    els.floorSettle.classList.toggle('loaded', state.rawWeight() > 0);
    els.weightBlock.classList.toggle('hidden', !state.testWeight);
    els.doorBtn.textContent = state.doorsOpen ? '문 닫기' : '문 열기';
    els.doorBtn.disabled = state.moving;
    els.weightBtn.textContent = state.testWeight ? '20kg 분동 내리기' : '20kg 분동 올리기';
    els.weightBtn.disabled = state.moving || !state.doorsOpen;
    els.modeBadge.textContent = state.mode === 'normal' ? '정상 운전' : '점검 운전';
    els.doorBadge.textContent = state.doorsOpen ? '개문' : '폐문';
    els.normalMode.classList.toggle('selected', state.mode === 'normal');
    els.inspectionMode.classList.toggle('selected', state.mode === 'inspection');
    els.normalMode.disabled = state.moving || state.doorsOpen;
    els.inspectionMode.disabled = state.moving || state.doorsOpen;
    els.inspectBtn.disabled = state.mode !== 'inspection' || state.doorsOpen || state.flags.inspected;
    els.calibrate.disabled = state.doorsOpen || state.moving || state.mode !== 'normal' || state.testWeight;
    els.calibrate.classList.toggle('ready', !els.calibrate.disabled);
    els.hallCall.textContent = state.hallCall ? `${state.hallCall}층` : '없음';
    els.isolate.disabled = state.entityOnboard || state.entityFloor === null || state.ending;
    els.shutdown.disabled = state.moving || state.doorsOpen || state.ending;
    const [objective, progress] = objectiveState();
    els.objective.textContent = objective;
    els.progress.style.width = `${progress}%`;
    const evidence = [
      ['분동 선형 반응', state.flags.testCompleted],
      ['54.2kg 승하차', state.flags.firstAlight],
      ['접속부 점검', state.flags.inspected],
      ['반복 이동 확인', state.flags.secondAlight]
    ];
    els.evidence.innerHTML = evidence.map(([label, found]) => `<span class="${found ? 'found' : ''}">${found ? '확인됨' : '미확인'} · ${label}</span>`).join('');
    els.weightTrace.innerHTML = weightHistory.slice(-14).map((weight, index, values) => {
      const height = Math.max(3, Math.min(100, weight / 80 * 100));
      return `<i class="${index === values.length - 1 ? 'latest' : ''}" style="height:${height}%" title="${formatWeight(weight)}kg"></i>`;
    }).join('');
    els.clock.textContent = clockText();
    renderFloorButtons();
    els.log.innerHTML = state.log.map(entry => `<div class="log-entry"><time>${entry.time}</time><span>${escapeHtml(entry.text)}</span></div>`).join('');
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  }

  function clockText() {
    const total = 107 + simulatedMinutes;
    const hour = Math.floor(total / 60) % 24;
    const minute = total % 60;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  function advanceTime(minutes) {
    simulatedMinutes += minutes;
  }

  function showWeightChange(delta, label = '하중 변화') {
    if (!delta) return;
    const after = state.rawWeight();
    const before = Math.round((after - delta) * 10) / 10;
    const direction = delta > 0 ? 'up' : 'down';
    const sign = delta > 0 ? '+' : '−';
    weightHistory.push(after);
    els.eventLabel.textContent = label;
    els.eventDelta.textContent = `${sign}${formatWeight(Math.abs(delta))}kg`;
    els.eventDetail.textContent = `센서 입력 ${formatWeight(before)} → ${formatWeight(after)}`;
    els.eventAlert.className = `event-alert visible ${direction}`;
    els.weightDelta.textContent = `${sign}${formatWeight(Math.abs(delta))}`;
    els.weightDelta.className = `weight-delta show ${direction}`;
    els.diagnostic.classList.remove('changed');
    els.elevator.classList.remove('load-change-up', 'load-change-down');
    void els.diagnostic.offsetWidth;
    els.diagnostic.classList.add('changed');
    els.elevator.classList.add(direction === 'up' ? 'load-change-up' : 'load-change-down');
    setTimeout(() => {
      els.weightDelta.className = 'weight-delta';
      els.elevator.classList.remove('load-change-up', 'load-change-down');
    }, 6000);
  }

  function hideWeightAlert() {
    els.eventAlert.className = 'event-alert';
  }

  function handleEvent(result) {
    if (!result.ok) { showToast(result.reason, true); return; }
    switch (result.event) {
      case 'weight-added':
        tone(115, .18, .06, 'square'); showWeightChange(result.delta, '점검 분동 적재'); setCaption('센서 입력값이 정확히 20.0kg 증가했다.'); advanceTime(4); break;
      case 'weight-removed':
        tone(95, .16, .05, 'square'); showWeightChange(result.delta, '점검 분동 제거'); setCaption('20.0kg만 감소했다. 나머지 하중은 그대로다.'); advanceTime(3); break;
      case 'doors-opened':
        tone(520, .08, .025); tone(650, .12, .02, 'sine', .1); setCaption(`${state.floor}층. 복도에는 아무도 없다.`); advanceTime(2); break;
      case 'doors-closed':
        hideWeightAlert(); tone(150, .14, .035, 'triangle'); setCaption('문이 닫혔다.'); break;
      case 'first-alight':
        showWeightChange(result.delta, '승객 하중 이탈');
        entityTransition(false);
        setCaption('바닥이 아주 조금 올라왔다. 12층 호출이 취소됐다.');
        advanceTime(8); break;
      case 'first-reboard':
        showWeightChange(result.delta, '승객 하중 유입');
        entityTransition(true);
        setCaption('아무도 들어오지 않았다. 센서 입력값만 54.2kg 증가했다.');
        advanceTime(7); break;
      case 'second-alight':
        showWeightChange(result.delta, '승객 하중 이탈');
        entityTransition(false);
        setCaption('11층. 하중은 다시 0.0kg이 됐다. 지금이라면 점검할 수 있다.');
        advanceTime(20); break;
      case 'final-board':
        showWeightChange(result.delta, '승객 하중 유입');
        entityTransition(true);
        setCaption('최종 확인. 센서와 제어기는 정상이다.');
        advanceTime(13); break;
      case 'mode-inspection':
        tone(410, .08, .025); tone(410, .08, .025, 'sine', .14); setCaption('점검 운전. 모든 승강장 호출이 차단됐다.'); advanceTime(4); break;
      case 'mode-normal':
        tone(600, .12, .02); setCaption('정상 운전으로 복귀했다.'); advanceTime(5); break;
      case 'inspection-complete':
        runInspectionSequence(false); return;
      case 'inspection-with-load':
        runInspectionSequence(true); return;
      case 'calibrated':
        runEnding(result.endingType, result.evidence); return;
      case 'isolated':
      case 'shutdown':
        runEnding(result.endingType, result.evidence, result.floor); return;
      default: break;
    }
    render();
  }

  function entityTransition(boarding) {
    tone(58, 1.1, .055, 'sine');
    els.scenePanel.classList.add('shudder');
    setTimeout(() => document.querySelector('.scene-panel').classList.remove('shudder'), 500);
    const lights = [...document.querySelectorAll('.hall-light')];
    lights.forEach((light, index) => setTimeout(() => light.classList.add('on'), index * 420));
    setTimeout(() => lights.forEach(light => light.classList.remove('on')), 2200);
    if (boarding) tone(92, .4, .035, 'triangle', .55);
  }

  async function travelTo(floor) {
    const result = state.beginTravel(Number(floor));
    if (!result.ok) { showToast(result.reason, true); return; }
    const from = state.floor;
    const direction = floor > from ? '▲' : '▼';
    els.direction.textContent = direction;
    setCaption(`${floor}층으로 운행 중…`);
    motorSound(Math.min(2.8, .65 + Math.abs(floor - from) * .22));
    render();
    const step = floor > from ? 1 : -1;
    for (let f = from + step; f !== floor + step; f += step) {
      await wait(240);
      els.floorDisplay.textContent = f;
      tone(70 + f * 2, .04, .008, 'sine');
    }
    await wait(280);
    state.arrive(Number(floor));
    els.direction.textContent = '―';
    tone(760, .09, .025); tone(570, .16, .022, 'sine', .13);
    setCaption(`${floor}층에 도착했다. 문을 열어 하중 변화를 확인할 수 있다.`);
    advanceTime(Math.max(2, Math.abs(floor - from)));
    render();
  }

  function runInspectionSequence(withLoad) {
    setCaption('카 상부 접속부를 확인하는 중…');
    els.inspectBtn.disabled = true;
    tone(46, 2.4, .04, 'sawtooth');
    setTimeout(() => {
      if (withLoad) {
        setCaption('접속부는 정상이다. 카 내부는 비어 있지만 작업자 하중 외 54.2kg이 함께 측정됐다.');
        showToast('주의: 카 상부 추가 하중 54.2kg', true);
        els.scenePanel.classList.add('shudder');
        setTimeout(() => els.scenePanel.classList.remove('shudder'), 500);
      } else {
        setCaption('로드셀, 접속부, 제어반 모두 정상이다. 기계적 결함은 없다.');
        showToast('점검 완료: 결함 미발견');
      }
      advanceTime(58);
      render();
    }, 1900);
  }

  async function runEnding(type, evidence = 0, isolatedFloor = null) {
    render();
    tone(880, .08, .025); tone(880, .08, .025, 'sine', .13);
    await wait(900);
    els.play.classList.add('hidden');
    els.ending.classList.remove('hidden');
    tone(52, 2.8, .04, 'sine');
    const endings = {
      'hidden-load': {
        title: '무부하', status: '정상', raw: '54.2kg', passenger: '0.0kg',
        lines: [
          evidence >= 2 ? '당신은 무엇을 기준값에서 제외했는지 알고 있었다.' : '안정적인 센서 편차로 작업 보고서를 작성했다.',
          '무인 호출은 더 이상 유지되지 않았다.',
          '06:03, 이사업체 직원이 승강기에 탔다.',
          '센서 입력값은 작업자의 체중보다 54.2kg 높았다.',
          '제어기는 그 차이를 계산하지 않았다.',
          '직원이 지하 1층 버튼을 눌렀다.',
          '승강기는 정상적으로 출발했다.'
        ]
      },
      'true-zero': {
        title: '0.0', status: '고장 미해결', raw: '0.0kg', passenger: '0.0kg',
        lines: [
          '실제로 비어 있는 상태를 무부하 기준으로 저장했다.',
          '센서와 제어기는 정상이다.',
          `${state.entityFloor || 8}층 승강장 호출은 계속 들어왔다.`,
          '경비원이 직접 호출 버튼을 확인하러 올라갔다.',
          '승강기는 그 층에서 54.2kg을 태웠다.'
        ]
      },
      isolated: {
        title: `${isolatedFloor || state.entityFloor}층`, status: '부분 운행', raw: '0.0kg', passenger: '0.0kg',
        lines: [
          `${isolatedFloor || state.entityFloor}층 승강장 호출을 서비스에서 제외했다.`,
          '승강기는 더 이상 혼자 움직이지 않았다.',
          '06:11, 이사업체 직원 한 명이 계단을 이용했다.',
          `센서등은 ${isolatedFloor || state.entityFloor}층에서부터 차례로 켜졌다.`,
          '호출 차단 상태에는 변화가 없었다.'
        ]
      },
      shutdown: {
        title: '운행 중지', status: '중지', raw: `${formatWeight(state.rawWeight())}kg`, passenger: `${formatWeight(state.passengerWeight())}kg`,
        lines: [
          '원인 불명의 잔류 하중으로 운행 중지를 보고했다.',
          '이사업체가 도착했고 관리소장은 다른 기사를 불렀다.',
          '08:24, 작업 완료 알림이 회사 단체방에 올라왔다.',
          '조치 사항은 한 줄이었다.',
          `무부하 기준 재설정: ${formatWeight(state.rawWeight())}kg.`
        ]
      }
    };
    const ending = endings[type] || endings['hidden-load'];
    els.endingTitle.textContent = ending.title;
    els.endingEyebrow.textContent = `06:03 · ${type === 'shutdown' ? '운행 중지 보고' : '작업 종료'}`;
    els.endingRaw.textContent = ending.raw;
    els.endingPassenger.textContent = ending.passenger;
    els.endingStatus.textContent = ending.status;
    const lines = ending.lines;
    for (const line of lines) {
      els.endingLine.textContent = line;
      await wait(1450);
    }
  }

  function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

  els.start.addEventListener('click', () => {
    ensureAudio();
    state.start();
    els.title.classList.add('hidden');
    els.play.classList.remove('hidden');
    tone(620, .1, .025); tone(470, .16, .02, 'sine', .14);
    render();
  });

  els.restart.addEventListener('click', () => window.location.reload());
  els.sound.addEventListener('click', () => {
    soundOn = !soundOn;
    els.sound.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
    if (soundOn) tone(500, .08, .02);
  });

  els.doorBtn.addEventListener('click', () => handleEvent(state.doorsOpen ? state.closeDoors() : state.openDoors()));
  els.weightBtn.addEventListener('click', () => handleEvent(state.toggleTestWeight()));
  els.normalMode.addEventListener('click', () => handleEvent(state.setMode('normal')));
  els.inspectionMode.addEventListener('click', () => handleEvent(state.setMode('inspection')));
  els.inspectBtn.addEventListener('click', () => handleEvent(state.inspectConnector()));
  els.calibrate.addEventListener('click', () => handleEvent(state.calibrate()));
  els.isolate.addEventListener('click', () => handleEvent(state.isolateHallCall()));
  els.shutdown.addEventListener('click', () => handleEvent(state.shutDown()));

  render();
})();
