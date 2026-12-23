import { aheadSpot, checkPlace, frontCells, hitSpot, inReach, nearbySpots, overlapsPeople } from '../inside/place.js';
import { roadLine } from '../inside/road-line.js';
import { decideAction, needsQuiz } from '../play/actions.js';
import { plainRuby } from '../quiz/ruby.js';
import { footprint, structureBlocks } from '../world/structures.js';
import { recentTools } from './build-bar.js';

const singleBlocks = new Set(['grass', 'road', 'water']);
const emptyData = {};
const tooFar = 'もうすこし 近づいてね';
const tooNear = 'すこし はなれてね';
const noPlace = 'あいている上の面をえらんでね';
const cannotBuildNow = 'ここには たてられなくなったよ';
const cellKey = ({ x, y, z }) => `${x},${y},${z}`;
const spotKey = spot => `${cellKey(spot)}:${spot.turns}`;
const samePosition = (a, b) => a && b && a.x === b.x && a.y === b.y && a.z === b.z;
const roadBlocks = cells => cells.map(cell => ({ ...cell, kind: 'road' }));

function overlapProblem(blocks, people, turns) {
  const overlap = overlapsPeople(blocks, people, turns);
  if (overlap === 'self') return 'じぶんが 立って いるよ。すこし はなれてね';
  if (overlap === 'resident') return '人が 立って いるよ。ほかの ところに してね';
  return null;
}

