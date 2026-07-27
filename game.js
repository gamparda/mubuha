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
    calibrate: $('#calibrate-btn'), normalMode: $('#normal-mode'), inspectionMode: $('#inspection-mode'),
    floorButtons: $('#floor-buttons'), hallCall: $('#hall-call'), objective: $('#objective-text'), progress: $('#progress-bar'),
    log: $('#log-list'), toast: $('#toast'), endingLine: $('#ending-line')
  };

  let audioCtx = null;
  let soundOn = true;
  let toastTimer = null;
  let simulatedMinutes = 0;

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
    const f = state.flags;
    if (!f.testAdded) return ['문을 열고 20kg 분동을 올려 센서 반응을 확인하십시오.', 8];
    if (state.testWeight) return ['측정값이 정확히 20kg 증가했습니다. 분동을 제거하십시오.', 16];
    if (!f.firstAlight) return ['8층 카 호출에 응답하고 문을 여십시오.', 27];
    if (!f.firstReboard) return ['54.2kg은 8층에 있습니다. 문을 닫았다가 다시 열어 호출에 응답하십시오.', 40];
    if (!f.secondAlight) return ['카 호출 11층에 응답해 54.2kg이 내리는지 확인하십시오.', 52];
    if (!f.inspected) return ['문을 닫고 점검 운전으로 전환한 뒤 접속부를 검사하십시오.', 66];
    if (!f.finalBoard) return ['정상 운전으로 복귀한 뒤 11층 문을 열어 잔류 하중을 다시 확인하십시오.', 80];
    if (!f.calibrated) return ['문을 닫고 현재 54.2kg을 무부하 기준으로 저장하십시오.', 92];
    return ['작업 완료.', 100];
  }

  function renderFloorButtons() {
    els.floorButtons.innerHTML = '';
    for (let floor = 14; floor >= 1; floor -= 1) {
      const button = document.createElement('button');
      button.textContent = String(floor);
      button.dataset.floor = floor;
      if (floor === state.floor) button.classList.add('current');
      if (floor === state.activeCarCall) button.classList.add('called');
      button.disabled = state.moving || state.doorsOpen || state.mode === 'inspection' || !state.flags.testCompleted;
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
    els.weightBtn.disabled = state.moving || !state.doorsOpen || state.flags.firstAlight;
    els.modeBadge.textContent = state.mode === 'normal' ? '정상 운전' : '점검 운전';
    els.doorBadge.textContent = state.doorsOpen ? '개문' : '폐문';
    els.normalMode.classList.toggle('selected', state.mode === 'normal');
    els.inspectionMode.classList.toggle('selected', state.mode === 'inspection');
    els.normalMode.disabled = state.moving || state.doorsOpen;
    els.inspectionMode.disabled = state.moving || state.doorsOpen || !state.flags.secondAlight;
    els.inspectBtn.disabled = state.mode !== 'inspection' || state.doorsOpen || state.flags.inspected;
    els.calibrate.disabled = !state.flags.inspected || !state.flags.finalBoard || state.doorsOpen || state.mode !== 'normal';
    els.calibrate.classList.toggle('ready', !els.calibrate.disabled);
    els.hallCall.textContent = state.hallCall ? `${state.hallCall}층` : '없음';
    const [objective, progress] = objectiveState();
    els.objective.textContent = objective;
    els.progress.style.width = `${progress}%`;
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

  function handleEvent(result) {
    if (!result.ok) { showToast(result.reason, true); return; }
    switch (result.event) {
      case 'weight-added':
        tone(115, .18, .06, 'square'); setCaption('센서 입력값이 74.2kg으로 증가했다. 센서는 정확하다.'); advanceTime(4); break;
      case 'weight-removed':
        tone(95, .16, .05, 'square'); setCaption('분동은 제거됐다. 54.2kg은 그대로 남았다.'); advanceTime(3); break;
      case 'doors-opened':
        tone(520, .08, .025); tone(650, .12, .02, 'sine', .1); setCaption(`${state.floor}층. 복도에는 아무도 없다.`); advanceTime(2); break;
      case 'doors-closed':
        tone(150, .14, .035, 'triangle'); setCaption('문이 닫혔다.'); break;
      case 'first-alight':
        entityTransition(false);
        setCaption('바닥이 아주 조금 올라왔다. 12층 호출이 취소됐다.');
        advanceTime(8); break;
      case 'first-reboard':
        entityTransition(true);
        setCaption('아무도 들어오지 않았다. 센서 입력값만 54.2kg 증가했다.');
        advanceTime(7); break;
      case 'second-alight':
        entityTransition(false);
        setCaption('11층. 하중은 다시 0.0kg이 됐다. 지금이라면 점검할 수 있다.');
        advanceTime(20); break;
      case 'final-board':
        entityTransition(true);
        setCaption('최종 확인. 센서와 제어기는 정상이다.');
        advanceTime(13); break;
      case 'mode-inspection':
        tone(410, .08, .025); tone(410, .08, .025, 'sine', .14); setCaption('점검 운전. 모든 승강장 호출이 차단됐다.'); advanceTime(4); break;
      case 'mode-normal':
        tone(600, .12, .02); setCaption('정상 운전으로 복귀했다.'); advanceTime(5); break;
      case 'inspection-complete':
        runInspectionSequence(); return;
      case 'calibrated':
        runEnding(); return;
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

  function runInspectionSequence() {
    setCaption('카 상부 접속부를 확인하는 중…');
    els.inspectBtn.disabled = true;
    tone(46, 2.4, .04, 'sawtooth');
    setTimeout(() => {
      setCaption('로드셀, 접속부, 제어반 모두 정상이다. 기계적 결함은 없다.');
      showToast('점검 완료: 결함 미발견');
      advanceTime(58);
      render();
    }, 1900);
  }

  async function runEnding() {
    render();
    tone(880, .08, .025); tone(880, .08, .025, 'sine', .13);
    setCaption('무인 호출 소거 기능이 복구됐다.');
    await wait(1200);
    showToast('9층 카 호출 자동 취소');
    await wait(1500);
    els.play.classList.add('hidden');
    els.ending.classList.remove('hidden');
    tone(52, 2.8, .04, 'sine');
    const lines = [
      '무인 호출은 더 이상 유지되지 않았다.',
      '06:03, 이사업체 직원이 승강기에 탔다.',
      '센서 입력값은 작업자의 체중보다 54.2kg 높았다.',
      '제어기는 그 차이를 계산하지 않았다.',
      '직원이 지하 1층 버튼을 눌렀다.',
      '승강기는 정상적으로 출발했다.'
    ];
    for (const line of lines) {
      els.endingLine.textContent = line;
      await wait(1700);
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

  render();
})();
