import { confirmChange } from './profiles.js';

export function showCopyTown(panel, { entries, onCopy, onSmallTown, onBack }) {
  function copy(id) {
    const result = onCopy(id);
    if (result.ok) {
      onBack();
      const status = document.createElement('p');
      status.className = 'form-message';
      status.setAttribute('role', 'status');
      status.textContent = 'うつしたよ';
      panel.querySelector('h1').after(status);
      return;
    }
    if (result.reason === 'full') {
      render('この まちは ほぞんできないよ。いれものが いっぱいだよ', true);
    } else {
      render(result.reason === 'limit' ? '6人まで だよ' : 'この まちは うつせないよ');
    }
  }

  function render(message = '', full = false) {
    panel.innerHTML = `
      <h1>ゲームの 今の まちを うつす</h1>
      <p>うつした まちで 何を しても、ゲームの まちは かわらないよ</p>
      <div class="profile-cards"></div>
      <p class="form-message" role="status"></p>
      <button type="button" class="primary" hidden>小さな まちで あそぶ</button>
      <button type="button">もどる</button>`;
    const cards = panel.querySelector('.profile-cards');
    const [smallTown, back] = panel.querySelectorAll('button');
    const status = panel.querySelector('[role="status"]');
    status.textContent = message;
    smallTown.hidden = !full;
    smallTown.addEventListener('click', onSmallTown);
    back.addEventListener('click', onBack);
    for (const { id, name, level, copied } of entries) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'profile-card';
      const label = document.createElement('strong');
      label.textContent = name;
      const rank = document.createElement('span');
      rank.textContent = `レベル${level ?? '？'}`;
      card.append(label, rank);
      if (copied) {
        const action = document.createElement('span');
        action.textContent = 'もういちど うつす';
        card.append(action);
      }
      card.addEventListener('click', () => {
        if (copied) {
          confirmChange(panel, '前に うつした まちは きえて、ゲームの 今の まちに なるよ', 'うつす',
            () => copy(id), () => render());
        } else copy(id);
      });
      cards.append(card);
    }
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'screen-notice';
      empty.textContent = 'ここには ゲームの まちが 見つからないよ。ゲームの メニューで「バックアップをとる」をおしてね。それから、ここで「あたらしくつくる」をして、メニューの「バックアップからもどす」で よみこんでね';
      cards.replaceWith(empty);
    }
    (full ? smallTown : cards.firstElementChild ?? back).focus();
  }

  render();
}
