import { glass } from './glass.js';
import { portal } from './portal.js';

const $ = id => document.getElementById(id);
const ROUNDS = { all: 'Mixed', hr: 'HR', technical: 'Technical', coding: 'Coding', system_design: 'System design', behavioral: 'Behavioral' };
let status, company, questions, index, records, followUp, busy, report;

glass($('bg'), 'background', Math.min(devicePixelRatio, 1) * (matchMedia('(pointer: coarse)').matches ? .55 : .7));
glass(document.querySelector('.mark'), 'logo', Math.min(devicePixelRatio, 2));
glass($('logo'), 'logo', Math.min(devicePixelRatio, 1.5));

// Question ids already asked in this browser, oldest first.
function seenIds() {
  try { const list = JSON.parse(localStorage.getItem('seen')); return Array.isArray(list) ? list : []; } catch { return []; }
}

async function api(path, body) {
  const headers = { 'X-Access-Code': encodeURIComponent($('code').value.trim()) };
  const response = await fetch(path, body
    ? { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

// all text goes in through textContent, never as HTML
const el = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text, className: className || '' });

function chips(box, name, options, checked) {
  box.replaceChildren(...options.map(([value, label]) => {
    const wrap = el('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name, value, checked: value === checked });
    wrap.append(input, el('span', label));
    return wrap;
  }));
}

const picked = name => document.querySelector(`input[name=${name}]:checked`).value;

function showRounds() {
  const types = status.companies[picked('company')];
  chips($('rounds'), 'round', Object.entries(ROUNDS).filter(([key]) => key === 'all' || types[key]), 'all');
}

function show(id) {
  for (const section of ['setup', 'stage', 'review']) $(section).hidden = section !== id;
  scrollTo(0, 0);
}

// voice
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;

function stopVoice() {
  speechSynthesis?.cancel();
  if (recognition) {
    recognition.onresult = recognition.onerror = recognition.onend = null; // a discarded session stays silent
    recognition.abort();
  }
  micOff();
}

function micOff() {
  recognition = null;
  $('mic').setAttribute('aria-pressed', 'false');
  $('mic').textContent = 'Use microphone';
}

function say(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.rate = .85;
  words.voice = clearestVoice();
  if (words.voice) words.lang = words.voice.lang;
  speechSynthesis.speak(words);
}

// "Natural" voices (Edge) sound best, then Google's (Chrome); otherwise the browser's own default
function clearestVoice() {
  const english = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
  return [/natural/i, /google/i, /zira|aria|jenny/i].map(name => english.find(v => name.test(v.name))).find(Boolean) || null;
}

$('mic').hidden = !Recognition;
$('hear').hidden = !window.speechSynthesis;
$('hear').onclick = () => say($('question').textContent);
// Phones end a session after each phrase (and Android repeats words in continuous mode), and desktop
// browsers end it after a silence. So each session is restarted until the person presses Stop.
const onPhone = /Android|iPhone|iPad/i.test(navigator.userAgent);
const english = [navigator.language, 'en-IN'].find(lang => lang.startsWith('en')); // the interview is in English

const MIC_PROBLEMS = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser, or type your answer.',
  'service-not-allowed': 'This browser will not do speech recognition. Use Chrome, Edge or Safari, or type your answer.',
  'no-speech': 'Nothing was heard. Press Use microphone and speak again.',
  'audio-capture': 'No microphone was found. Plug one in, or type your answer.',
  'language-not-supported': 'This browser cannot recognise English speech. Type your answer.',
  network: 'Speech recognition could not connect. Use Chrome or Edge with internet access, or type your answer.',
};

function listen(silences) {
  const session = new Recognition();
  const before = $('answer').value.trim();
  let problem = '', heard = false, stopped = false;
  session.continuous = !onPhone;
  session.interimResults = true; // words show up while they are being spoken
  session.lang = english;
  session.onresult = event => {
    const results = [...event.results];
    // a phone's later results repeat the earlier words, so only the last one counts there
    const said = (onPhone ? results.slice(-1) : results).map(r => r[0].transcript.trim()).join(' ');
    heard = true;
    $('answer').value = `${before} ${said}`.trim().slice(0, 6000);
    $('notice').textContent = '';
    countWords();
  };
  session.onerror = event => { problem = event.error; };
  session.onend = () => {
    const quiet = heard ? 0 : silences + 1;
    if (!stopped && (!problem || problem === 'no-speech') && quiet < 4) return listen(quiet);
    if (problem || quiet >= 4) $('notice').textContent = MIC_PROBLEMS[problem || 'no-speech'] || `The microphone stopped (${problem}). You can type instead.`;
    micOff();
  };
  session.stopListening = () => { stopped = true; session.stop(); }; // stop() still delivers the last words
  recognition = session;
  try {
    session.start();
  } catch {
    $('notice').textContent = 'The microphone could not start. Press Use microphone again.';
    return micOff();
  }
  $('mic').setAttribute('aria-pressed', 'true');
  $('mic').textContent = 'Stop microphone';
}

$('mic').onclick = () => {
  if (recognition) return recognition.stopListening();
  speechSynthesis?.cancel();
  $('notice').textContent = '';
  listen(0);
};

function countWords() {
  const n = $('answer').value.split(/\s+/).filter(Boolean).length;
  $('words').textContent = `${n} ${n === 1 ? 'word' : 'words'}`;
}

$('answer').oninput = () => {
  if (recognition) stopVoice(); // typing takes over, so speech cannot overwrite it
  countWords();
};
$('answer').onkeydown = event => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !$('send').disabled) $('send').click();
};

