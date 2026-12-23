const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long' });

export function openOldGame() {
  window.location.href = new URL('../../../mae/', import.meta.url).href;
}

export function profileCard(profile, label, fromMain = false) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'profile-card';
  const name = document.createElement('strong');
  name.textContent = profile.name;
  const lastPlayed = document.createElement('span');
  const playedAt = new Date(profile.lastPlayedAt);
  if (Number.isFinite(playedAt.getTime())) lastPlayed.textContent = `さいごに遊んだ日 ${dateFormat.format(playedAt)}`;
  const action = document.createElement('span');
  action.textContent = label;
  card.append(name, lastPlayed);
  if (fromMain) {
    const origin = document.createElement('span');
    origin.textContent = 'まえの まちから';
    card.append(origin);
  }
  card.append(action);
  return card;
}

export function showTownChoice(panel, { main, own, onMain, onOwn, onBack }) {
  panel.innerHTML = `
    <h1>どちらの まちで あそぶ？</h1>
    <div class="profile-cards"></div>
    <button type="button">もどる</button>`;
  const cards = panel.querySelector('.profile-cards');
  const back = panel.querySelector('button');
  for (const [name, { lastPlayedAt, level }, choose] of [
    ['まえの まち', main, onMain],
    ['中に入る まち', own, onOwn],
  ]) {
    const card = profileCard({ name, lastPlayedAt }, `レベル${level}`);
    card.addEventListener('click', choose);
    cards.append(card);
  }
  back.addEventListener('click', onBack);
  back.focus();
}

export function showCopyFailure(panel, { reason, onSmallTown, onBack }) {
  const messages = {
    full: 'この たんまつは いっぱいで、まちを うつせないよ。まえの まちは ぶじだよ',
    old: 'ふるい まちだから、ここでは あそべないよ。まえの ゲームで あそんでね',
    broken: 'この まちは よめなかったよ',
    limit: 'この ゲームでは 6人まで あそべるよ',
    missing: 'この まちが 見つからなかったよ',
  };
  panel.innerHTML = `
    <h1>まちを うつせなかったよ</h1>
    <p class="form-message" role="status"></p>
    <button type="button" class="primary">まえの ゲームで あそぶ</button>
    <button type="button">もどる</button>`;
  panel.querySelector('p').textContent = messages[reason];
  const [oldGame, back] = panel.querySelectorAll('button');
  oldGame.addEventListener('click', openOldGame);
  back.addEventListener('click', onBack);
  if (reason === 'full' && onSmallTown) {
    const smallTown = document.createElement('button');
    smallTown.type = 'button';
    smallTown.textContent = '小さな まちで あそぶ';
    smallTown.addEventListener('click', onSmallTown);
    back.before(smallTown);
  }
  oldGame.focus();
}
