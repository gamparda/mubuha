const test = require('node:test');
const assert = require('node:assert/strict');
const { GameState, GHOST_WEIGHT } = require('../game-core.js');

function preparedState() {
  const game = new GameState();
  game.start();
  game.openDoors();
  game.toggleTestWeight();
  game.toggleTestWeight();
  game.closeDoors();
  return game;
}

test('초기 잔류 하중과 분동의 선형 반응', () => {
  const game = new GameState();
  game.start();
  assert.equal(game.rawWeight(), 54.2);
  game.openDoors();
  assert.equal(game.toggleTestWeight().ok, true);
  assert.equal(game.rawWeight(), 74.2);
  game.toggleTestWeight();
  assert.equal(game.rawWeight(), 54.2);
  assert.equal(game.flags.testCompleted, true);
});

test('8층 개문 후 하중이 내리고 무인 카 호출이 소거된다', () => {
  const game = preparedState();
  game.beginTravel(8);
  game.arrive(8);
  const result = game.openDoors();
  assert.equal(result.event, 'first-alight');
  assert.equal(game.rawWeight(), 0);
  assert.equal(game.entityFloor, 8);
  assert.equal(game.activeCarCall, null);
  assert.equal(game.hallCall, 8);
});

test('같은 층에서 재개문하면 54.2kg이 다시 탑승하고 11층을 호출한다', () => {
  const game = preparedState();
  game.beginTravel(8); game.arrive(8); game.openDoors();
  game.closeDoors();
  const result = game.openDoors();
  assert.equal(result.event, 'first-reboard');
  assert.equal(game.rawWeight(), GHOST_WEIGHT);
  assert.equal(game.activeCarCall, 11);
});

test('점검 운전은 54.2kg을 11층에 내려놓은 뒤에만 완료할 수 있다', () => {
  const game = preparedState();
  game.beginTravel(8); game.arrive(8); game.openDoors(); game.closeDoors(); game.openDoors(); game.closeDoors();
  game.beginTravel(11); game.arrive(11); game.openDoors();
  assert.equal(game.flags.secondAlight, true);
  game.closeDoors();
  assert.equal(game.setMode('inspection').ok, true);
  assert.equal(game.inspectConnector().event, 'inspection-complete');
  assert.equal(game.flags.inspected, true);
});

test('최종 영점 보정은 현상을 없애지 않고 승객값에서 제외한다', () => {
  const game = preparedState();
  game.beginTravel(8); game.arrive(8); game.openDoors(); game.closeDoors(); game.openDoors(); game.closeDoors();
  game.beginTravel(11); game.arrive(11); game.openDoors(); game.closeDoors();
  game.setMode('inspection'); game.inspectConnector(); game.setMode('normal');
  game.openDoors(); game.closeDoors();
  const result = game.calibrate();
  assert.equal(result.event, 'calibrated');
  assert.equal(game.rawWeight(), 54.2);
  assert.equal(game.passengerWeight(), 0);
  assert.equal(game.baseline, 54.2);
});

test('문이 열렸거나 점검 운전이면 정상 카 운행을 시작할 수 없다', () => {
  const game = preparedState();
  game.openDoors();
  assert.equal(game.beginTravel(8).ok, false);
  game.closeDoors();
  game.flags.secondAlight = true;
  game.setMode('inspection');
  assert.equal(game.beginTravel(8).ok, false);
});
