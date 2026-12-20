import { isEasyKanji } from './kanji.js';

const han = /\p{Script=Han}/u;
const nonKana = /[^\p{Script=Hiragana}\p{Script=Katakana}ー]/u;
const ruby = /^\{([^{}|]+)\|([^{}|]+)\}$/u;

function* rubyParts(text) {
  let start = 0;
  for (const match of text.matchAll(/\{[^{}]*\}|[{}|]/gu)) {
    if (start < match.index) yield { text: text.slice(start, match.index) };
    const markup = match[0];
    const fields = ruby.exec(markup);
    yield fields ? { text: fields[1], reading: fields[2] } : { text: markup, malformed: true };
    start = match.index + markup.length;
  }
  if (start < text.length) yield { text: text.slice(start) };
}

export function parseRuby(text) {
  const parts = [];
  for (const { text: partText, reading } of rubyParts(text)) {
    const previous = parts.at(-1);
    if (reading !== undefined) parts.push({ text: partText, reading });
    else if (previous && previous.reading === undefined) previous.text += partText;
    else parts.push({ text: partText });
  }
  return parts;
}

export function plainRuby(text) {
  return parseRuby(text).map(part => part.reading ?? part.text).join('');
}

export function appendRuby(element, text) {
  for (const part of parseRuby(text)) {
    if (part.reading === undefined) {
      element.append(part.text);
    } else {
      const ruby = document.createElement('ruby');
      const rt = document.createElement('rt');
      ruby.textContent = part.text;
      rt.textContent = part.reading;
      ruby.append(rt);
      element.append(ruby);
    }
  }
}

export function rubyProblems(text, noRuby = []) {
  const problems = [];
  const exempt = new Set(noRuby.join(''));
  for (const part of rubyParts(text)) {
    const difficult = [...part.text].filter(char => han.test(char) && !isEasyKanji(char));
    if (part.malformed) {
      problems.push(`ふりがなの形が不正です（${part.text}）`);
    } else if (part.reading !== undefined) {
      if (difficult.length === 0) problems.push(`ふりがなが不要です（${part.text}）`);
      if (nonKana.test(part.reading.normalize('NFC'))) {
        problems.push(`読みはひらがな・カタカナで書いてください（${part.reading}）`);
      }
    } else {
      for (const char of new Set(difficult)) {
        if (!exempt.has(char)) problems.push(`ふりがながありません（${char}）`);
      }
    }
  }
  return problems;
}