export function createBuild({
  world, buildings, view, play, bar, notices, getEasy, getUnlocked, getLevel, getData, getConnection,
  changed, blocked, canBuild, placeBuilding, quizBeforeBuilding, eraseBuilding, leavingNames,
  onWalkTap = () => 'walk', onToolChange = () => {},
}) {
  let mode = 'walk';
  let tool;
  let recent = ['road', 'house', 'tree', 'sawmill'];
  let spot, pinned;
  let preview, previewKey, placement, candidates, forward;
  let lastShape, shapeKey;
  let line, from, to, route;
  let doomed, eraseHit, eraseVersion;
  let attempt;
  let people = [], sampledPeople = [];
  let sampleAt = -Infinity;
  let frameAt = -Infinity;
  let yaw = play.spot?.yaw ?? 0;
  let barKey, barUnlocked;

  function show(reason = preview?.reason) {
    const unlocked = getUnlocked();
    const level = getLevel();
    const canPlace = mode === 'build' && Boolean(preview?.ok);
    const lineReady = Boolean(to && route?.cells.length);
    const key = JSON.stringify([mode, tool, level, reason, canPlace, line, lineReady, doomed?.id, doomed?.leaving, recent]);
    if (key === barKey && unlocked === barUnlocked) return;
    barKey = key;
    barUnlocked = unlocked;
    bar.show({ mode, tool, unlocked, level, recent, reason, canPlace, line, lineReady, doomed });
  }

  function ghost(next, key) {
    if (key === previewKey) return;
    preview = next;
    previewKey = key;
    view.setGhost(next && { blocks: next.blocks, cells: next.cells, front: next.front, ok: next.ok });
  }

  function clearDoomed() {
    if (doomed) view.setDoomed(null);
    doomed = eraseHit = undefined;
  }

  function clearLine() {
    from = to = route = undefined;
    ghost(null, undefined);
  }

  function setMode(next, kind) {
    mode = next;
    tool = kind;
    spot = forward = attempt = placement = candidates = undefined;
    pinned = line = false;
    clearLine();
    clearDoomed();
    onToolChange(tool);
    if (mode === 'build') {
      samplePeople();
      sampleAt = frameAt;
      refreshBuilding();
    }
    show();
  }

  function selectTool(kind) {
    const unlocked = getUnlocked();
    if (!unlocked.has(kind) || kind === 'dig' || kind === 'erase') return;
    recent = recentTools(recent, kind, unlocked);
    setMode(singleBlocks.has(kind) ? 'block' : 'build', kind);
    // 見えている所に置けないときは、置ける所のほうを向く。
    if (mode === 'build' && getEasy() && !preview.ok) {
      const [near] = search(spot.turns);
      if (near) faceSpot(near.spot);
    }
  }

  function withPlayer(residents, player = play.player) {
    return [{ ...player, self: true }, ...residents];
  }

  function options(residents, player = play.player) {
    return { world, buildings, data: getData() ?? emptyData, kind: tool, player, people: withPlayer(residents, player) };
  }

  function samplePeople() {
    const nearby = people.filter(person => inReach(play.player, { ...person, y: person.y + 1 }));
    if (nearby.length !== sampledPeople.length || nearby.some((person, index) =>
      person.id !== sampledPeople[index].id || !samePosition(person, sampledPeople[index]))) sampledPeople = nearby;
  }

  function search(turns, force = false) {
    const args = options(sampledPeople);
    if (!candidates || candidates.version !== world.version || candidates.data !== args.data
      || candidates.turns !== turns || candidates.people !== sampledPeople
      || (force && !samePosition(candidates.player, args.player))) {
      candidates = { version: world.version, data: args.data, turns, people: sampledPeople, player: args.player,
        spots: nearbySpots({ ...args, turns }).map(spot => ({ spot, blocks: geometry(spot).blocks })) };
    }
    return candidates.spots;
  }

  function geometry(at) {
    const action = { ...at, kind: tool };
    const blocks = structureBlocks(tool, at.x, at.y, at.z, at.turns).map(block => ({ ...block, turns: at.turns }));
    return { action, blocks, cells: footprint(action), front: frontCells(action) };
  }

  function reachProblem(at, player, blocks, minimum = false) {
    if (blocks.some(block => !inReach(player, { ...block, y: at.y }))) return tooFar;
    if (minimum && blocks.some(block => Math.max(Math.abs(block.x - player.x), Math.abs(block.z - player.z)) < 2)) {
      return tooNear;
    }
    return null;
  }

  function problem(shape, args) {
    return reachProblem(shape.action, args.player, shape.blocks)
      ?? checkPlace({ ...args, ...shape.action });
  }

  function refreshBuilding() {
    const { player } = play;
    if (pinned && !attempt && !inReach(player, spot)) pinned = false;
    if (!pinned) {
      if (!forward || !samePosition(forward.player, player) || forward.yaw !== yaw || forward.version !== world.version) {
        forward = { player, yaw, version: world.version, spot: aheadSpot({ world, player, yaw, kind: tool }) };
      }
      const ahead = forward.spot;
      const candidate = getEasy() && search(ahead.turns).find(({ spot, blocks }) =>
        !reachProblem(spot, player, blocks, true) && inView(blocks));
      spot = candidate?.spot ?? ahead;
    }
    const data = getData() ?? emptyData;
    const key = spotKey(spot);
    const shape = shapeAt(spot);
    const range = reachProblem(spot, player, shape.blocks);
    if (!placement || placement.key !== key || placement.version !== world.version || placement.data !== data) {
      const reason = checkPlace({ world, buildings, data, people: [], ...shape.action });
      placement = { key, version: world.version, data, reason };
    }
    if (placement.people === sampledPeople && placement.range === range && samePosition(placement.player, player)) return;
    Object.assign(placement, { people: sampledPeople, range, player });
    const reason = range ?? placement.reason ?? overlapProblem(shape.blocks, withPlayer(sampledPeople), spot.turns);
    ghost({ ...shape, reason, ok: !reason }, `building:${key}:${world.version}:${reason}`);
  }

  function middle(blocks) {
    const mean = axis => blocks.reduce((sum, block) => sum + block[axis], 0) / blocks.length;
    return { x: mean('x'), y: mean('y'), z: mean('z') };
  }

  function inView(blocks) {
    const { x, y, z } = middle(blocks);
    return view.inView(x, y, z);
  }

  function faceSpot(at) {
    const { blocks } = shapeAt(at);
    if (!inView(blocks)) play.face(middle(blocks));
  }

  function shapeAt(at) {
    const key = `${tool}:${spotKey(at)}`;
    if (key !== shapeKey) {
      shapeKey = key;
      lastShape = geometry(at);
    }
    return lastShape;
  }

  function pin(at) {
    attempt = undefined;
    spot = at;
    pinned = true;
    refreshBuilding();
    show();
  }

  function next() {
    if (mode !== 'build') return;
    const spots = search(spot.turns, true);
    if (!spots.length) {
      const reason = problem(shapeAt(spot), options(people));
      blocked(`この 近くには おける ところが ないよ${reason ? `。${reason}` : ''}`);
      return;
    }
    const index = spots.findIndex(candidate => samePosition(candidate.spot, spot));
    pin(spots[(index + 1) % spots.length].spot);
    faceSpot(spot);
  }

  function turn() {
    if (mode === 'build') pin({ ...spot, turns: (spot.turns + 1) % 4 });
  }

  function putAndCheckConnection(put) {
    const before = getConnection();
    if (!put()) return false;
    if ([...getConnection()].some(id => !before.has(id))) notices.show('つながったよ！');
    return true;
  }

  function buildAtSpot() {
    if (attempt) return;
    const shape = shapeAt(spot);
    const { action } = shape;
    const reason = problem(shape, options(people));
    if (reason) return blocked(reason);
    if (!canBuild(action)) return;
    const current = {};
    const active = () => attempt === current;
    const close = () => { if (active()) attempt = undefined; };
    function put(afterQuiz) {
      if (!active()) return;
      close();
      if (afterQuiz) {
        if (problem(shape, options(people))) return blocked(cannotBuildNow);
        if (!canBuild(action, cannotBuildNow)) return;
      }
      if (putAndCheckConnection(() => placeBuilding(action, cannotBuildNow))) setMode('walk');
    }
    attempt = current;
    if (needsQuiz(tool)) {
      pinned = true;
      void quizBeforeBuilding(action, { active, solved: () => put(true), close });
    } else put(false);
  }

  function outOfReach() {
    if (getEasy()) return 'walk';
    blocked(tooFar);
    return 'done';
  }

  function roadSpot(hit) {
    const kind = world.get(hit.x, hit.y, hit.z)?.kind;
    if (kind === 'road') return { x: hit.x, y: hit.y, z: hit.z };
    const at = hitSpot(world, hit);
    if (at.y === 0 && world.get(at.x, 0, at.z)?.kind === 'water') at.y = 1;
    return at;
  }

  function refreshLine() {
    route = roadLine(world, from, to ?? from);
    const cells = to ? route.cells : [from];
    const reason = route.reached ? null : 'ここまで しけるよ';
    const blocks = roadBlocks(cells).map(block => ({ ...block, turns: 0 }));
    ghost({ blocks, cells, front: [], ok: Boolean(route.cells.length || route.reached), reason }, lineKey());
  }

  const lineKey = () => `road:${cellKey(from)}:${to ? cellKey(to) : ''}:${world.version}`;

  function lineTap(at) {
    if (from) to = at;
    else from = at;
    refreshLine();
    show();
    if (to && !route.reached) notices.show('ここまで しけるよ');
  }

  function lay() {
    if (!to) return;
    refreshLine();
    if (!inReach(play.player, to)) return blocked(tooFar);
    if (!route.cells.length) return blocked(preview.reason ?? noPlace);
    const blocks = roadBlocks(route.cells);
    from = route.cells.at(-1);
    to = undefined;
    putAndCheckConnection(() => {
      for (const block of blocks) world.set(block);
      changed(blocks, 'in', 'place');
      return true;
    });
    refreshLine();
    show();
  }

  function blockAt(action) {
    const { x, y, z, kind } = action;
    const block = { x, y, z, kind };
    const reason = overlapProblem([block], withPlayer(people));
    if (reason) return blocked(reason);
    const put = () => {
      world.set(block);
      changed([block], 'in', 'place');
      return true;
    };
    if (kind === 'road') putAndCheckConnection(put);
    else put();
  }

  function selectDoomed(hit) {
    const building = buildings.at(hit.x, hit.y, hit.z);
    const { id, kind, x, y, z, turns } = building;
    eraseHit = hit;
    eraseVersion = world.version;
    doomed = { id, leaving: leavingNames?.(id) };
    view.setDoomed(structureBlocks(kind, x, y, z, turns, { id }).map(block => ({ ...block, turns })));
    show();
  }

  function erase() {
    if (!doomed) return;
    if (!inReach(play.player, eraseHit)) return blocked(tooFar);
    if (buildings.list().some(({ id }) => id === doomed.id)) eraseBuilding(doomed.id);
    clearDoomed();
    show();
  }

  function tap(x, y) {
    if (mode === 'walk') return onWalkTap(x, y);
    const hit = view.pick(x, y);
    if (!hit) return 'done';
    if (!inReach(play.player, hit)) return outOfReach();
    if (mode === 'build') {
      const at = { ...hitSpot(world, hit), turns: spot.turns };
      const shape = shapeAt(at);
      const range = reachProblem(at, play.player, shape.blocks, true);
      if (range === tooFar) return outOfReach();
      if (range) blocked(problem(shape, options(people)) ?? range);
      else pin(at);
    } else if (line) {
      const at = roadSpot(hit);
      if (!inReach(play.player, at)) return outOfReach();
      lineTap(at);
    } else {
      const action = decideAction({ tool: mode === 'erase' ? 'erase' : tool, hit, world, buildings });
      if (action.type === 'placeBlock') {
        if (!inReach(play.player, action)) return outOfReach();
        blockAt(action);
      } else if (action.type === 'eraseBuilding') selectDoomed(hit);
      else if (action.type === 'eraseBlock' || action.type === 'eraseFloor') {
        clearDoomed();
        const block = action.type === 'eraseBlock' ? world.remove(action.x, action.y, action.z)
          : world.eraseFloor(action.x, action.z);
        changed([block], 'out', 'erase');
        show();
      }
    }
    return 'done';
  }

  function update({ yaw: angle, people: residents, now }) {
    yaw = angle;
    people = residents;
    frameAt = now;
    if (mode === 'build') {
      if (now - sampleAt >= 250) {
        sampleAt = now;
        samplePeople();
        if (candidates && !samePosition(candidates.player, play.player)) candidates = undefined;
      }
      refreshBuilding();
    }
    if (from && previewKey !== lineKey()) refreshLine();
    if (doomed && eraseVersion !== world.version) {
      eraseVersion = world.version;
      if (!buildings.list().some(({ id }) => id === doomed.id)) clearDoomed();
    }
    show();
  }

  return {
    get tool() { return tool; },
    selectTool, tap, update, next, turn, erase,
    setMode,
    cancel: () => setMode('walk'),
    place: () => { if (mode === 'build') buildAtSpot(); else if (line) lay(); },
    toggleLine() {
      if (tool !== 'road') return;
      line = !line;
      clearLine();
      show();
    },
  };
}