function setBusy(on, label = 'Submit answer') {
  busy = on;
  $('send').classList.toggle('loading', on);
  $('send').disabled = $('quit').disabled = on;
  $('send').textContent = label;
}

async function ask() {
  const q = questions[index];
  followUp = null;
  stopVoice();
  $('progress').replaceChildren(...questions.map((_, i) => el('li', '', i < index ? 'done' : i === index ? 'now' : '')));
  $('progress').setAttribute('aria-label', `Question ${index + 1} of ${questions.length}`);
  $('kind').textContent = `${company}, ${ROUNDS[q.category].replace('HR', 'HR round')}`;
  $('question').textContent = q.question;
  $('statement').textContent = '';
  $('notice').textContent = '';
  $('answer').value = '';
  countWords();
  $('question').focus();
  if ($('speak').checked) say(q.question);
  if (q.category !== 'coding') return;
  if (!status.ai) { $('statement').textContent = 'Explain your approach, then write the code or pseudocode.'; return; }
  setBusy(true, 'Writing the problem');
  try {
    $('statement').textContent = (await api('/api/statement', { id: q.id })).text;
  } catch (error) {
    $('notice').textContent = `${error.message} Answer from the title.`;
  }
  setBusy(false);
}

// the answered card cracks, then breaks outward from the Submit button while the next one rises behind it.
// Only transform and opacity are animated: no blur or shadow filters, so phones keep up.
function shatter() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 600;
  const card = document.querySelector('#stage .slab');
  const box = card.getBoundingClientRect(), from = $('send').getBoundingClientRect();
  const originX = from.left + from.width / 2 - box.left, originY = from.top + from.height / 2 - box.top;
  // a net with its inner corners knocked off centre, each cell split into two shards; coarser on phones
  const cols = phone ? 2 : 3, rows = 3;
  const nudge = (i, count) => (i % count ? (Math.random() - .5) * (.6 / count) : 0);
  const net = Array.from({ length: rows + 1 }, (_, y) => Array.from({ length: cols + 1 }, (_, x) =>
    [(x / cols + nudge(x, cols)) * 100, (y / rows + nudge(y, rows)) * 100]));
  const shards = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const a = net[y][x], b = net[y][x + 1], c = net[y + 1][x + 1], d = net[y + 1][x];
    shards.push(...(Math.random() < .5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]));
  }
  const layer = el('div', '', 'shards'); // built off screen, added once
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  const moves = [];
  const CRACK = 130; // every piece holds still this long with its edges lit: the crack
  for (const points of shards) {
    const piece = card.cloneNode(true);
    piece.querySelector('textarea').value = $('answer').value;
    piece.style.clipPath = `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(',')})`;
    const shard = el('div', '', 'shard');
    Object.assign(shard.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    const midX = points.reduce((sum, p) => sum + p[0], 0) / 300 * box.width;
    const midY = points.reduce((sum, p) => sum + p[1], 0) / 300 * box.height;
    shard.style.transformOrigin = `${midX}px ${midY}px`;
    shard.append(piece);
    shard.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${points.join(' ')}"/></svg>`);
    layer.append(shard);
    const dx = midX - originX, dy = midY - originY, far = Math.hypot(dx, dy) || 1;
    const push = (phone ? 70 : 100) + Math.random() * 180, turn = () => (Math.random() - .5) * 190;
    const at = (part, fall, z) => `perspective(900px) translate3d(${dx / far * push * part}px, ${dy / far * push * part + fall}px, ${z}px)`;
    moves.push([shard, [
      { transform: `${at(0, 0, 0)} rotateX(0deg) rotateY(0deg) rotate(0deg)`, opacity: 1 },
      { transform: `${at(.5, -20, 80)} rotateX(${turn() / 3}deg) rotateY(${turn() / 3}deg) rotate(${turn() / 12}deg)`, opacity: 1, offset: .3 },
      { transform: `${at(1.2, 340, 150)} rotateX(${turn()}deg) rotateY(${turn()}deg) rotate(${turn() / 3}deg)`, opacity: 0 },
    ], { duration: 900, delay: CRACK + far / 10, easing: 'cubic-bezier(.25, .1, .6, 1)', fill: 'both' }]);
  }
  for (let i = 0; i < (phone ? 14 : 30); i++) { // glints thrown from the point of impact
    const glint = el('i', '', 'glint');
    glint.style.left = `${box.left + originX}px`;
    glint.style.top = `${box.top + originY}px`;
    layer.append(glint);
    const angle = Math.random() * Math.PI * 2, far = 60 + Math.random() * (phone ? 160 : 300);
    moves.push([glint, [
      { transform: 'translate(0, 0) scale(1.4) rotate(45deg)', opacity: 1 },
      { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far + 120}px) scale(0) rotate(225deg)`, opacity: 0 },
    ], { duration: 500 + Math.random() * 400, delay: CRACK, easing: 'cubic-bezier(.15, .6, .4, 1)', fill: 'both' }]);
  }
  document.body.append(layer);
  const done = moves.map(([node, frames, timing]) => node.animate(frames, timing).finished);
  Promise.allSettled(done).then(() => layer.remove());
  card.animate([{ opacity: 0, transform: 'scale(.9) translateY(18px)' }, { opacity: 1, transform: 'none' }],
    { duration: 600, delay: CRACK + 260, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
}

$('send').onclick = async () => {
  if (busy) return;
  stopVoice();
  const q = questions[index], answer = $('answer').value.trim();
  if (!answer && !confirm('Submit an empty answer?')) return;
  const record = followUp ? records.at(-1) : { question: q.question, category: q.category, keyPoints: q.keyPoints, scored: q.scored, answer, grade: null };
  if (followUp) record.followUpAnswer = answer;
  if (status.ai && q.scored) {
    setBusy(true, 'Scoring');
    try {
      const result = await api('/api/grade', { id: q.id, answer: record.answer, followUp: followUp, followUpAnswer: record.followUpAnswer });
      record.grade = result.grade;
    } catch (error) {
      setBusy(false);
      $('notice').textContent = `${error.message} Submit again to retry, or end the interview.`;
      return;
    }
    setBusy(false);
  }
  shatter();
  if (!followUp) records.push(record);
  if (!followUp && record.grade?.follow_up) {
    followUp = record.followUp = record.grade.follow_up;
    $('kind').textContent = 'Follow-up';
    $('question').textContent = followUp;
    $('statement').textContent = '';
    $('notice').textContent = '';
    $('answer').value = '';
    countWords();
    $('question').focus();
    if ($('speak').checked) say(followUp);
    return;
  }
  index++;
  index < questions.length ? ask() : review();
};

const VERDICTS = { clear: 'Likely to clear this round', borderline: 'Borderline for this round', not_yet: 'Not ready to clear this round yet' };

function list(title, items) {
  const block = el('section');
  const rows = el('ul');
  rows.append(...items.map(text => el('li', text)));
  block.append(el('h4', title), rows);
  return block;
}

async function writeReport(answers) {
  const box = $('report');
  report = null;
  const scored = answers.filter(r => r.grade);
  box.hidden = !scored.length;
  if (!scored.length) return;
  box.replaceChildren(el('p', 'Writing your performance report'));
  const cut = text => (text || '').slice(0, 1500);
  let made;
  try {
    made = await api('/api/report', { records: scored.map(r => ({
      question: r.question, category: r.category, answer: cut(r.answer), followUp: r.followUp, followUpAnswer: cut(r.followUpAnswer),
      score: r.grade.score, missed: r.grade.missed })) });
  } catch (error) {
    if (answers === records) box.replaceChildren(el('p', `The report could not be written: ${error.message}`));
    return;
  }
  if (answers !== records) return; // a new interview started while this one was being written
  report = made;

  const areas = el('ul', '', 'areas');
  areas.append(...made.areas.map(a => {
    const row = el('li');
    const meter = Object.assign(document.createElement('meter'), { min: 0, max: 100, low: 50, high: 70, optimum: 100, value: a.percent });
    const name = ROUNDS[a.area] || a.area;
    meter.setAttribute('aria-label', name);
    row.append(el('span', `${name} (${a.questions})`), meter, el('span', `${a.percent}%`));
    return row;
  }));
  const weak = made.areas.filter(a => a.percent < 70).map(a => ROUNDS[a.area] || a.area);
  box.replaceChildren(
    el('h3', VERDICTS[made.verdict], made.verdict),
    el('p', `An estimate from ${made.questions} scored ${made.questions === 1 ? 'answer' : 'answers'}: 70% or more counts as likely to clear, 50% to 69% as borderline. This is our own cut-off, not the company's.`, 'note'),
    areas,
    el('p', weak.length ? `Lacking in: ${weak.join(', ')}` : 'No area below 70%.'));
  if (!made.notes) { box.append(el('p', 'The written feedback is unavailable right now. The scores above still apply.', 'note')); return; }
  box.append(el('p', made.notes.summary));
  for (const [key, title] of [['strengths', 'What you did well'], ['gaps', 'Where you are lacking'], ['practise', 'What to practise next']])
    if (made.notes[key].length) box.append(list(title, made.notes[key]));
}

// a glowing portal opens on the company's name, then expands into the first question
function openStage(name) {
  const open = () => { show('stage'); ask(); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return open();
  portal(name, open);
}

function review() {
  stopVoice();
  show('review');
  const scored = records.filter(r => r.grade);
  const sum = scored.reduce((total, r) => total + r.grade.score, 0);
  $('total').textContent = scored.length ? `You scored ${sum} of ${scored.length * 4}` : 'Interview finished';
  const percent = scored.length ? Math.round(sum / (scored.length * 4) * 100) : 0;
  $('ring').hidden = !scored.length;
  $('ring').style.setProperty('--value', percent);
  $('percent').textContent = `${percent}%`;
  $('verdict').textContent = scored.length ? 'The score is advice from an AI. A person should make any hiring decision.'
    : 'No scores. Compare your answers with the points below.';
  $('results').replaceChildren(...records.map(r => {
    const item = el('li');
    item.append(el('h3', r.question), el('span', r.grade ? `${r.grade.score} / 4` : '', 'score'));
    item.append(el('p', `Your answer: ${r.answer || '(none)'}`));
    if (r.followUp) item.append(el('p', `Follow-up: ${r.followUp}\nYour answer: ${r.followUpAnswer ?? '(not answered)'}`));
    if (r.grade) item.append(el('p', r.grade.feedback));
    const points = r.grade
      ? [...r.grade.covered.map(text => ['hit', 'Covered: ', text]), ...r.grade.missed.map(text => ['miss', 'Missed: ', text])]
      : r.keyPoints.map(text => ['aim', 'Aim to cover: ', text]);
    if (points.length) {
      const list = el('ul', '', 'points');
      list.append(...points.map(([kind, label, text]) => {
        const point = el('li', '', kind);
        point.append(el('span', label, 'sr'), text); // the mark is visual; screen readers get the word
        return point;
      }));
      item.append(list);
    }
    if (!r.scored) item.append(el('p', 'This question is not scored.'));
    return item;
  }));
  $('total').focus();
  writeReport(records);
}

$('quit').onclick = () => { if (confirm('End the interview now?')) records.length ? review() : (stopVoice(), show('setup')); };
$('again').onclick = () => show('setup');
$('save').onclick = () => {
  const link = el('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify({ company, report, answers: records }, null, 1)], { type: 'application/json' }));
  link.download = `lucent-${company.toLowerCase()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
};

$('choose').onsubmit = async event => {
  event.preventDefault();
  if (document.querySelector('.portal')) return;
  company = picked('company');
  try {
    await checkStatus();
    if (status.locked && $('code').value.trim()) {
      $('mode').textContent = 'Wrong access code. Clear it to practise without scores.';
      return;
    }
    const seen = seenIds();
    questions = (await api('/api/start', { company, round: picked('round'), seen })).questions;
    const ids = questions.map(q => q.id);
    try { localStorage.setItem('seen', JSON.stringify([...seen.filter(i => !ids.includes(i)), ...ids])); } catch {}
  } catch (error) {
    $('mode').textContent = `Could not start: ${error.message}`;
    return;
  }
  records = [];
  index = 0;
  openStage(company);
};

async function checkStatus() {
  status = await api('/api/status');
  $('codebox').hidden = !(status.locked || $('code').value);
  $('mode').textContent = status.ai ? 'AI scoring is on' : status.problem
    || (status.locked ? 'Practice mode: enter the access code for AI scores' : 'Practice mode: no API key, so no scores');
  try { localStorage.setItem('code', $('code').value); } catch {}
}

try {
  try { $('code').value = localStorage.getItem('code') || ''; } catch {}
  await checkStatus();
  const names = Object.keys(status.companies).sort();
  chips($('companies'), 'company', names.map(n => [n, n]), 'TCS');
  $('companies').onchange = showRounds;
  showRounds();
} catch {
  $('mode').textContent = 'Server not reachable. Run python lucent.py and reload.';
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const panel of document.querySelectorAll('#choose, .summary')) {
    panel.onpointermove = event => {
      if (event.pointerType !== 'mouse') return;
      const box = panel.getBoundingClientRect();
      panel.style.setProperty('--ry', `${((event.clientX - box.left) / box.width - .5) * 5}deg`);
      panel.style.setProperty('--rx', `${(.5 - (event.clientY - box.top) / box.height) * 4}deg`);
    };
    panel.onpointerleave = () => panel.removeAttribute('style');
  }
}
