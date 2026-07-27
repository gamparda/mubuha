const test = require('node:test');
const assert = require('node:assert/strict');
const { GameState, GHOST_WEIGHT } = require('../game-core.js');

function started() {
  const game = new GameState();
  game.start();
  return game;
}

function sendEntityToEight(game) {
  game.beginTravel(8);
  game.arrive(8);
  return game.openDoors();
}

function sendEntityToEleven(game) {
  sendEntityToEight(game);
  game.closeDoors();
  game.openDoors();
  game.closeDoors();
  game.beginTravel(11);
  game.arrive(11);
  return game.openDoors();
}

test('초기 잔류 하중과 분동의 선형 반응', () => {
  const game = started();
  assert.equal(game.rawWeight(), 54.2);
  game.openDoors();
  const added = game.toggleTestWeight();
  assert.equal(added.delta, 20);
  assert.equal(game.rawWeight(), 74.2);
  const removed = game.toggleTestWeight();
  assert.equal(removed.delta, -20);
  assert.equal(game.rawWeight(), 54.2);
  assert.equal(game.flags.testCompleted, true);
});

test('분동 검사 없이도 층을 자유롭게 운행할 수 있다', () => {
  const game = started();
  const result = game.beginTravel(3);
  assert.equal(result.ok, true);
  game.arrive(3);
  assert.equal(game.floor, 3);
});

test('8층 개문 후 54.2kg이 명시적인 변화량과 함께 이탈한다', () => {
  const game = started();
  const result = sendEntityToEight(game);
  assert.equal(result.event, 'first-alight');
  assert.equal(result.delta, -GHOST_WEIGHT);
  assert.equal(game.rawWeight(), 0);
  assert.equal(game.entityFloor, 8);
  assert.equal(game.hallCall, 8);
});

test('같은 층 재개문 시 54.2kg이 탑승하고 다음 카 호출이 생긴다', () => {
  const game = started();
  sendEntityToEight(game);
  game.closeDoors();
  const result = game.openDoors();
  assert.equal(result.event, 'first-reboard');
  assert.equal(result.delta, GHOST_WEIGHT);
  assert.equal(game.activeCarCall, 11);
});

test('점검 운전은 처음부터 가능하며 탑승 하중도 별도 증거가 된다', () => {
  const game = started();
  assert.equal(game.setMode('inspection').ok, true);
  const result = game.inspectConnector();
  assert.equal(result.event, 'inspection-with-load');
  assert.equal(game.flags.inspectedWithLoad, true);
});

test('54.2kg을 탑승시킨 채 즉시 보정하면 hidden-load 엔딩이 된다', () => {
  const game = started();
  const result = game.calibrate();
  assert.equal(result.endingType, 'hidden-load');
  assert.equal(game.baseline, 54.2);
  assert.equal(game.passengerWeight(), 0);
});

test('54.2kg이 내린 실제 0kg에서 보정하면 true-zero 엔딩이 된다', () => {
  const game = started();
  sendEntityToEight(game);
  game.closeDoors();
  const result = game.calibrate();
  assert.equal(result.endingType, 'true-zero');
  assert.equal(game.baseline, 0);
  assert.equal(game.entityFloor, 8);
});

test('차 밖의 54.2kg이 있는 층을 호출 차단하여 격리할 수 있다', () => {
  const game = started();
  sendEntityToEleven(game);
  const result = game.isolateHallCall();
  assert.equal(result.event, 'isolated');
  assert.equal(result.floor, 11);
  assert.equal(game.endingType, 'isolated');
});

test('폐문 정차 상태에서는 조사 단계와 무관하게 운행 중지를 선택할 수 있다', () => {
  const game = started();
  const result = game.shutDown();
  assert.equal(result.event, 'shutdown');
  assert.equal(game.endingType, 'shutdown');
});

test('개문 또는 점검 운전 중에는 정상 카 운행을 시작할 수 없다', () => {
  const game = started();
  game.openDoors();
  assert.equal(game.beginTravel(8).ok, false);
  game.closeDoors();
  game.setMode('inspection');
  assert.equal(game.beginTravel(8).ok, false);
});
