import { REPLIES } from '../notes/notebook.js';
import { appendRuby, plainRuby } from '../quiz/ruby.js';
import { metricNames } from './economy.js';

export function comparisonArticle(record, value, buildingName) {
  const names = record.kinds.map(buildingName).join('と ');
  const metric = metricNames[record.metric];
  if (record.status === 'better') {
    return {
      title: 'まちが よく なったよ！',
      text: `${names}を たてたら、${metric}が ${record.before} → ${record.after} に なったよ！`,
    };
  }
  const current = Number.isFinite(value) ? `${metric}は 今 ${value}。` : '';
  return {
    title: `${names}を たてたよ`,
    text: `${current}ほかの {対策|たいさく}も いっしょに すると、もっと よく なるかも`,
  };
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) appendRuby(node, text);
  return node;
}

function showPictures(container, article) {
  const pictures = article.status === 'try'
    ? [['まえ', article.beforePicture]]
    : [['まえ', article.beforePicture], ['あと', article.afterPicture]];
  const row = element('div');
  row.className = 'news-pictures';
  for (const [label, picture] of pictures) {
    if (!picture) continue;
    const figure = element('figure');
    const image = element('img');
    image.src = picture;
    image.alt = plainRuby(`${label}の まち`);
    image.width = 240;
    image.height = 180;
    figure.append(image, element('figcaption', label));
    row.append(figure);
  }
  if (row.childElementCount) container.append(row);
}

function showReplies(container, article, onReply, focusAfterReply) {
  container.append(element('p', 'こまって いた ことは よく なった？'));
  const reply = REPLIES.find(([id]) => id === article.answer);
  if (reply) {
    const [, emoji, label] = reply;
    container.append(element('p', `${emoji} ${label}`));
    return;
  }

  const choices = element('div');
  choices.className = 'news-replies';
  for (const [answer, emoji, label] of REPLIES) {
    const button = element('button', `${emoji} ${label}`);
    button.type = 'button';
    button.addEventListener('click', () => {
      onReply(article.change, answer);
      const thanks = element('p', 'おしえて くれて ありがとう！');
      thanks.setAttribute('role', 'status');
      choices.replaceChildren(thanks);
      focusAfterReply();
    }, { once: true });
    choices.append(button);
  }
  container.append(choices);
}

export function showNewsletter(dialog, { articles, onSeen, onReply }) {
  dialog.innerHTML = `
    <div class="quest-panel-top">
      <h2 id="news-title"></h2>
      <button type="button" data-news-close>とじる</button>
    </div>
    <div class="news-content"></div>
    <div class="news-navigation">
      <span></span>
      <button type="button" data-news-next>つぎの 記事</button>
    </div>`;
  appendRuby(dialog.querySelector('h2'), '📰 まちの {改善|かいぜん}だより');
  const content = dialog.querySelector('.news-content');
  const navigation = dialog.querySelector('.news-navigation');
  const counter = navigation.querySelector('span');
  const next = navigation.querySelector('button');
  const close = dialog.querySelector('[data-news-close]');
  let page = 0;

  function render() {
    content.replaceChildren();
    const article = articles[page];
    navigation.hidden = !article;
    if (!article) {
      content.append(element('p', 'まだ 記事は ないよ。こまりごとの {対策|たいさく}を たてると、ここに のるよ'));
      return close;
    }

    counter.textContent = `${page + 1}／${articles.length}`;
    next.hidden = page + 1 >= articles.length;
    const title = element('h3', article.title);
    title.tabIndex = -1;
    if (article.attribution) content.append(element('p', `${article.attribution} アイデアで、こう かわったよ！`));
    if (article.yours) content.append(element('p', 'あなたの アイデアだよ！'));
    content.append(title, element('p', article.text));
    if (article.record) showPictures(content, article);
    if (article.change?.ask) showReplies(content, article, onReply, () => (next.hidden ? close : next).focus());
    return title;
  }

  close.addEventListener('click', () => dialog.close());
  next.addEventListener('click', () => {
    if (page + 1 >= articles.length) return;
    page++;
    render().focus();
    onSeen(articles[page]);
  });
  const focus = render();
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  focus.focus();
  if (articles.length) onSeen(articles[0]);
}
