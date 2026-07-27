(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MubuhaCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const GHOST_WEIGHT = 54.2;
  const TEST_WEIGHT = 20.0;

  function round1(value) {
    return Math.round((value + Number.EPSILON) * 10) / 10;
  }

  class GameState {
    constructor() {
      this.started = false;
      this.floor = 6;
      this.mode = 'normal';
      this.doorsOpen = false;
      this.moving = false;
      this.testWeight = false;
      this.entityOnboard = true;
      this.entityFloor = null;
      this.baseline = 0;
      this.activeCarCall = 8;
      this.hallCall = null;
      this.ending = false;
      this.endingType = null;
      this.flags = {
        testAdded: false,
        testCompleted: false,
        firstAlight: false,
        firstReboard: false,
        secondAlight: false,
        inspected: false,
        inspectedWithLoad: false,
        finalBoard: false,
        calibrated: false,
        isolated: false,
        shutdown: false
      };
      this.log = [];
    }

    start() {
      this.started = true;
      this.addLog('01:47', '무인 카 호출 감지: 8층');
      return { ok: true, event: 'started' };
    }

    addLog(time, text) {
      this.log.unshift({ time, text });
      this.log = this.log.slice(0, 20);
    }

    rawWeight(extraHumanWeight = 0) {
      return round1(
        (this.entityOnboard ? GHOST_WEIGHT : 0) +
        (this.testWeight ? TEST_WEIGHT : 0) +
        extraHumanWeight
      );
    }

    passengerWeight(extraHumanWeight = 0) {
      return round1(Math.max(0, this.rawWeight(extraHumanWeight) - this.baseline));
    }

    evidenceCount() {
      return [
        this.flags.testCompleted,
        this.flags.firstAlight,
        this.flags.inspected,
        this.flags.secondAlight
      ].filter(Boolean).length;
    }

    toggleTestWeight() {
      if (!this.started || this.moving || !this.doorsOpen) {
        return { ok: false, reason: '정차 후 문이 열린 상태에서만 분동을 옮길 수 있습니다.' };
      }
      this.testWeight = !this.testWeight;
      if (this.testWeight) {
        this.flags.testAdded = true;
        this.addLog('01:53', '점검 분동 +20.0kg');
        return { ok: true, event: 'weight-added', delta: TEST_WEIGHT };
      }
      if (this.flags.testAdded) {
        this.flags.testCompleted = true;
        this.addLog('01:55', '점검 분동 제거 / 센서 선형 반응 정상');
      }
      return { ok: true, event: 'weight-removed', delta: -TEST_WEIGHT };
    }

    closeDoors() {
      if (!this.doorsOpen || this.moving) return { ok: false, reason: '문은 이미 닫혀 있습니다.' };
      this.doorsOpen = false;
      return { ok: true, event: 'doors-closed' };
    }

    openDoors() {
      if (this.moving) return { ok: false, reason: '운행 중에는 문을 열 수 없습니다.' };
      if (this.doorsOpen) return { ok: false, reason: '문은 이미 열려 있습니다.' };
      this.doorsOpen = true;

      if (this.entityFloor === this.floor) {
        this.entityFloor = null;
        this.entityOnboard = true;
        this.hallCall = null;
        if (!this.flags.firstReboard) {
          this.flags.firstReboard = true;
          this.activeCarCall = 11;
          this.addLog('02:18', `${this.floor}층 개문 후 +54.2kg`);
          this.addLog('02:18', '카 호출 감지: 11층');
          return { ok: true, event: 'first-reboard', delta: GHOST_WEIGHT };
        }
        this.flags.finalBoard = true;
        this.activeCarCall = 9;
        this.addLog('04:58', `${this.floor}층 개문 후 +54.2kg`);
        return { ok: true, event: 'final-board', delta: GHOST_WEIGHT };
      }

      if (!this.flags.firstAlight && this.floor === 8 && this.entityOnboard) {
        this.entityOnboard = false;
        this.entityFloor = 8;
        this.flags.firstAlight = true;
        this.activeCarCall = null;
        this.hallCall = 8;
        this.addLog('02:11', '8층 개문 후 -54.2kg');
        this.addLog('02:11', '무인 호출 소거: 12층 카 호출 취소');
        return { ok: true, event: 'first-alight', delta: -GHOST_WEIGHT };
      }

      if (this.flags.firstReboard && !this.flags.secondAlight && this.floor === 11 && this.entityOnboard) {
        this.entityOnboard = false;
        this.entityFloor = 11;
        this.flags.secondAlight = true;
        this.activeCarCall = null;
        this.hallCall = 11;
        this.addLog('03:26', '11층 개문 후 -54.2kg');
        return { ok: true, event: 'second-alight', delta: -GHOST_WEIGHT };
      }

      return { ok: true, event: 'doors-opened', delta: 0 };
    }

    canTravelTo(floor) {
      if (!this.started) return { ok: false, reason: '먼저 작업을 시작하십시오.' };
      if (this.ending) return { ok: false, reason: '작업이 종료되었습니다.' };
      if (this.mode === 'inspection') return { ok: false, reason: '점검 운전에서는 카 호출을 받지 않습니다.' };
      if (this.doorsOpen) return { ok: false, reason: '문을 닫아야 운행할 수 있습니다.' };
      if (this.moving) return { ok: false, reason: '이미 운행 중입니다.' };
      if (floor === this.floor) return { ok: false, reason: '현재 층입니다.' };
      return { ok: true };
    }

    beginTravel(floor) {
      const check = this.canTravelTo(floor);
      if (!check.ok) return check;
      this.moving = true;
      return { ok: true, event: 'travel-start', floor };
    }

    arrive(floor) {
      this.floor = floor;
      this.moving = false;
      this.addLog('—', `${floor}층 도착`);
      return { ok: true, event: 'arrived', floor };
    }

    setMode(mode) {
      if (!['normal', 'inspection'].includes(mode)) return { ok: false, reason: '잘못된 운전 모드입니다.' };
      if (this.moving || this.doorsOpen) return { ok: false, reason: '정차 후 문을 닫아야 모드를 변경할 수 있습니다.' };
      this.mode = mode;
      this.addLog('—', mode === 'inspection' ? '카 상부 점검 운전 전환' : '정상 운전 복귀');
      return { ok: true, event: `mode-${mode}` };
    }

    inspectConnector() {
      if (this.mode !== 'inspection' || this.doorsOpen || this.moving) {
        return { ok: false, reason: '문을 닫고 점검 운전으로 전환하십시오.' };
      }
      if (this.flags.inspected) return { ok: false, reason: '접속부 점검은 이미 완료했습니다.' };
      this.flags.inspected = true;
      if (this.entityOnboard) {
        this.flags.inspectedWithLoad = true;
        this.addLog('—', '카 상부 점검 중 추가 하중 54.2kg');
        return { ok: true, event: 'inspection-with-load', delta: 0 };
      }
      this.addLog('—', '로드셀·접속부·제어반 정상');
      return { ok: true, event: 'inspection-complete', delta: 0 };
    }

    calibrate() {
      if (this.mode !== 'normal' || this.doorsOpen || this.moving || this.testWeight) {
        return { ok: false, reason: '정상 운전·폐문·무분동 상태에서만 기준값을 저장할 수 있습니다.' };
      }
      this.baseline = this.rawWeight();
      this.flags.calibrated = true;
      this.ending = true;
      this.endingType = this.baseline === 0 ? 'true-zero' : 'hidden-load';
      this.activeCarCall = null;
      this.addLog('—', `무부하 기준 저장: ${this.baseline.toFixed(1)}kg`);
      return { ok: true, event: 'calibrated', endingType: this.endingType, evidence: this.evidenceCount() };
    }

    isolateHallCall() {
      if (this.ending) return { ok: false, reason: '작업이 종료되었습니다.' };
      if (this.entityOnboard || this.entityFloor === null) {
        return { ok: false, reason: '차 밖의 잔류 하중 위치를 먼저 확인해야 합니다.' };
      }
      const floor = this.entityFloor;
      this.flags.isolated = true;
      this.ending = true;
      this.endingType = 'isolated';
      this.hallCall = null;
      this.addLog('—', `${floor}층 승강장 호출 차단`);
      return { ok: true, event: 'isolated', endingType: 'isolated', floor, evidence: this.evidenceCount() };
    }

    shutDown() {
      if (this.moving || this.doorsOpen) {
        return { ok: false, reason: '정차·폐문 상태에서만 운행을 중지할 수 있습니다.' };
      }
      this.flags.shutdown = true;
      this.ending = true;
      this.endingType = 'shutdown';
      this.addLog('—', '고장 미해결 / 운행 중지');
      return { ok: true, event: 'shutdown', endingType: 'shutdown', evidence: this.evidenceCount() };
    }
  }

  return { GameState, GHOST_WEIGHT, TEST_WEIGHT, round1 };
});
