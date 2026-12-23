export function createLater(save, {
  wait = 1000, most = 3000, setTimer = setTimeout, clearTimer = clearTimeout, now = () => performance.now(),
} = {}) {
  let first;
  let timer;

  function flush() {
    if (first === undefined) return false;
    clearTimer(timer);
    first = undefined;
    save();
    return true;
  }

  function soon() {
    const time = now();
    if (first === undefined) first = time;
    else clearTimer(timer);
    const delay = Math.min(wait, first + most - time);
    if (delay <= 0) flush();
    else timer = setTimer(flush, delay);
  }

  return { soon, flush };
}
