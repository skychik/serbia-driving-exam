/* Возачки испит — study app for the Serbian theory driving exam (eUprava).
   Plain script, no build step. Data comes from scripts/study_server.py (/api/*)
   or, without the server, from the static JSON files in data/. */
(function () {
'use strict';

/* ───────────────────────── utilities ───────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const plural = (n, f) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? f[2] : b === 1 ? f[0] : b >= 2 && b <= 4 ? f[1] : f[2]; };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const clip = (s, n = 120) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
let storageWarned = false;
const LS = {
  get(k, d) { try { const v = localStorage.getItem('sde.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) {
    try { localStorage.setItem('sde.' + k, JSON.stringify(v)); return true; }
    catch (e) {
      if (!storageWarned && typeof toast === 'function') {
        storageWarned = true;
        toast('Браузер не смог сохранить данные (переполнено или отключено хранилище). Экспортируйте резервную копию.', { kind: 'bad', action: { label: 'Экспорт JSON', fn: () => exportJson() } });
      }
      return false;
    }
  },
};
const makeId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : ('id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)));
const Q_WORDS = ['вопрос', 'вопроса', 'вопросов'];
const PT_WORDS = ['балл', 'балла', 'баллов'];

/* ───────────────── Serbian Cyrillic → Latin transliteration ───────────────── */
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
const isUpper = ch => !!ch && ch !== ch.toLowerCase() && ch === ch.toUpperCase();
function toLat(s) {
  s = String(s ?? '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], lo = ch.toLowerCase(), m = TR[lo];
    if (m === undefined) { out += ch; continue; }
    if (ch === lo) { out += m; continue; }
    if (m.length === 1) { out += m.toUpperCase(); continue; }
    // Digraph: "Љ" → "Lj" in a word, "LJ" in an all-caps word.
    const allCaps = isUpper(s[i + 1]) || (isUpper(s[i - 1]) && !/\p{Ll}/u.test(s[i + 1] || ''));
    out += allCaps ? m.toUpperCase() : m[0].toUpperCase() + m.slice(1);
  }
  return out;
}
const RU_ONLY = /[ыэъьщйяюёЫЭЪЬЩЙЯЮЁ]/;
const SR_ONLY = /[ђјљњћџЂЈЉЊЋЏ]/;
/* For fields that mix Serbian text with Russian glosses in parentheses. */
function toLatMixed(text) {
  return String(text || '').split(/(\([^()]*\))/).map(seg => {
    if (!seg) return seg;
    const ru = RU_ONLY.test(seg), srb = SR_ONLY.test(seg);
    if (ru && !srb) return seg;
    if (seg[0] === '(' && !srb) return seg;
    return seg.split(/(\s+)/).map(w => (RU_ONLY.test(w) ? w : toLat(w))).join('');
  }).join('');
}
const norm = s => toLat(String(s || '')).toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');

/* ───────────────────────── icons ───────────────────────── */
const ICON = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  words: '<path d="M3.5 18 8 6l4.500 12M5.300 14h5.400"/><path d="M20.500 18v-4.200c0-2.600-3.400-2.500-4.400-1.300M20.500 15.300c-1.700-.5-4.500-.4-4.500 1.300 0 1.800 3.400 1.900 4.500.3"/>',
  exam: '<rect x="4" y="3" width="16" height="18" rx="2.500"/><path d="m8 9 1.500 1.500L12 8M8 15l1.500 1.500L12 14M14.500 9.500H17M14.500 15.500H17"/>',
  bolt: '<path d="M13 2 5 13.500h6L10 22l9-12.500h-6L13 2z"/>',
  pencil: '<path d="M4 20h4L19.500 8.500a2.100 2.100 0 0 0-3-3L5 17l-1 3z"/><path d="m14.500 7.500 3 3"/>',
  bookmark: '<path d="M6 4h12v17l-6-4.500L6 21V4z"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>',
  chevD: '<path d="m6 9 6 6 6-6"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowL: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  ext: '<path d="M14 5h5v5M19 5l-8 8M11 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.5 1 1.300 1 2.100h5c0-.8.4-1.600 1-2.100A6 6 0 0 0 12 3z"/>',
  image: '<rect x="3.500" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.500"/><path d="m20.500 16-4.500-4.500L8 19"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.300-4M4 4v4h4M4 13a8 8 0 0 0 14.300 4M20 20v-4h-4"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  focus: '<rect x="4" y="5" width="16" height="14" rx="2.500"/><path d="M8 10h8M8 14h5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  warn: '<path d="M12 4 3 19h18L12 4z"/><path d="M12 10v4M12 16.500v.5"/>',
  send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/>',
  sound: '<path d="M4 10v4h3l5 4V6l-5 4H4z"/><path d="M16 9.500a4 4 0 0 1 0 5M18.500 7a8 8 0 0 1 0 10"/>',
  scale: '<path d="M12 4v16M7 20h10M5 8h14M5 8l-2.500 6a3 3 0 0 0 5 0L5 8zM19 8l-2.500 6a3 3 0 0 0 5 0L19 8z"/>',
  sign: '<path d="M12 3 21 12l-9 9-9-9 9-9z"/><path d="M12 8.5v4.5M12 16v.5"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.5"/>',
  shuffle: '<path d="M16 4h4v4M4 20 20 4M20 16v4h-4M15 15l5 5M4 4l5 5"/>',
};
const ic = (n, cls = '') => `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;

/* ───────────────────────── state ───────────────────────── */
const emptyNotes = () => ({ terms: {}, words: {}, questions: {}, subareas: {}, signs: {}, customTerms: [], customWords: [] });
const S = {
  mode: 'boot',           // 'server' | 'static'
  online: false,
  script: LS.get('script', 'cyr'),
  theme: LS.get('theme', 'light'),
  showRu: LS.get('showRu', false),
  ruMap: null, ruPromise: null, ruGen: 0,
  areaId: 'ALL', subId: null, view: 'terms', openTitle: null,
  areas: [], areaById: {}, subById: {}, totalQ: 0,
  terms: [], words: [], wordCats: [], signs: [], signCats: [], signById: new Map(),
  lawUrl: 'https://www.paragraf.rs/propisi/zakon_o_bezbednosti_saobracaja_na_putevima.html',
  notes: emptyNotes(), inbox: [],
  progress: { answered: {}, marked: {} },
  stats: { all: { done: 0, ok: 0 }, area: {}, sub: {}, marked: 0 },
  expanded: new Set(LS.get('expanded', [])),
  allQ: null, allPromise: null, qIndex: new Map(), qCache: new Map(),
  outbox: LS.get('outbox', []),
  seen: new Set(LS.get('seenAnswers', [])),
  tv: { search: '', filter: 'all' },
  wv: { search: '', cat: 'all', sort: 'freq' },
  sv: { search: '', cat: 'all', mode: 'catalog', onlyTrap: false, revealed: new Set(), order: null },
  iv: { filter: 'pending' },
  sbFilter: '',
  cheatIdx: 0,
};
const PAGE = 25;
const QV = {
  key: null, all: null, byId: new Map(), ids: [], filter: 'all', search: '',
  mode: LS.get('qmode', 'focus'), page: 0, idx: 0, draft: new Map(),
  helper: new Set(), helperSticky: LS.get('helperSticky', false), wantQid: null, token: 0,
};
const D = { open: false, ctx: null, tab: 'ask', presets: new Set(), text: '', note: '', busy: false, request: null, reply: null };
const PRESETS = [
  { id: 'words', label: 'Разобрать каждое слово и грамматику' },
  { id: 'why', label: 'Почему верный именно этот ответ, а другие — нет?' },
  { id: 'mnemo', label: 'Придумать простую мнемонику и этимологию' },
  { id: 'real', label: 'Пример из реальной езды в Сербии' },
  { id: 'law', label: 'Найти точную статью ЗОБС и нюансы' },
];
const VIEWS = [
  { id: 'terms', label: 'Термины', icon: 'book' },
  { id: 'words', label: 'Словарь слов', icon: 'words' },
  { id: 'questions', label: 'Билеты eUprava', icon: 'exam' },
  { id: 'cheats', label: 'Шпаргалки', icon: 'bolt' },
  { id: 'signs', label: 'Знаки', icon: 'sign' },
  { id: 'inbox', label: 'Вопросы агенту', icon: 'chat' },
];
const CAT_LABEL = { traps: 'Ловушки', verbs: 'Глаголы', nouns: 'Существительные', adj_adv: 'Прилагательные', car: 'Авто и дорога' };
const CAT_TAG = { traps: 'ловушка', verbs: 'глагол', nouns: 'сущ.', adj_adv: 'прил. / нареч.', car: 'авто / дорога' };
const TYPE_LABEL = { term: 'Термин', word: 'Слово', sign: 'Дорожный знак', question: 'Вопрос билета', subarea: 'Подобласть', area: 'Область', general: 'Общий вопрос' };

/* ───────────────────────── script helpers ───────────────────────── */
const isLat = () => S.script === 'lat';
const L = () => (isLat() ? 'sr-Latn' : 'sr-Cyrl');
const Lalt = () => (isLat() ? 'sr-Cyrl' : 'sr-Latn');
const sr = (cyr, lat) => (isLat() ? toLat(lat || cyr || '') : (cyr || lat || ''));
const srAlt = (cyr, lat) => (isLat() ? (cyr || '') : toLat(lat || cyr || ''));
const srMix = text => (isLat() ? toLatMixed(text) : String(text || ''));
const srH = (cyr, lat, cls = '') => `<span class="sr${cls ? ' ' + cls : ''}" lang="${L()}">${esc(sr(cyr, lat))}</span>`;
const srStressed = x => (isLat() ? toLat(x.lat_stressed || x.cyr_stressed || x.lat || x.cyr || '') : (x.cyr_stressed || x.cyr || x.lat || ''));
const srAltStressed = x => (isLat() ? (x.cyr_stressed || x.cyr || '') : toLat(x.lat_stressed || x.cyr_stressed || x.lat || x.cyr || ''));
const ruKey = s => String(s || '').replace(/\s+/g, ' ').trim();
const ruLookup = s => {
  if (!S.ruMap) return '';
  const k = ruKey(s);
  return k ? (S.ruMap[k] || '') : '';
};
function ruOf(s) {
  if (!S.showRu || !S.ruMap) return '';
  const raw = ruKey(s);
  const tr = ruLookup(raw);
  if (!tr) return '';
  if (ruKey(sr(raw)).toLowerCase() === tr.toLowerCase()) return '';
  return tr;
}
function ensureRu() {
  if (S.ruMap) return Promise.resolve(S.ruMap);
  if (location.protocol === 'file:') return Promise.resolve(null);
  if (!S.ruPromise) {
    S.ruPromise = API.get('data/ru_translations.json').then(m => {
      if (m && typeof m === 'object' && !Array.isArray(m)) {
        S.ruMap = m;
        S.ruGen = (S.ruGen || 0) + 1;
        const input = $('#q-search');
        if (input) QV.search = input.value;
        if (QV.search) applyQFilter();
        if (S.showRu && S.mode !== 'boot') {
          const editing = input && document.activeElement === input;
          softRender();
          if (editing) $('#q-search')?.focus({ preventScroll: true });
          if (D.open && D.tab !== 'setup') renderDrawer();
        } else if (QV.search && S.view === 'questions') {
          updateQChips();
          fillQ();
        }
        if (!$('#gsearch-pop').hidden) runSearch();
      }
      return S.ruMap;
    }).catch(() => { S.ruPromise = null; return null; });
  }
  return S.ruPromise;
}
function toggleRu(srcEl) {
  const qCard = srcEl && srcEl.closest ? srcEl.closest('.card.q') : null;
  const anchorId = qCard ? qCard.id : null;
  const beforeTop = qCard ? qCard.getBoundingClientRect().top : null;
  const fromCardBtn = !!(qCard && srcEl.dataset && srcEl.dataset.action === 'toggle-ru');
  S.showRu = !S.showRu;
  LS.set('showRu', S.showRu);
  if (S.showRu && !S.ruMap) {
    ensureRu().then(m => {
      if (!m && S.showRu) toast('Словарь переводов не загружен (data/ru_translations.json)', { kind: 'bad' });
    });
  }
  softRender();
  if (D.open) renderDrawer();
  if (anchorId && beforeTop != null) {
    const fresh = document.getElementById(anchorId);
    if (fresh) {
      const delta = fresh.getBoundingClientRect().top - beforeTop;
      if (Math.abs(delta) > 1) window.scrollBy(0, delta);
      if (fromCardBtn) {
        const btn = fresh.querySelector('[data-action="toggle-ru"]');
        if (btn) btn.focus({ preventScroll: true });
      }
    }
  }
}
const GH_REPO = 'skychik/serbia-driving-exam';
function fullImgUrl(rel) {
  if (!rel) return '';
  if (/^https?:\/\//i.test(rel)) return rel;
  if (S.mode === 'server') return rel;
  try { return new URL(rel, location.href).href; } catch (e) { return rel; }
}
function openGithubIssue(title, body) {
  const cleanTitle = clip(title, 110);
  const fullBody = String(body || '');
  const makeUrl = b => `https://github.com/${GH_REPO}/issues/new?title=${encodeURIComponent(cleanTitle)}&body=${encodeURIComponent(b)}`;
  let url = makeUrl(fullBody);
  if (url.length > 7200) {
    copyText(fullBody, 'Текст слишком длинный для URL — полная версия скопирована в буфер, вставьте её в GitHub Issue.');
    url = makeUrl('Полный текст вопросов скопирован в буфер обмена — вставьте его сюда (Ctrl+V / Cmd+V).\n\n---\n' + fullBody.slice(0, 1200) + '\n…');
  }
  window.open(url, '_blank', 'noopener');
}

/* ───────────────────────── API layer ───────────────────────── */
const API = {
  async get(path) {
    const r = await fetch(path, { cache: 'no-store' });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return r.json();
  },
  async send(method, path, body) {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body) });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return r.json();
  },
};
function setOnline(v) {
  if (S.online === v) return;
  S.online = v;
  refreshTopbar();
}
/* Server write. On network or 5xx failure the call is queued and replayed after reconnect. */
async function apiMutate(method, path, body) {
  if (S.mode !== 'server') return null;
  try {
    const r = await API.send(method, path, body);
    setOnline(true);
    return r;
  } catch (e) {
    if (e.status && e.status >= 400 && e.status < 500) throw e;
    setOnline(false);
    S.outbox.push({ method, path, body });
    LS.set('outbox', S.outbox);
    return null;
  }
}
let outboxFlushing = null;
async function flushOutbox() {
  if (S.mode !== 'server' || !S.outbox.length) return false;
  if (outboxFlushing) return outboxFlushing;
  outboxFlushing = (async () => {
    let any = false;
    while (S.outbox.length) {
      const op = S.outbox[0];
      try {
        await API.send(op.method, op.path, op.body);
        S.outbox.shift();
        LS.set('outbox', S.outbox);
        any = true;
      } catch (e) {
        if (!e.status || e.status >= 500) {
          setOnline(false);
          break; // Retry later without dropping
        }
        // Permanent 4xx error: remove poison op and warn user
        S.outbox.shift();
        LS.set('outbox', S.outbox);
        toast(`Отложенное изменение отклонено сервером (HTTP ${e.status})`, { kind: 'bad' });
      }
    }
    return any;
  })().finally(() => { outboxFlushing = null; });
  return outboxFlushing;
}

/* ───────────────────────── data init ───────────────────────── */
function initData(b) {
  S.areas = b.areas || [];
  S.areas.forEach(a => {
    S.areaById[a.id] = a;
    a.subcategories.forEach((s, i) => { s.areaId = a.id; s.no = `${a.order}.${i + 1}`; S.subById[s.id] = s; });
  });
  S.totalQ = S.areas.reduce((n, a) => n + (a.questionCount || 0), 0);
  const g = b.glossary || {};
  S.terms = g.terms || [];
  if (g.meta && g.meta.source_law) S.lawUrl = g.meta.source_law;
  const v = b.vocab || {};
  S.words = v.words || [];
  S.wordCats = v.categories || [];
  const sg = b.signs || {};
  S.signs = sg.signs || [];
  S.signCats = sg.categories || [];
  S.signGuide = sg.generalGuide || null;
  S.signById = new Map(S.signs.map(s => [s.id, s]));
  S.notes = Object.assign(emptyNotes(), b.notes || {});
  S.inbox = (b.inbox && b.inbox.items) || [];
  const p = b.progress || {};
  S.progress = { answered: p.answered || {}, marked: p.marked || {} };
  rebuildCustom();
  recomputeStats();
  buildMatchers();
}
function flattenQuestions(full) {
  const out = [];
  (full.areas || []).forEach(a => a.subcategories.forEach(s => (s.questions || []).forEach(q => out.push(Object.assign({}, q, { areaId: a.id, subId: s.id, subName: s.name_cyr })))));
  return out;
}
function metaFromFull(full) {
  return (full.areas || []).map(a => ({
    order: a.order, id: a.id, name_cyr: a.name_cyr, questionCount: a.questionCount,
    subcategories: a.subcategories.map(s => ({ id: s.id, name_cyr: s.name_cyr, questionCount: s.questionCount, note: s.note || '' })),
  }));
}
function bundleFromStatic(full, glossary, vocab, notes, inbox, progress, signs) {
  setAllQuestions(flattenQuestions(full));
  const localInbox = LS.get('inbox', []);
  const fileItems = (inbox && inbox.items) || [];
  const ids = new Set(localInbox.map(i => i.id));
  const localNotes = LS.get('notes', null);
  const localProgress = LS.get('progress', null);
  return {
    areas: metaFromFull(full), glossary, vocab,
    signs: signs || { categories: [], signs: [] },
    notes: localNotes || notes || emptyNotes(),
    inbox: { items: localInbox.concat(fileItems.filter(i => !ids.has(i.id))) },
    progress: localProgress || progress || {},
  };
}
async function loadStatic() {
  const opt = p => API.get(p).catch(() => null);
  const [full, glossary, vocab, signs, notes, inbox, progress] = await Promise.all([
    API.get('data/all_questions.json'), API.get('data/glossary_all.json'), API.get('data/vocabulary_all.json'),
    opt('data/signs_all.json'), opt('data/user_notes.json'), opt('data/agent_inbox.json'), opt('data/progress.json'),
  ]);
  return bundleFromStatic(full, glossary, vocab, notes, inbox, progress, signs);
}
function setAllQuestions(list) {
  S.allQ = list;
  list.forEach(q => S.qIndex.set(q.qId, q));
}
function ensureAll() {
  if (S.allQ) return Promise.resolve(S.allQ);
  if (!S.allPromise) {
    S.allPromise = API.get('/api/questions').then(r => { setAllQuestions(r.questions || []); return S.allQ; })
      .catch(e => { S.allPromise = null; throw e; });
  }
  return S.allPromise;
}
async function loadScope(areaId, subId) {
  if (S.allQ) return S.allQ.filter(q => (areaId === 'ALL' || q.areaId === areaId) && (!subId || q.subId === subId));
  if (areaId === 'ALL') return ensureAll();
  const key = areaId + '|' + (subId || '');
  if (S.qCache.has(key)) return S.qCache.get(key);
  const r = await API.get(`/api/questions?areaId=${encodeURIComponent(areaId)}${subId ? `&subId=${encodeURIComponent(subId)}` : ''}`);
  const list = r.questions || [];
  list.forEach(q => { if (!S.qIndex.has(q.qId)) S.qIndex.set(q.qId, q); });
  S.qCache.set(key, list);
  return list;
}

/* custom terms / words live in notes.customTerms / notes.customWords */
function rebuildCustom() {
  S.customTerms = (S.notes.customTerms || []).filter(t => t && typeof t === 'object' && t.cyr).map(t => {
    const areas = Array.isArray(t.areas) ? t.areas : (t.areaId ? [String(t.areaId)] : []);
    const subs = Array.isArray(t.subcategories) ? t.subcategories : (t.subId ? [String(t.subId)] : []);
    const ex = Array.isArray(t.examples) ? t.examples : (typeof t.example === 'string' && t.example ? [t.example] : []);
    return Object.assign({}, t, {
      id: 'c-' + t.id, rawId: t.id, custom: true, group: 'Мои термины',
      areas, subcategories: subs, examples: ex,
      global: typeof t.global === 'boolean' ? t.global : (!areas.length && !subs.length),
    });
  });
  S.customWords = (S.notes.customWords || []).filter(w => w && typeof w === 'object' && w.cyr).map(w => Object.assign({}, w, {
    key: 'c-' + w.id, rawId: w.id, custom: true, cat: w.cat || 'nouns',
    areas_found: w.areaId ? [String(w.areaId)] : [], sub_all: w.subId ? [String(w.subId)] : [], sub: [],
    global: typeof w.global === 'boolean' ? w.global : (!w.areaId && !w.subId),
  }));
  S.words.forEach(w => { w.key = w.legacy_key || w.cyr; });
  S.allWords = S.customWords.concat(S.words);
  S.allWords.forEach((w, i) => { w._i = i; });
  S.allTerms = S.customTerms.concat(S.terms);
}
function recomputeStats() {
  const markedCnt = Object.values(S.progress.marked || {}).filter(m => m && !m.deleted).length;
  const st = { all: { done: 0, ok: 0 }, area: {}, sub: {}, marked: markedCnt };
  for (const id of Object.keys(S.progress.answered)) {
    const r = ansOf(Number(id));
    if (!r) continue;
    const ok = r === true || !!r.ok;
    st.all.done++; if (ok) st.all.ok++;
    if (r.a) { const x = (st.area[r.a] = st.area[r.a] || { done: 0, ok: 0 }); x.done++; if (ok) x.ok++; }
    if (r.s) { const x = (st.sub[r.s] = st.sub[r.s] || { done: 0, ok: 0 }); x.done++; if (ok) x.ok++; }
  }
  S.stats = st;
}

/* ───────────────────────── notes & inbox ───────────────────────── */
const noteOf = (bucket, key) => { const n = S.notes[bucket] && S.notes[bucket][key]; return n ? (typeof n === 'string' ? n : n.text || '') : ''; };
const isAnswered = i => i.status === 'answered' || !!String(i.agentAnswer || '').trim();
const itemsFor = (type, id) => S.inbox.filter(i => i.targetType === type && String(i.targetId) === String(id));
const pendingCount = () => S.inbox.filter(i => !isAnswered(i)).length;
const answeredCount = () => S.inbox.filter(isAnswered).length;

function applyNoteLocal(body) {
  const n = S.notes;
  if (body.action === 'set_note') {
    n[body.bucket] = n[body.bucket] || {};
    if (String(body.text || '').trim()) n[body.bucket][body.key] = { text: body.text.trim(), updatedAt: stamp() };
    else delete n[body.bucket][body.key];
  } else if (body.action === 'add_custom_word') {
    n.customWords = n.customWords || [];
    const entry = Object.assign({ id: makeId(), createdAt: stamp() }, body.word);
    if (!n.customWords.some(w => w.id === entry.id)) n.customWords.unshift(entry);
  } else if (body.action === 'add_custom_term') {
    n.customTerms = n.customTerms || [];
    const entry = Object.assign({ id: makeId(), createdAt: stamp() }, body.term);
    if (!n.customTerms.some(t => t.id === entry.id)) n.customTerms.unshift(entry);
  } else if (body.action === 'delete_custom_word') {
    n.customWords = (n.customWords || []).filter(w => w.id !== body.id);
  } else if (body.action === 'delete_custom_term') {
    n.customTerms = (n.customTerms || []).filter(t => t.id !== body.id);
  }
}
async function saveNotes(body) {
  // Generate stable client UUID before sending so offline/reconnect IDs match server IDs (M3).
  if (body.action === 'add_custom_word' && body.word && !body.word.id) {
    body = Object.assign({}, body, { word: Object.assign({ id: makeId(), createdAt: stamp() }, body.word) });
  } else if (body.action === 'add_custom_term' && body.term && !body.term.id) {
    body = Object.assign({}, body, { term: Object.assign({ id: makeId(), createdAt: stamp() }, body.term) });
  }
  let r = null;
  try { r = await apiMutate('POST', '/api/notes', body); }
  catch (e) { toast('Сервер отклонил запрос: ' + e.message, { kind: 'bad' }); return false; }
  if (r && r.notes) S.notes = Object.assign(emptyNotes(), r.notes);
  else applyNoteLocal(body);
  if (S.mode !== 'server') LS.set('notes', S.notes);
  rebuildCustom();
  buildMatchers();
  return true;
}
async function addInbox(payload) {
  const enriched = Object.assign({ id: makeId(), createdAt: stamp() }, payload);
  let item = null;
  try { const r = await apiMutate('POST', '/api/inbox', enriched); item = r && r.item; }
  catch (e) { toast('Сервер отклонил запрос: ' + e.message, { kind: 'bad' }); return null; }
  if (!item) item = Object.assign({ status: 'pending', agentAnswer: '', updatedAt: null, local: true }, enriched);
  S.inbox.unshift(item);
  if (S.mode !== 'server') LS.set('inbox', S.inbox);
  refreshTopbar();
  return item;
}
async function deleteInbox(id) {
  const item = S.inbox.find(i => i.id === id);
  if (!item) return false;
  if (!item.local) {
    try { await apiMutate('DELETE', '/api/inbox/' + encodeURIComponent(id)); }
    catch (e) {
      if (e.status !== 404) { toast('Не удалось удалить вопрос: ' + e.message, { kind: 'bad' }); return false; }
    }
  } else if (S.outbox.length) {
    S.outbox = S.outbox.filter(op => !(op.path === '/api/inbox' && op.body && op.body.id === item.id));
    LS.set('outbox', S.outbox);
  }
  S.inbox = S.inbox.filter(i => i.id !== id);
  if (S.mode !== 'server') LS.set('inbox', S.inbox);
  refreshTopbar();
  return true;
}
let inboxSig = '';
let inboxRenderDeferred = false;
const sigOf = items => items.map(i => `${i.id}:${i.status || ''}:${i.updatedAt || ''}:${i.agentAnswer || ''}:${i.userQuestion || ''}`).join('\n');
async function pollInbox(manual) {
  if (S.mode !== 'server') { if (manual) toast('Автономный режим: очередь хранится в браузере'); return; }
  try {
    const wasOffline = !S.online;
    const r = await API.get('/api/inbox');
    setOnline(true);
    if (wasOffline || S.outbox.length) {
      const flushed = await flushOutbox();
      if (LS.get('progressDirty', false)) pushProgress();
      if (flushed) {
        const n = await API.get('/api/notes').catch(() => null);
        if (n) { S.notes = Object.assign(emptyNotes(), n); rebuildCustom(); buildMatchers(); }
        return pollInbox(manual);
      }
    }
    const items = r.items || [];
    const sig = sigOf(items);
    if (sig !== inboxSig || inboxRenderDeferred) {
      const before = new Set(S.inbox.filter(isAnswered).map(i => i.id));
      const fresh = items.filter(i => isAnswered(i) && !before.has(i.id));
      S.inbox = items;
      inboxSig = sig;
      refreshTopbar();
      const act = document.activeElement;
      const typing = act && act.matches && act.matches('input, textarea, select');
      if (!D.open && !$('#modal') && !typing) { inboxRenderDeferred = false; softRender(); }
      else inboxRenderDeferred = true;
      if (fresh.length && inboxReady) {
        toast(fresh.length === 1 ? `Агент ответил: ${clip(fresh[0].contextTitle || fresh[0].userQuestion, 60)}` : `Агент ответил на ${fresh.length} ${plural(fresh.length, Q_WORDS)}`,
          { kind: 'agent', action: { label: 'Открыть', fn: () => { S.iv.filter = 'answered'; go({ view: 'inbox' }); } } });
      }
    }
    if (manual) toast('Очередь обновлена');
  } catch (e) {
    setOnline(false);
    if (manual) toast('Сервер недоступен', { kind: 'bad' });
  }
}
let inboxReady = false;

/* ───────────────────────── progress ───────────────────────── */
function matchesAnswerKey(q, selected) {
  return selected.size === q.ChoicesReq &&
    q.Choices.every(c => selected.has(c.paId) === c.isCorrect);
}
function ansOf(qId) {
  const r = S.progress.answered[qId];
  if (!r || r.deleted) return null;
  const q = S.qIndex.get(qId);
  if (!q) return r; // The local server loads questions by topic.
  // Imported progress may contain a stale verdict or refer to removed choices.
  if (!Array.isArray(r.sel) || !r.sel.length || !r.sel.every(id => q.Choices.some(c => c.paId === id))) return null;
  const ok = matchesAnswerKey(q, new Set(r.sel));
  return ok === r.ok ? r : { ...r, ok };
}
const isMarked = qId => { const m = S.progress.marked[qId]; return !!(m && !m.deleted); };
function mergeProgressMaps(base, inc) {
  const out = Object.assign({}, base || {});
  for (const [k, v] of Object.entries(inc || {})) {
    if (!v || typeof v !== 'object') continue;
    const cur = out[k];
    const ct = cur && typeof cur === 'object' ? (cur.t || 0) : 0;
    const vt = v.t || 0;
    if (!cur || vt >= ct) out[k] = v;
  }
  return out;
}
let progressRev = 0;
let pendingDelta = { answered: {}, marked: {} };
async function pushProgress() {
  if (S.mode !== 'server') return;
  const rev = progressRev;
  const payload = Object.keys(pendingDelta.answered).length || Object.keys(pendingDelta.marked).length
    ? { answered: Object.assign({}, pendingDelta.answered), marked: Object.assign({}, pendingDelta.marked) }
    : { answered: S.progress.answered, marked: S.progress.marked };
  try {
    const r = await API.send('POST', '/api/progress', payload);
    if (r && r.progress) {
      S.progress.answered = mergeProgressMaps(r.progress.answered, S.progress.answered);
      S.progress.marked = mergeProgressMaps(r.progress.marked, S.progress.marked);
      LS.set('progress', S.progress);
    }
    if (rev === progressRev) {
      pendingDelta = { answered: {}, marked: {} };
      LS.set('progressDirty', false);
    }
    setOnline(true);
  } catch (e) {
    LS.set('progressDirty', true);
    if (!e.status) setOnline(false);
  }
}
const pushProgressSoon = debounce(pushProgress, 500);
function progressChanged(qId, kind) {
  progressRev++;
  if (qId != null) {
    if (kind === 'mark') pendingDelta.marked[qId] = S.progress.marked[qId];
    else pendingDelta.answered[qId] = S.progress.answered[qId];
  }
  recomputeStats();
  LS.set('progress', S.progress);
  if (S.mode === 'server') {
    LS.set('progressDirty', true);
    pushProgressSoon();
  }
  renderSidebar();
  updateQChips();
  updateScopeStats();
  if (S.view === 'questions' && QV.all && QV.filter !== 'all' && qId != null) {
    const q = QV.byId.get(qId);
    const keep = q && (qPass[QV.filter] || qPass.all)(q);
    // Keep the current result (or retry) visible until the learner leaves it.
    const reviewing = QV.mode === 'focus' && QV.ids[QV.idx] === qId &&
      (QV.filter === 'todo' || QV.filter === 'bad');
    if (!keep && !reviewing) {
      const prevIdx = QV.idx;
      applyQFilter();
      QV.idx = Math.max(0, Math.min(prevIdx, QV.ids.length - 1));
      QV.page = Math.floor(QV.idx / PAGE);
      fillQ();
      return;
    }
  }
  if (qId != null) updateJumperCell(qId);
}

/* ───────────────────────── scope helpers ───────────────────────── */
const scopeKey = () => S.areaId + '|' + (S.subId || '');
const curArea = () => (S.areaId === 'ALL' ? null : S.areaById[S.areaId]);
const curSub = () => (S.subId ? S.subById[S.subId] : null);
function scopeQCount() {
  const s = curSub(); if (s) return s.questionCount || 0;
  const a = curArea(); return a ? (a.questionCount || 0) : S.totalQ;
}
function scopeTerms() {
  const a = S.areaId, s = S.subId;
  return S.allTerms.filter(t => {
    if (a === 'ALL' || t.global) return true;
    if (s) return (t.subcategories || []).includes(s);
    return (t.areas || []).includes(a);
  });
}
function scopeWords() {
  const a = S.areaId, s = S.subId;
  return S.allWords.filter(w => {
    if (a === 'ALL' || w.global) return true;
    if (s) return (w.sub_all || []).includes(s) || (w.sub || []).includes(s);
    return (w.areas_found || []).includes(a) || (w.sub || []).some(id => S.subById[id] && S.subById[id].areaId === a);
  });
}
const findTerm = id => S.allTerms.find(t => t.id === id);
const findWord = key => S.allWords.find(w => w.key === key);
const findSign = id => S.signById.get(id) || S.signs.find(s => String(s.qId) === String(id));
function lawUrl(rule) {
  if (!rule || !/ЗОБС|ZOBS/i.test(rule)) return '';
  const m = rule.match(/(?:чл|čl|члан|član)\.?\s*(\d+)/i);
  return m ? `${S.lawUrl}#clan_${m[1]}` : S.lawUrl;
}

/* ─────────────── helper: match terms & words inside a question ─────────────── */
function variantsOf(cyr) {
  return String(cyr || '').toLowerCase().replace(/\(([^)]*)\)/g, ' / $1').split(/[\/,;]/)
    .map(v => v.replace(/[^\p{L}\d\s-]/gu, ' ').trim()).filter(Boolean)
    .map(v => v.split(/[\s-]+/).filter(Boolean).map(w => (w.length <= 3 ? { s: w, exact: true, len: w.length } : { s: w.slice(0, w.length - (w.length <= 5 ? 1 : 2)), len: w.length })));
}
function buildMatchers() {
  S.matchers = [];
  S.allTerms.forEach(t => S.matchers.push({ kind: 'term', item: t, variants: variantsOf(t.cyr) }));
  S.allWords.forEach(w => S.matchers.push({ kind: 'word', item: w, variants: w.forms
    ? w.forms.map(s => [{ s, exact: true }]) : variantsOf(w.cyr) }));
  S.helpGen = (S.helpGen || 0) + 1;
}
const tokMatch = (tok, v) => (v.exact ? tok === v.s : tok.startsWith(v.s) && tok.length <= v.len + 3);
function helperFor(q) {
  if (q._help && q._helpGen === S.helpGen) return q._help;
  const toks = (q.Text + ' ' + q.Choices.map(c => c.Text).join(' ')).toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean);
  const hit = variant => {
    if (!variant.length) return false;
    for (let i = 0; i + variant.length <= toks.length; i++) {
      let ok = true;
      for (let j = 0; j < variant.length; j++) if (!tokMatch(toks[i + j], variant[j])) { ok = false; break; }
      if (ok) return true;
    }
    return false;
  };
  const terms = [], words = [];
  for (const m of S.matchers) {
    if (!m.variants.some(hit)) continue;
    if (m.kind === 'term') terms.push(m.item);
    else {
      const form = m.item.forms && toks.find(tok => m.item.forms.includes(tok));
      words.push(form && !m.item.cyr.split(/[^\p{L}]+/u).includes(form) ? { ...m.item, matchedForm: form } : m.item);
    }
  }
  words.sort((a, b) => (a.cat === 'traps' ? 0 : 1) - (b.cat === 'traps' ? 0 : 1) || (a.freq_all || 0) - (b.freq_all || 0));
  q._helpGen = S.helpGen;
  q._help = { terms: terms.slice(0, 8), words };
  return q._help;
}

/* ───────────────────────── small render helpers ───────────────────────── */
function md(s) {
  let h = esc(s).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/gm, '$1<em>$2</em>');
  let out = '', list = null;
  for (const ln of h.split('\n')) {
    const m = ln.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (m) {
      const tag = /^\s*\d+[.)]/.test(ln) ? 'ol' : 'ul';
      if (list !== tag) { if (list) out += `</${list}>`; out += `<${tag}>`; list = tag; }
      out += `<li>${m[1]}</li>`;
      continue;
    }
    if (list) { out += `</${list}>`; list = null; }
    if (/^#{1,4}\s+/.test(ln)) out += `<p class="md-h">${ln.replace(/^#{1,4}\s+/, '')}</p>`;
    else if (ln.trim()) out += `<p>${ln}</p>`;
  }
  if (list) out += `</${list}>`;
  return out;
}
const qref = id => `<button class="qref" data-action="open-q" data-qid="${id}" title="Открыть вопрос ${id}">qId ${id}</button>`;
const withQrefs = html => html.replace(/\(\s*(?:qId\s+(\d+(?:\s*,\s*\d+)*)|q(\d{4,6}))\s*\)|\b(?:qId\s+(\d+(?:\s*,\s*\d+)*)|q(\d{4,6}))\b/g, (_, a, b, c, d) => (a || b || c || d).split(/\s*,\s*/).map(id => qref(id)).join(' '));
const inlineFmt = s => withQrefs(esc(s).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>'));
/* Cheat-sheet markup: {{serbian}}, **bold**, [[q:123]] */
function rich(s) {
  return esc(s)
    .replace(/\{\{(.+?)\}\}/g, (_, t) => `<span class="sr" lang="${L()}">${isLat() ? toLat(t) : t}</span>`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[\[q:(\d+)\]\]/g, (_, id) => qref(id))
    .replace(/\n/g, '<br>');
}
function bar(ok, bad, total, label) {
  const a = total ? (ok / total) * 100 : 0, b = total ? (bad / total) * 100 : 0;
  return `<div class="bar" role="img" aria-label="${esc(label || `Решено ${ok + bad} из ${total}`)}"><i class="ok" style="width:${a.toFixed(2)}%"></i><i class="bad" style="width:${b.toFixed(2)}%"></i></div>`;
}
const callout = (kind, title, bodyHtml, icon) => `<div class="callout ${kind}"><div class="callout-h">${ic(icon)}<span>${title}</span></div><div class="callout-b">${bodyHtml}</div></div>`;
function noteBlock(bucket, key, type, id) {
  const text = noteOf(bucket, key);
  if (!text) return '';
  return `<div class="callout note"><div class="callout-h">${ic('pencil')}<span>Моя заметка</span><button class="link" data-action="note" data-type="${type}" data-id="${esc(id)}">изменить</button></div><div class="callout-b pre">${esc(text)}</div></div>`;
}
function agentBlocks(type, id) {
  const items = itemsFor(type, id);
  if (!items.length) return '';
  return items.map(i => (isAnswered(i)
    ? `<div class="callout agent"><div class="callout-h">${ic('chat')}<span>Ответ агента</span><span class="callout-q">на вопрос: ${esc(clip(i.userQuestion, 110))}</span></div><div class="callout-b md">${md(i.agentAnswer || '')}</div></div>`
    : `<div class="pending-line">${ic('clock')}<span>В очереди у агента: «${esc(clip(i.userQuestion, 130))}»</span></div>`)).join('');
}
/* Pronunciation tip (pron_tip) — stress marks are rendered inline right on the term/word itself. */
function pronLine(x) {
  if (!x.pron_tip) return '';
  // Tips name single letters ("ћ ≈ ..."): in Latin mode show the Latin letter first.
  const tip = isLat() ? String(x.pron_tip || '').replace(/[ђљњћџЂЉЊЋЏ](?=\s*[≈=])/g, m => `${toLat(m)} (${m})`) : (x.pron_tip || '');
  return `<div class="pron" title="Подсказка по произношению">${ic('sound')}<span class="pron-tip">${esc(tip)}</span></div>`;
}
const askBtn = (type, id, label = 'Уточнить у агента') => `<button class="btn agent" data-action="ask" data-type="${type}" data-id="${esc(id)}">${ic('chat')}<span>${label}</span></button>`;
const noteBtn = (type, id, has) => `<button class="btn ghost" data-action="note" data-type="${type}" data-id="${esc(id)}">${ic('pencil')}<span>${has ? 'Изменить заметку' : 'Заметка'}</span></button>`;
const emptyState = (title, text, actions = '') => `<div class="empty"><h3>${title}</h3><p>${text}</p>${actions ? `<div class="empty-actions">${actions}</div>` : ''}</div>`;

/* ───────────────────────── routing ───────────────────────── */
function hashOf() {
  const scope = S.areaId === 'ALL' ? 'all' : 'a' + S.areaId + (S.subId ? '/s' + S.subId : '');
  return `#/${scope}/${S.view}`;
}
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!parts.length) return null;
  const out = { areaId: 'ALL', subId: null, view: 'terms' };
  for (const p of parts) {
    if (p === 'all') out.areaId = 'ALL';
    else if (/^a\d+$/.test(p) && S.areaById[p.slice(1)]) out.areaId = p.slice(1);
    else if (/^s\d+$/.test(p) && S.subById[p.slice(1)]) out.subId = p.slice(1);
    else if (VIEWS.some(v => v.id === p)) out.view = p;
  }
  if (out.subId) {
    const s = S.subById[out.subId];
    if (out.areaId === 'ALL' || s.areaId !== out.areaId) out.areaId = s.areaId;
  }
  return out;
}
function applyRoute(r) {
  cancelCheatScrollLock();
  S.areaId = r.areaId; S.subId = r.subId || null; S.view = r.view;
  if (S.areaId !== 'ALL') S.expanded.add(S.areaId);
}
function go(p, opts = {}) {
  cancelCheatScrollLock();
  const before = scopeKey();
  if ('areaId' in p) {
    S.areaId = p.areaId; S.subId = p.subId || null;
    if (S.areaId !== 'ALL') { S.expanded.add(S.areaId); LS.set('expanded', [...S.expanded]); }
  } else if ('subId' in p) S.subId = p.subId;
  if (p.view) S.view = p.view;
  if (scopeKey() !== before) {
    if (!opts.keepSearch) { S.tv.search = ''; S.wv.search = ''; QV.search = ''; }
    QV.key = null; QV.all = null; QV.ids = [];
  }
  const h = hashOf();
  if (location.hash !== h) { if (opts.replace) history.replaceState(null, '', h); else history.pushState(null, '', h); }
  LS.set('last', { areaId: S.areaId, subId: S.subId, view: S.view });
  document.body.classList.remove('sb-open');
  syncInert();
  render();
  if (!opts.keepScroll) window.scrollTo(0, 0);
}

/* ───────────────────────── top bar ───────────────────────── */
function refreshTopbar() {
  document.documentElement.dataset.theme = S.theme;
  document.documentElement.dataset.script = S.script;
  $$('#script-seg button').forEach(b => { const on = b.dataset.script === S.script; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const br = $('#btn-ru');
  if (br) {
    br.classList.toggle('on', S.showRu);
    br.setAttribute('aria-pressed', String(S.showRu));
    br.title = S.showRu ? 'Скрыть перевод на русский (T)' : 'Показать перевод на русский (T)';
  }
  const pill = $('#status-pill');
  if (pill) {
    const on = S.mode === 'server' && S.online;
    pill.className = 'status-pill ' + (on ? 'on' : 'off');
    pill.querySelector('span').textContent = on ? 'Локальный сервер подключён' : 'Автономный режим';
    pill.title = on ? 'Очередь, заметки и прогресс сохраняются в папку local_state/' : (S.mode === 'server' ? 'Сервер не отвечает. Изменения сохранены в браузере и уйдут на сервер после подключения.' : 'Данные сохраняются только в этом браузере. Запустите python3 scripts/study_server.py');
  }
  const p = pendingCount(), a = answeredCount();
  const fresh = S.inbox.some(i => isAnswered(i) && !S.seen.has(i.id));
  const bp = $('#badge-pending'), ba = $('#badge-answered');
  if (bp) { bp.textContent = p; bp.hidden = !p; bp.title = `Ожидают ответа: ${p}`; }
  if (ba) { ba.textContent = a; ba.hidden = !a; ba.title = `С ответом: ${a}`; ba.classList.toggle('fresh', fresh); }
  const ib = $('#inbox-btn');
  if (ib) ib.setAttribute('aria-label', `Вопросы агенту: ожидают ${p}, с ответом ${a}`);
  const th = $('#btn-theme');
  if (th) { th.innerHTML = ic(S.theme === 'dark' ? 'sun' : 'moon'); th.title = S.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'; }
  const bt = $('#brand-title');
  if (bt) { bt.textContent = sr('Возачки испит'); bt.lang = L(); }
  const tb = $('#tab-inbox-badge');
  if (tb) { tb.textContent = p || a || ''; tb.hidden = !(p || a); }
}

/* ───────────────────────── sidebar ───────────────────────── */
function sidebarAreasHtml() {
  const raw = String(S.sbFilter || '').trim(), q = norm(raw), tot = S.totalQ;
  if (!q) {
    return `<button class="area-all${S.areaId === 'ALL' ? ' active' : ''}" data-action="go-area" data-area="ALL">
        <span class="area-num">∑</span><span class="area-name">Все области</span><span class="count">${nf(tot)}</span>
      </button>
      ${S.areas.map(a => areaItem(a)).join('')}`;
  }
  const isAreaNum = /^\d+$/.test(raw);
  const isSubNum = /^\d+\.\d*$/.test(raw);
  const numVal = isAreaNum ? Number(raw) : null;
  const subParts = isSubNum ? raw.split('.') : null;
  const matchSubNo = no => {
    if (!isSubNum) return false;
    const [aPart, sPart] = String(no).split('.');
    if (Number(aPart) !== Number(subParts[0])) return false;
    return !subParts[1] || (sPart && sPart.startsWith(subParts[1]));
  };
  const items = [];
  for (const a of S.areas) {
    const aHit = isAreaNum
      ? a.order === numVal
      : (!isSubNum && norm(a.name_cyr + ' ' + ruLookup(a.name_cyr)).includes(q));
    const subHits = a.subcategories.filter(s => (isSubNum
      ? matchSubNo(s.no)
      : (!isAreaNum && norm(s.name_cyr + ' ' + ruLookup(s.name_cyr)).includes(q))));
    if (aHit || subHits.length) items.push(areaItem(a, aHit ? a.subcategories : subHits, true));
  }
  return items.length ? items.join('') : `<p class="sb-empty">Нет тем по запросу «${esc(raw)}»</p>`;
}
function fillSidebarAreas() {
  const el = $('#sb-areas');
  if (el) el.innerHTML = sidebarAreasHtml();
}
const fillSidebarAreasSoon = debounce(fillSidebarAreas, 100);
function renderSidebar() {
  const sb = $('#sidebar'); if (!sb || S.mode === 'boot') return;
  const st = S.stats, tot = S.totalQ, done = st.all.done, bad = done - st.all.ok;
  const pct = tot ? Math.round((done / tot) * 100) : 0;
  sb.innerHTML = `
    <div class="sb-progress">
      <div class="sb-kicker"><span>Общий прогресс</span><span>${pct}%</span></div>
      <div class="sb-num"><b>${nf(done)}</b><span> / ${nf(tot)}</span></div>
      ${bar(st.all.ok, bad, tot, `Решено ${done} из ${tot}`)}
      <div class="sb-legend"><span class="lg ok">верно ${nf(st.all.ok)}</span><span class="lg bad">ошибок ${nf(bad)}</span><span class="lg mk">закладок ${nf(st.marked)}</span></div>
    </div>
    <label class="sb-search">${ic('search')}<input id="sb-filter" type="search" placeholder="Найти область или тему…" value="${esc(S.sbFilter)}" autocomplete="off" aria-label="Фильтр областей и тем"></label>
    <nav class="areas" id="sb-areas" aria-label="Области экзамена">${sidebarAreasHtml()}</nav>
    <p class="sb-foot">14 областей · 89 подобластей в порядке eUprava. Метка «лекция» — тема без экзаменационных вопросов.</p>`;
}
function areaItem(a, forceSubs, forceOpen) {
  const st = S.stats.area[a.id] || { done: 0, ok: 0 };
  const open = forceOpen || S.expanded.has(a.id), active = S.areaId === a.id, lecture = !a.questionCount;
  const name = sr(a.name_cyr), nameRu = ruOf(a.name_cyr);
  const subs = forceSubs || a.subcategories;
  return `<div class="area${active ? ' active' : ''}${active && !S.subId ? ' exact' : ''}${open ? ' open' : ''}${lecture ? ' lecture' : ''}">
    <div class="area-row">
      <button class="area-btn" data-action="go-area" data-area="${a.id}" title="${esc(nameRu ? name + ' — ' + nameRu : name)}">
        <span class="area-num">${String(a.order).padStart(2, '0')}</span>
        <span class="area-names"><span class="area-name sr" lang="${L()}">${esc(name)}</span>${nameRu ? `<span class="tr-ru sb-ru">${esc(nameRu)}</span>` : ''}</span>
        ${lecture ? '<span class="tag lecture" title="В eUprava нет вопросов по этой области — только лекционный материал">лекция</span>' : `<span class="count">${nf(a.questionCount)}</span>`}
      </button>
      ${forceOpen ? '' : `<button class="area-toggle" data-action="toggle-area" data-area="${a.id}" aria-expanded="${open}" aria-label="${open ? 'Свернуть' : 'Показать'} подобласти (${a.subcategories.length})">${ic('chevR')}</button>`}
    </div>
    ${lecture ? '' : `<div class="area-progress">${bar(st.ok, st.done - st.ok, a.questionCount)}<span>${st.done}/${a.questionCount}</span></div>`}
    ${open ? `<ul class="subs">${subs.map(subItem).join('')}</ul>` : ''}
  </div>`;
}
function subItem(s) {
  const st = S.stats.sub[s.id] || { done: 0, ok: 0 };
  const lecture = !s.questionCount, active = S.subId === s.id;
  const name = sr(s.name_cyr), nameRu = ruOf(s.name_cyr);
  const full = lecture ? '' : (st.done >= s.questionCount ? ' full' : '');
  return `<li><button class="sub${active ? ' active' : ''}${lecture ? ' lecture' : ''}" data-action="go-sub" data-area="${s.areaId}" data-sub="${s.id}" title="${esc(nameRu ? name + ' — ' + nameRu : name)}">
    <span class="sub-no">${s.no}</span>
    <span class="sub-names"><span class="sub-name sr" lang="${L()}">${esc(name)}</span>${nameRu ? `<span class="tr-ru sb-ru">${esc(nameRu)}</span>` : ''}</span>
    ${lecture ? '<span class="tag lecture" title="В eUprava нет вопросов по этой теме — только лекционный материал">лекция</span>' : `<span class="count${full}">${st.done ? st.done + '/' : ''}${s.questionCount}</span>`}
  </button></li>`;
}

/* ───────────────────────── main: header + tabs ───────────────────────── */
function scopeStatsHtml() {
  const a = curArea(), s = curSub();
  const total = scopeQCount();
  const st = s ? (S.stats.sub[s.id] || { done: 0, ok: 0 }) : a ? (S.stats.area[a.id] || { done: 0, ok: 0 }) : S.stats.all;
  const parts = [];
  if (!a) parts.push('14 областей', '89 подобластей');
  else if (!s) parts.push(`${a.subcategories.length} ${plural(a.subcategories.length, ['подобласть', 'подобласти', 'подобластей'])}`);
  parts.push(`<b>${nf(total)}</b> ${plural(total, Q_WORDS)} eUprava`);
  let prog = '';
  if (total) {
    const pct = Math.round((st.done / total) * 100);
    prog = `<div class="scope-prog">${bar(st.ok, st.done - st.ok, total)}<span>решено <b>${nf(st.done)}</b> из ${nf(total)} · ${pct}%${st.done ? ` · ошибок ${st.done - st.ok}` : ''}</span></div>`;
  }
  return `<div class="scope-meta">${parts.map(p => `<span>${p}</span>`).join('')}</div>${prog}`;
}
function updateScopeStats() { const el = $('#scope-stats'); if (el) el.innerHTML = scopeStatsHtml(); }
function contextHeader() {
  if (S.view === 'inbox') return `<header class="ctx"><div class="eyebrow">Очередь уточнений</div><h1 class="ctx-title ru">Вопросы агенту</h1><p class="ctx-lead">Подключите своего агента для ответа прямо в карточке. Здесь хранятся только вопросы, которые вы добавили в очередь.</p></header>`;
  if (S.view === 'cheats') return `<header class="ctx"><div class="eyebrow">Все области</div><h1 class="ctx-title ru">Шпаргалки</h1><p class="ctx-lead">Главные ловушки экзамена в сравнительных таблицах. Каждая строка сверена с ЗОБС и билетами eUprava.</p></header>`;
  if (S.view === 'signs') return `<header class="ctx"><div class="eyebrow">Область 8 · Саобраћајна сигнализација</div><h1 class="ctx-title ru">Дорожные знаки Сербии</h1><p class="ctx-lead">Официальные иллюстрации МВД Сербии (eUprava) по всем 7 группам сигнализации: перевод, точная формулировка билета, ловушки и режим самопроверки.</p></header>`;
  const a = curArea(), s = curSub();
  const crumbs = [`<button class="crumb" data-action="go-area" data-area="ALL">Все области</button>`];
  if (a) crumbs.push(`<button class="crumb" data-action="go-area" data-area="${a.id}">Область ${a.order} из 14</button>`);
  if (s) crumbs.push(`<span class="crumb cur">Подобласть ${s.no}</span>`);
  const full = s ? s.name_cyr : a ? a.name_cyr : '';
  const fullRu = a ? ruOf(full) : '';
  const title = a
    ? `<h1 class="ctx-title ctx-topic${full.length > 64 ? ' long' : ''}">${srH(full)}${fullRu ? `<span class="tr-ru ctx-title-ru">${esc(fullRu)}</span>` : ''}</h1>`
    : '<h1 class="ctx-title ru">Все области экзамена</h1>';
  const lecture = !scopeQCount();
  const type = s ? 'subarea' : 'area', id = s ? s.id : a ? a.id : '';
  const nkey = s ? 's' + s.id : a ? 'a' + a.id : '';
  const actions = a ? `<div class="ctx-actions">${askBtn(type, id)}${noteBtn(type, id, !!noteOf('subareas', nkey))}</div>` : '';
  return `<header class="ctx">
    <nav class="crumbs" aria-label="Путь">${crumbs.join(`<span class="crumb-sep">${ic('chevR')}</span>`)}</nav>
    <div class="ctx-row">${title}${actions}</div>
    <div id="scope-stats">${scopeStatsHtml()}</div>
    ${lecture ? `<div class="lecture-note">${ic('book')}<span><b>Лекционная тема.</b> В официальной базе eUprava по ней 0 экзаменационных вопросов. Термины и слова остаются полезными, а билеты ищите в соседних темах.</span></div>` : ''}
    ${a ? noteBlock('subareas', nkey, type, id) + agentBlocks(type, id) : ''}
  </header>`;
}
function syncTopicTitle() {
  const title = $('.ctx-topic');
  if (!title) return;
  const button = $('button', title);
  const long = $$('.sr, .ctx-title-ru', title).some(el =>
    el.scrollHeight > 2 * parseFloat(getComputedStyle(el).lineHeight) + 1);
  if (long && !button) {
    const toggle = document.createElement('button');
    toggle.dataset.action = 'toggle-title';
    toggle.setAttribute('aria-expanded', String(S.openTitle === scopeKey()));
    toggle.append(...title.children);
    toggle.insertAdjacentHTML('beforeend', ic('chevD'));
    title.append(toggle);
  } else if (!long && button) {
    title.replaceChildren(...$$('span', button));
  }
}
const titleObserver = window.ResizeObserver && new ResizeObserver(syncTopicTitle);
function tabsBar() {
  const counts = { terms: scopeTerms().length, words: scopeWords().length, signs: S.signs.length, questions: scopeQCount() };
  const p = pendingCount(), an = answeredCount();
  return `<nav class="tabs" role="tablist" aria-label="Разделы">${VIEWS.map(v => {
    let badge = '';
    if (v.id in counts) badge = `<span class="tab-count">${nf(counts[v.id])}</span>`;
    if (v.id === 'inbox') badge = `<span class="tab-count agent" id="tab-inbox-badge"${p || an ? '' : ' hidden'}>${p || an || ''}</span>`;
    return `<button class="tab${S.view === v.id ? ' on' : ''}" role="tab" aria-selected="${S.view === v.id}" data-action="set-view" data-view="${v.id}">${ic(v.icon)}<span>${v.label}</span>${badge}</button>`;
  }).join('')}</nav>`;
}
function render() {
  if (S.mode === 'boot') return;
  renderSidebar();
  renderMain();
  refreshTopbar();
}
function renderMain() {
  const m = $('#main');
  const views = { terms: termsView, words: wordsView, signs: signsView, questions: questionsView, cheats: cheatsView, inbox: inboxView };
  m.innerHTML = `<div class="page">${contextHeader()}${tabsBar()}<section class="view view-${S.view}" id="view">${views[S.view]()}</section></div>`;
  titleObserver?.disconnect();
  const topic = $('.ctx-topic', m);
  if (topic) {
    syncTopicTitle();
    titleObserver?.observe(topic);
  }
  const tabs = $('.tabs', m), activeTab = tabs && $('.tab.on', tabs);
  if (tabs && activeTab && tabs.scrollWidth > tabs.clientWidth) {
    tabs.scrollLeft = Math.max(0, activeTab.offsetLeft - (tabs.clientWidth - activeTab.offsetWidth) / 2);
  }
  if (S.view === 'terms') fillTerms();
  else if (S.view === 'words') fillWords();
  else if (S.view === 'signs') fillSigns();
  else if (S.view === 'questions') afterQuestions();
  else if (S.view === 'cheats') syncCheatNav();
  else if (S.view === 'inbox') markSeen();
}
/* Re-render without losing scroll or the user's place (used after background updates). */
function softRender() {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

/* ───────────────────────── view: terms ───────────────────────── */
function termsView() {
  const list = scopeTerms();
  const n = { all: list.length, trap: list.filter(t => t.trap).length, noted: list.filter(t => noteOf('terms', t.id)).length, own: list.filter(t => t.custom).length };
  const chip = (id, label) => `<button class="chip${S.tv.filter === id ? ' on' : ''}" data-action="t-filter" data-f="${id}">${label}<i>${n[id]}</i></button>`;
  return `<div class="toolbar">
      <label class="field">${ic('search')}<input id="t-search" type="search" placeholder="Найти термин: ћирилица, latinica или перевод" value="${esc(S.tv.search)}" autocomplete="off"></label>
      <div class="chips">${chip('all', 'Все')}${chip('trap', 'С ловушкой')}${chip('noted', 'С заметками')}${n.own ? chip('own', 'Мои') : ''}</div>
      <button class="btn" data-action="add-term">${ic('plus')}<span>Добавить свой термин</span></button>
    </div>
    <div id="t-body"></div>`;
}
function fillTerms() {
  const body = $('#t-body'); if (!body) return;
  const s = norm(S.tv.search);
  const pass = { all: () => true, trap: t => !!t.trap, noted: t => !!noteOf('terms', t.id), own: t => !!t.custom }[S.tv.filter] || (() => true);
  const all = scopeTerms();
  const list = all.filter(t => pass(t) && (!s || norm([t.cyr, t.lat, t.ru, t.meaning, t.rule].join(' ')).includes(s)));
  if (!list.length) {
    body.innerHTML = all.length
      ? emptyState('Ничего не найдено', 'Измените запрос или сбросьте фильтр.', `<button class="btn" data-action="t-clear">Сбросить фильтры</button>`)
      : emptyState('В этой теме пока нет терминов', 'Отдельные термины заведены не для каждой подобласти. Посмотрите термины всей области или добавьте свой.',
        `${S.subId ? `<button class="btn" data-action="go-area" data-area="${S.areaId}" data-view="terms">Термины всей области</button>` : ''}<button class="btn" data-action="add-term">${ic('plus')}<span>Добавить свой термин</span></button>`);
    return;
  }
  let html = '', group = null;
  for (const t of list) {
    if (t.group !== group) { group = t.group; html += `<h2 class="group-h">${esc(group || 'Термины')}</h2>`; }
    html += termCard(t);
  }
  body.innerHTML = `<div class="term-list">${html}</div>`;
}
function termCard(t) {
  const url = lawUrl(t.rule);
  const examples = (t.examples || []).filter(Boolean);
  return `<article class="card term" id="term-${esc(t.id)}">
    <header class="term-head">
      <div class="term-names">
        <h3 class="term-title sr" lang="${L()}">${esc(srStressed(t))}</h3>
        <div class="term-sub"><span class="sr alt" lang="${Lalt()}">${esc(srAltStressed(t))}</span><span class="sep">—</span><span class="term-ru">${esc(t.ru || '')}</span></div>
        ${pronLine(t)}
      </div>
      <div class="term-tags">
        ${t.custom ? '<span class="tag own">своё</span>' : ''}
        ${t.rule ? (url ? `<a class="rule" href="${esc(url)}" target="_blank" rel="noopener" title="Открыть статью закона на paragraf.rs">${ic('scale')}<span>${esc(t.rule)}</span>${ic('ext')}</a>` : `<span class="rule plain">${esc(t.rule)}</span>`) : ''}
      </div>
    </header>
    ${t.meaning ? `<p class="term-meaning">${inlineFmt(t.meaning)}</p>` : ''}
    ${t.etymology ? callout('etym', 'Этимология и мнемоника', inlineFmt(t.etymology), 'bulb') : ''}
    ${t.trap ? callout('trap', 'Ловушка экзамена', inlineFmt(t.trap), 'warn') : ''}
    ${examples.length ? `<div class="examples"><div class="examples-h">Из экзаменационных билетов</div><ul>${examples.map(e => `<li class="sr" lang="${L()}">${withQrefs(esc(srMix(e)))}</li>`).join('')}</ul></div>` : ''}
    ${noteBlock('terms', t.id, 'term', t.id)}${agentBlocks('term', t.id)}
    <footer class="card-actions">${askBtn('term', t.id)}${noteBtn('term', t.id, !!noteOf('terms', t.id))}
      ${t.custom ? `<button class="btn ghost danger" data-action="del-term" data-id="${esc(t.rawId)}">${ic('trash')}<span>Удалить</span></button>` : ''}</footer>
  </article>`;
}

/* ───────────────────────── view: words ───────────────────────── */
function wordSearchText(w) {
  return norm([w.cyr, w.lat, w.ru, ...(w.forms || [])].join(' '));
}
function exactWordMatch(w, query) {
  return w.forms?.some(form => norm(form) === query) || norm(w.cyr) === query;
}
function wordsView() {
  const list = scopeWords();
  const cnt = c => list.filter(w => w.cat === c).length;
  const chip = (id, label, n) => `<button class="chip${S.wv.cat === id ? ' on' : ''}" data-action="w-cat" data-c="${id}">${label}<i>${n}</i></button>`;
  return `<div class="toolbar">
      <label class="field">${ic('search')}<input id="w-search" type="search" placeholder="Найти слово или перевод" value="${esc(S.wv.search)}" autocomplete="off"></label>
      <div class="chips">${chip('all', 'Все', list.length)}${Object.keys(CAT_LABEL).map(c => chip(c, CAT_LABEL[c], cnt(c))).join('')}</div>
      <div class="seg small" role="group" aria-label="Сортировка">
        <button class="${S.wv.sort === 'freq' ? 'on' : ''}" data-action="w-sort" data-s="freq">По частоте</button>
        <button class="${S.wv.sort === 'abc' ? 'on' : ''}" data-action="w-sort" data-s="abc">По алфавиту</button>
      </div>
      <button class="btn" data-action="add-word">${ic('plus')}<span>Добавить слово</span></button>
    </div>
    <div id="w-body"></div>`;
}
function fillWords() {
  const body = $('#w-body'); if (!body) return;
  const s = norm(S.wv.search.trim());
  const all = scopeWords();
  let list = all.filter(w => (S.wv.cat === 'all' || w.cat === S.wv.cat) && (!s || wordSearchText(w).includes(s) || norm([w.etym, w.ex].join(' ')).includes(s)));
  list = list.slice().sort(S.wv.sort === 'abc'
    ? (a, b) => String(a.cyr).localeCompare(String(b.cyr), 'sr')
    : (a, b) => (b.custom ? 1 : 0) - (a.custom ? 1 : 0) || (b.freq_all || 0) - (a.freq_all || 0));
  if (s) list.sort((a, b) => exactWordMatch(b, s) - exactWordMatch(a, s));
  if (!list.length) {
    body.innerHTML = all.length
      ? emptyState('Ничего не найдено', 'Измените запрос или выберите другую категорию.', `<button class="btn" data-action="w-clear">Сбросить фильтры</button>`)
      : emptyState('В этой теме пока нет слов', 'Слова привязаны к темам, где они встречаются в билетах. Откройте словарь всей области.',
        `${S.subId ? `<button class="btn" data-action="go-area" data-area="${S.areaId}" data-view="words">Словарь всей области</button>` : ''}<button class="btn" data-action="add-word">${ic('plus')}<span>Добавить слово</span></button>`);
    return;
  }
  const cat = S.wordCats.find(c => c.id === S.wv.cat);
  const max = Math.log(1 + Math.max(1, ...S.words.map(w => w.freq_all || 0)));
  body.innerHTML = `${cat ? `<p class="cat-lead"><b>${esc(cat.title)}.</b> ${esc(cat.description)}</p>` : ''}
    <ul class="words card">${list.map(w => wordRow(w, max)).join('')}</ul>
    <p class="foot-note">Число «×N» учитывает формы слова в текстах ${nf(S.totalQ)} вопросов и вариантах ответов.</p>`;
}
function wordRow(w, max) {
  const f = w.freq_all || 0;
  const pct = f ? Math.max(6, Math.round((Math.log(1 + f) / max) * 100)) : 0;
  return `<li class="word" id="word-${w._i}">
    <div class="word-main">
      <div class="word-sr sr" lang="${L()}">${esc(srStressed(w))}</div>
      <div class="word-alt sr alt" lang="${Lalt()}">${esc(srAltStressed(w))}</div>
    </div>
    <div class="word-body">
      <div class="word-ru">${esc(w.ru || '')}</div>
      ${pronLine(w)}
      ${w.etym ? `<div class="word-etym">${esc(w.etym)}</div>` : ''}
      ${w.ex ? `<div class="word-ex sr" lang="${L()}">${esc(srMix(w.ex))}</div>` : ''}
      ${noteBlock('words', w.key, 'word', w.key)}${agentBlocks('word', w.key)}
    </div>
    <div class="word-side">
      <div class="word-tags">
        ${w.custom ? '<span class="tag own">своё</span>' : (f ? `<span class="freq" title="Встречается ${f} раз в текстах всех вопросов"><b>×${nf(f)}</b><i><u style="width:${pct}%"></u></i></span>` : '<span class="tag" title="Разговорное или практическое слово — в текстах билетов eUprava не встречается или используется официальный синоним">практика</span>')}
        <span class="tag cat-${esc(w.cat)}">${esc(CAT_TAG[w.cat] || w.cat || '')}</span>
      </div>
      <div class="row-actions">
        <button class="icon-btn agent" data-action="ask" data-type="word" data-id="${esc(w.key)}" title="Уточнить у агента" aria-label="Уточнить у агента">${ic('chat')}</button>
        <button class="icon-btn" data-action="note" data-type="word" data-id="${esc(w.key)}" title="Заметка" aria-label="Заметка">${ic('pencil')}</button>
        ${w.custom ? `<button class="icon-btn danger" data-action="del-word" data-id="${esc(w.rawId)}" title="Удалить" aria-label="Удалить">${ic('trash')}</button>` : ''}
      </div>
    </div>
  </li>`;
}

/* ───────────────────────── view: signs ───────────────────────── */
function signCatOf(id) { return S.signCats.find(c => c.id === id); }
function filteredSigns() {
  const s = norm(S.sv.search);
  let list = S.signs.filter(x => {
    if (S.sv.cat !== 'all' && x.cat !== S.sv.cat) return false;
    if (S.sv.onlyTrap && !x.trap) return false;
    if (!s) return true;
    return norm([x.title_ru, x.ru, x.cyr, x.lat, x.usage, x.trap, x.subtag, String(x.qId)].join(' ')).includes(s);
  });
  if (S.sv.mode === 'quiz' && Array.isArray(S.sv.order)) {
    const pos = new Map(S.sv.order.map((id, i) => [id, i]));
    list = list.slice().sort((a, b) => (pos.get(a.id) ?? 9999) - (pos.get(b.id) ?? 9999));
  }
  return list;
}
function allVisibleRevealed(list) {
  const items = list || filteredSigns();
  return items.length > 0 && items.every(x => S.sv.revealed.has(x.id));
}
function syncRevealAllBtn(list) {
  const b = $('#s-reveal-all');
  if (!b) return;
  const items = list || filteredSigns();
  const allOpen = allVisibleRevealed(items);
  b.disabled = !items.length;
  b.setAttribute('aria-pressed', String(allOpen));
  b.textContent = allOpen ? 'Скрыть все' : 'Показать все';
}
function signsView() {
  if (!S.signs.length) {
    return emptyState('Каталог знаков не загружен', 'Убедитесь, что доступен файл <code>data/signs_all.json</code>.', `<button class="btn" data-action="retry-boot">Обновить страницу</button>`);
  }
  const cnt = c => S.signs.filter(x => x.cat === c).length;
  const trapCnt = S.signs.filter(x => (S.sv.cat === 'all' || x.cat === S.sv.cat) && x.trap).length;
  const chip = (id, label, n) => `<button class="chip${S.sv.cat === id ? ' on' : ''}" data-action="s-cat" data-c="${id}" aria-pressed="${S.sv.cat === id}">${esc(label)}<i>${n}</i></button>`;
  const quiz = S.sv.mode === 'quiz';
  const allOpen = quiz && allVisibleRevealed();
  return `<div class="toolbar s-toolbar">
      <div class="seg" role="group" aria-label="Режим изучения знаков">
        <button class="${!quiz ? 'on' : ''}" id="s-mode-catalog" data-action="s-mode" data-m="catalog" aria-pressed="${!quiz}">${ic('list')}<span>Каталог</span></button>
        <button class="${quiz ? 'on' : ''}" id="s-mode-quiz" data-action="s-mode" data-m="quiz" aria-pressed="${quiz}" title="Скрывает названия и переводы — проверяйте себя по картинке">${ic('eye')}<span>Самопроверка</span></button>
      </div>
      <label class="field">${ic('search')}<input id="s-search" type="search" placeholder="Найти знак: название, ћирилица, latinica или qId" value="${esc(S.sv.search)}" autocomplete="off"></label>
      <button class="chip${S.sv.onlyTrap ? ' on' : ''}" data-action="s-trap" id="s-trap-btn" aria-pressed="${S.sv.onlyTrap}">${ic('warn')}<span>С ловушкой</span><i id="s-trap-cnt">${trapCnt}</i></button>
      ${quiz ? `<button class="btn ghost" id="s-shuffle-btn" data-action="s-shuffle" title="Перемешать карточки">${ic('shuffle')}<span>Перемешать</span></button>
      <button class="btn ghost" id="s-reveal-all" data-action="s-reveal-all" aria-pressed="${allOpen}">${allOpen ? 'Скрыть все' : 'Показать все'}</button>` : ''}
      <div class="chips s-cats">${chip('all', 'Все', S.signs.length)}${S.signCats.map(c => chip(c.id, c.label, cnt(c.id))).join('')}</div>
    </div>
    <div id="s-body"></div>`;
}
function signGuideHtml(cat) {
  const g = cat || S.signGuide;
  if (!g) return '';
  const rules = Array.isArray(g.rules) ? g.rules : (g.rule ? [g.rule] : []);
  const traps = Array.isArray(g.traps) ? g.traps : [];
  if (!rules.length && !traps.length) return '';
  const isOpen = !!cat;
  return `<details class="sign-guide card"${isOpen ? ' open' : ''}>
    <summary class="sign-guide-sum">
      ${ic('bulb')}
      <span class="sign-guide-title">${esc(g.title || 'Особенности использования и ловушки')}</span>
      <span class="sign-guide-sub">${rules.length ? `правила (${rules.length})` : ''}${rules.length && traps.length ? ' · ' : ''}${traps.length ? `ловушки (${traps.length})` : ''}</span>
      ${ic('chevD', 'sign-guide-chev')}
    </summary>
    <div class="sign-guide-cols">
      ${rules.length ? `<div class="sg-col sg-rules"><div class="sg-col-h">${ic('book')}<span>Особенности использования</span></div><ul>${rules.map(r => `<li>${inlineFmt(r)}</li>`).join('')}</ul></div>` : ''}
      ${traps.length ? `<div class="sg-col sg-traps"><div class="sg-col-h">${ic('warn')}<span>Ловушки экзамена</span></div><ul>${traps.map(t => `<li>${inlineFmt(t)}</li>`).join('')}</ul></div>` : ''}
    </div>
  </details>`;
}
function fillSigns() {
  const body = $('#s-body'); if (!body) return;
  const tc = $('#s-trap-cnt');
  if (tc) tc.textContent = S.signs.filter(x => (S.sv.cat === 'all' || x.cat === S.sv.cat) && x.trap).length;
  const list = filteredSigns();
  syncRevealAllBtn(list);
  if (!list.length) {
    body.innerHTML = emptyState('Знаки не найдены', 'Попробуйте другой запрос или сбросьте фильтры.', `<button class="btn" data-action="s-clear">Сбросить фильтры</button>`);
    return;
  }
  const cat = signCatOf(S.sv.cat);
  const quiz = S.sv.mode === 'quiz';
  const guide = signGuideHtml(cat);
  const quizBanner = quiz ? `<div class="how">${ic('eye')}<span>Режим самопроверки: сначала вспомните значение знака, затем нажмите <b>«Показать значение»</b>. Кнопка <code>qId</code> открывает официальный билет eUprava.</span></div>` : '';
  body.innerHTML = `${guide}${quizBanner}
    <div class="signs-grid">${list.map(signCard).join('')}</div>
    <p class="foot-note">Показано ${nf(list.length)} из ${nf(S.signs.length)} знаков · Официальные иллюстрации eUprava (Область 8 «Саобраћајна сигнализација»).</p>`;
}
function signCard(s) {
  const cat = signCatOf(s.cat);
  const quiz = S.sv.mode === 'quiz';
  const open = !quiz || S.sv.revealed.has(s.id);
  const hasNote = !!noteOf('signs', s.id);
  const ans = ansOf(s.qId);
  const qCls = ans ? (ans.ok ? ' ok' : ' bad') : '';
  return `<article class="card sign-card${quiz && !open ? ' masked' : ''}" id="sign-${esc(s.id)}">
    <div class="sign-media">
      <button type="button" class="sign-img-btn" data-action="zoom" data-src="${esc(s.img)}" data-qid="${s.qId}" aria-label="Увеличить иллюстрацию (qId ${s.qId})" title="Нажмите, чтобы увеличить">
        <img class="sign-img" src="${esc(s.img)}" alt="${esc(open ? s.title_ru : 'Дорожный знак Сербии')}" loading="lazy" decoding="async">
      </button>
      <div class="sign-badges">
        <span class="tag scat-${esc(s.cat)}">${esc((cat && cat.tag) || s.cat)}</span>
        ${s.subtag ? `<span class="tag ssub">${esc(s.subtag)}</span>` : ''}
      </div>
      <button class="sign-qid${qCls}" data-action="open-q" data-qid="${s.qId}" title="Открыть официальный билет eUprava (qId ${s.qId})">qId ${s.qId}</button>
    </div>
    <div class="sign-body">
      ${open ? `
        <h3 class="sign-title">${esc(s.title_ru)}</h3>
        <p class="sign-ru">${inlineFmt(s.ru)}</p>
        <div class="sign-sr sr" lang="${L()}">${esc(sr(s.cyr, s.lat))}</div>
        ${s.usage ? `<div class="sign-usage">${ic('bulb')}<span><b>Использование:</b> ${inlineFmt(s.usage)}</span></div>` : ''}
        ${s.trap ? `<div class="sign-trap">${ic('warn')}<span><b>Ловушка:</b> ${inlineFmt(s.trap)}</span></div>` : ''}
        ${noteBlock('signs', s.id, 'sign', s.id)}${agentBlocks('sign', s.id)}
      ` : `
        <div class="sign-mask">
          <button class="btn primary" data-action="s-reveal" data-id="${esc(s.id)}">${ic('eye')}<span>Показать значение</span></button>
        </div>
      `}
    </div>
    <footer class="sign-foot">
      ${quiz && open ? `<button class="btn ghost" data-action="s-reveal" data-id="${esc(s.id)}">Скрыть</button>` : `<button class="btn ghost" data-action="open-q" data-qid="${s.qId}">${ic('exam')}<span>В билет</span></button>`}
      <span class="spacer"></span>
      <button class="icon-btn agent" data-action="ask" data-type="sign" data-id="${esc(s.id)}" title="Уточнить у агента" aria-label="Уточнить у агента">${ic('chat')}</button>
      <button class="icon-btn${hasNote ? ' on' : ''}" data-action="note" data-type="sign" data-id="${esc(s.id)}" title="${hasNote ? 'Изменить заметку' : 'Заметка'}" aria-label="Заметка">${ic('pencil')}</button>
    </footer>
  </article>`;
}
function refreshSignCard(id, restoreFocus) {
  const s = findSign(id);
  const el = s && document.getElementById('sign-' + s.id);
  if (el) {
    el.outerHTML = signCard(s);
    if (restoreFocus) {
      const btn = document.querySelector(`#sign-${CSS.escape(s.id)} [data-action="s-reveal"]`);
      if (btn) btn.focus({ preventScroll: true });
    }
  }
  syncRevealAllBtn();
}
function showSign(id) {
  const s = findSign(id);
  if (!s) { toast('Знак не найден', { kind: 'bad' }); return; }
  S.sv.search = ''; S.sv.cat = 'all'; S.sv.onlyTrap = false; S.sv.mode = 'catalog'; S.sv.order = null;
  go({ view: 'signs' }, { keepScroll: true });
  flash('#sign-' + CSS.escape(s.id));
}

/* ───────────────────────── view: questions ───────────────────────── */
const QFILTERS = [['all', 'Все'], ['todo', 'Неотвеченные'], ['bad', 'Ошибки'], ['marked', 'Закладки'], ['img', 'С картинками'], ['p3', 'По 3 балла']];
const qPass = {
  all: () => true,
  todo: q => !ansOf(q.qId),
  bad: q => { const r = ansOf(q.qId); return !!r && !r.ok; },
  marked: q => isMarked(q.qId),
  img: q => !!q.imageUrl,
  p3: q => q.Points === 3,
};
const qNorm = text => norm(ruKey(text).normalize('NFC').replace(/[ёЁ]/g, 'е'));
const qBlob = q => {
  if (q._n && q._nGen === S.ruGen) return q._n;
  const fields = [q.Text, ...q.Choices.map(c => c.Text)];
  if (S.ruMap) fields.push(...fields.map(ruLookup));
  fields.push(q.qId);
  q._nGen = S.ruGen;
  // Keep phrases within one question, answer, translation or identifier.
  return (q._n = fields.map(qNorm).join('\n'));
};
function searchQuestions(questions, query) {
  const s = qNorm(query);
  const id = /^qid\s*(\d+)$/.exec(s);
  if (id) return questions.filter(q => String(q.qId).includes(id[1]));
  return s ? questions.filter(q => qBlob(q).includes(s)) : questions;
}
function questionsView() {
  if (!scopeQCount()) {
    const a = curArea();
    const near = a ? a.subcategories.filter(s => s.questionCount) : [];
    return emptyState('В этой теме нет экзаменационных вопросов',
      'Это лекционная тема: в базе eUprava по ней 0 вопросов. Изучите термины и словарь или откройте тему с билетами.',
      near.slice(0, 6).map(s => `<button class="btn" data-action="go-sub" data-area="${s.areaId}" data-sub="${s.id}" data-view="questions"><span class="mono">${s.no}</span><span class="sr" lang="${L()}">${esc(clip(sr(s.name_cyr), 46))}</span><i class="btn-count">${s.questionCount}</i></button>`).join('')
      + `<button class="btn" data-action="go-area" data-area="ALL" data-view="questions">Все ${nf(S.totalQ)} вопросов</button>`);
  }
  return `<div class="toolbar q-toolbar">
      <div class="seg" role="group" aria-label="Режим">
        <button class="${QV.mode === 'focus' ? 'on' : ''}" data-action="q-mode" data-m="focus" title="По одному вопросу, как на экзамене">${ic('focus')}<span>Фокус-режим</span></button>
        <button class="${QV.mode === 'list' ? 'on' : ''}" data-action="q-mode" data-m="list" title="Список по ${PAGE} вопросов на странице">${ic('list')}<span>Список</span></button>
      </div>
      <label class="field">${ic('search')}<input id="q-search" type="search" placeholder="Поиск по тексту вопроса, ответам или qId" value="${esc(QV.search)}" autocomplete="off"></label>
      <div class="chips" id="q-chips"></div>
    </div>
    <div id="q-body"><div class="skeleton"><i></i><i></i><i></i></div></div>`;
}
function afterQuestions() {
  if (!scopeQCount()) return;
  if (QV.key !== scopeKey() || !QV.all) { loadQV(); return; }
  if (QV.wantQid != null) { applyQFilter(QV.wantQid); QV.wantQid = null; }
  updateQChips();
  fillQ();
}
async function loadQV() {
  const key = scopeKey(), tok = ++QV.token;
  QV.key = key; QV.all = null; QV.ids = [];
  try {
    const list = await loadScope(S.areaId, S.subId);
    if (tok !== QV.token) return;
    QV.all = list;
    QV.byId = new Map(list.map(q => [q.qId, q]));
    QV.idx = 0; QV.page = 0;
    applyQFilter(QV.wantQid);
    QV.wantQid = null;
    if (S.view === 'questions' && scopeKey() === key) { updateQChips(); fillQ(); }
  } catch (e) {
    if (tok !== QV.token) return;
    QV.key = null;
    const b = $('#q-body');
    if (b) b.innerHTML = emptyState('Не удалось загрузить вопросы', 'Проверьте, что запущен <code>python3 scripts/study_server.py</code>.', `<button class="btn" data-action="q-retry">Повторить</button>`);
  }
}
function applyQFilter(keepQid) {
  if (!QV.all) return;
  const cur = keepQid != null ? keepQid : QV.ids[QV.idx];
  const f = qPass[QV.filter] || qPass.all;
  QV.ids = searchQuestions(QV.all, QV.search).filter(f).map(q => q.qId);
  let i = QV.ids.indexOf(cur);
  if (i < 0 && keepQid != null && QV.byId.has(keepQid)) {
    QV.filter = 'all'; QV.search = '';
    const inp = $('#q-search'); if (inp) inp.value = '';
    QV.ids = QV.all.map(q => q.qId);
    i = QV.ids.indexOf(keepQid);
  }
  QV.idx = Math.max(0, i);
  QV.page = Math.floor(QV.idx / PAGE);
}
function updateQChips() {
  const el = $('#q-chips'); if (!el || !QV.all) return;
  const matches = searchQuestions(QV.all, QV.search);
  el.innerHTML = QFILTERS.map(([id, label]) => `<button class="chip${QV.filter === id ? ' on' : ''}" data-action="q-filter" data-f="${id}">${label}<i>${nf(matches.filter(qPass[id]).length)}</i></button>`).join('');
}
function fillQ() {
  const body = $('#q-body'); if (!body || !QV.all) return;
  if (!QV.ids.length) {
    body.innerHTML = emptyState('По этому фильтру вопросов нет', QV.filter === 'bad' ? 'Ошибок пока нет. Так держать.' : 'Измените фильтр или поисковый запрос.', `<button class="btn" data-action="q-clear">Показать все вопросы</button>`);
    return;
  }
  body.innerHTML = QV.mode === 'focus' ? focusHtml() : listHtml();
  if (QV.mode === 'focus') { syncFocusNav(); scrollJumper(false); }
}
function jbClass(qId, i) {
  const r = ansOf(qId);
  return 'jb' + (r ? (r.ok ? ' ok' : ' bad') : '') + (isMarked(qId) ? ' mk' : '') + (i === QV.idx ? ' cur' : '');
}
function checkLabel(count, need) {
  return `${ic('check')}<span>Проверить</span>${need > 1 ? `<i class="btn-count">${count}/${need}</i>` : ''}`;
}
function syncFocusNav() {
  const nav = $('#q-nav');
  if (!nav || !QV.ids.length) return;
  const n = QV.ids.length, i = QV.idx, q = QV.byId.get(QV.ids[i]);
  const done = !!ansOf(q.qId);
  const count = done ? 0 : QV.draft.get(q.qId)?.size || 0;
  $('[data-action="q-prev"]', nav).disabled = i === 0;
  $('.q-nav-pos', nav).innerHTML = `<b>${i + 1}</b><span> / ${nf(n)}</span>`;
  const action = $('.q-nav-action', nav);
  action.dataset.action = count ? 'q-check' : 'q-next';
  action.dataset.qid = q.qId;
  action.disabled = count ? count !== q.ChoicesReq : i === n - 1;
  action.classList.toggle('primary', count > 0 || (done && i < n - 1));
  action.innerHTML = count ? checkLabel(count, q.ChoicesReq)
    : `<span class="q-nav-lbl-full">Следующий</span><span class="q-nav-lbl-short">Далее</span>${ic('arrowR')}`;
}
function stickyHeaderOffset() {
  const topbar = $('#topbar'), tabs = $('.tabs');
  return (topbar ? topbar.offsetHeight : 0) + (tabs ? tabs.offsetHeight : 0) + 12;
}
function scrollToFocusCard(mode) {
  const card = $('#q-focus .card.q') || $('#q-focus');
  if (!card) return;
  const stickyH = stickyHeaderOffset();
  const rect = card.getBoundingClientRect();
  const shouldScroll = mode === 'jump'
    ? rect.top > window.innerHeight * 0.65
    : (rect.top < stickyH - 4 || rect.top > window.innerHeight * 0.55);
  if (shouldScroll) {
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - stickyH), behavior: 'smooth' });
  }
}
function focusHtml() {
  const n = QV.ids.length;
  const q = QV.byId.get(QV.ids[QV.idx]);
  const cells = QV.ids.map((id, i) => `<button class="${jbClass(id, i)}" data-action="q-jump" data-i="${i}" data-qid="${id}">${i + 1}</button>`).join('');
  return `<div class="jumper-wrap card">
      <div class="jumper-head">
        <span class="jumper-pos">Вопрос <b id="q-pos">${QV.idx + 1}</b> из ${nf(n)}</span>
        <span class="jumper-legend"><i class="lg ok">верно</i><i class="lg bad">ошибка</i><i class="lg mk">закладка</i></span>
        <label class="jump-n">Перейти к №<input id="jump-n" type="number" min="1" max="${n}" inputmode="numeric" placeholder="${QV.idx + 1}"></label>
      </div>
      <div class="jumper" id="jumper">${cells}</div>
    </div>
    <div id="q-focus">${questionHtml(q, QV.idx + 1, n, true)}</div>
    <nav class="q-nav" id="q-nav" aria-label="Навигация по билетам">
      <button class="btn" data-action="q-prev">${ic('arrowL')}<span class="q-nav-lbl-full">Предыдущий</span><span class="q-nav-lbl-short">Назад</span></button>
      <div class="q-nav-mid"><button class="q-nav-pos" data-action="q-scroll-jumper" title="Перейти к списку номеров вопросов"></button></div>
      <button class="btn q-nav-action"></button>
    </nav>
    <p class="kbd-hint"><kbd>←</kbd><kbd>→</kbd> листать · <kbd>1</kbd>–<kbd>6</kbd> выбрать · <kbd>Enter</kbd> проверить и дальше · <kbd>B</kbd> закладка · <kbd>T</kbd> перевод</p>`;
}
function pagerHtml() {
  const n = QV.ids.length, pages = Math.ceil(n / PAGE), p = QV.page;
  if (pages <= 1) return `<div class="pager"><span class="pager-info">Показаны все ${nf(n)}</span></div>`;
  const nums = new Set([0, 1, pages - 2, pages - 1, p - 1, p, p + 1].filter(x => x >= 0 && x < pages));
  let last = -1, btns = '';
  [...nums].sort((a, b) => a - b).forEach(x => {
    if (x - last > 1) btns += '<span class="pager-gap">…</span>';
    btns += `<button class="pg${x === p ? ' on' : ''}" data-action="q-page" data-p="${x}"${x === p ? ' aria-current="page"' : ''}>${x + 1}</button>`;
    last = x;
  });
  return `<div class="pager">
    <span class="pager-info">Показаны ${nf(p * PAGE + 1)}–${nf(Math.min(n, (p + 1) * PAGE))} из ${nf(n)}</span>
    <div class="pager-btns"><button class="pg nav" data-action="q-page" data-p="${p - 1}"${p === 0 ? ' disabled' : ''} aria-label="Предыдущая страница">${ic('arrowL')}</button>${btns}<button class="pg nav" data-action="q-page" data-p="${p + 1}"${p >= pages - 1 ? ' disabled' : ''} aria-label="Следующая страница">${ic('arrowR')}</button></div>
  </div>`;
}
function listHtml() {
  const start = QV.page * PAGE;
  const slice = QV.ids.slice(start, start + PAGE);
  return pagerHtml() + `<div class="q-list">${slice.map((id, k) => questionHtml(QV.byId.get(id), start + k + 1, QV.ids.length, false)).join('')}</div>` + pagerHtml();
}
function questionHtml(q, num, total, focus) {
  if (!q) return '';
  const r = ansOf(q.qId), draft = QV.draft.get(q.qId) || new Set(), marked = isMarked(q.qId);
  const sel = r ? new Set(r.sel || []) : draft;
  const sub = S.subById[q.subId];
  const showSub = !S.subId && sub;
  const subRu = showSub ? ruOf(sub.name_cyr) : '';
  const qRu = ruOf(q.Text);
  const need = q.ChoicesReq;
  const multi = need > 1;
  const choices = q.Choices.map((c, i) => {
    const on = sel.has(c.paId);
    const cRu = ruOf(c.Text);
    let cls = 'choice', mark = '';
    if (r) {
      if (on && c.isCorrect) { cls += ' is-right'; mark = ic('check'); }
      else if (on && !c.isCorrect) { cls += ' is-wrong'; mark = ic('x'); }
      else if (c.isCorrect) { cls += ' is-missed'; mark = ic('check'); }
      else cls += ' is-dim';
    } else if (on) cls += ' on';
    return `<label class="${cls}">
      <input type="${multi ? 'checkbox' : 'radio'}" name="answer-${q.qId}" data-action="q-choose" data-qid="${q.qId}" data-pa="${c.paId}"${on ? ' checked' : ''}${r ? ' disabled' : ''}>
      <span class="choice-col"><span class="choice-text sr" lang="${L()}">${esc(sr(c.Text, c.Text_lat).trim())}</span>${cRu ? `<span class="tr-ru choice-ru">${esc(cRu)}</span>` : ''}</span>
      ${!r && focus ? `<kbd class="choice-key" aria-hidden="true">${i + 1}</kbd>` : `<span class="choice-mark">${mark}</span>`}
    </label>`;
  }).join('');
  let result = '';
  if (r) {
    result = r.ok
      ? `<div class="q-result ok" role="status">${ic('check')}<span><b>Верно.</b> +${q.Points} ${plural(q.Points, PT_WORDS)}</span></div>`
      : `<div class="q-result bad" role="alert">${ic('x')}<span><b>Ошибка.</b> Верные ответы отмечены зелёным.</span><button class="link" data-action="ask" data-type="question" data-id="${q.qId}" data-preset="why">Спросить агента, почему</button></div>`;
  }
  const hOpen = focus ? QV.helperSticky : QV.helper.has(q.qId);
  return `<article class="card q${r ? (r.ok ? ' done-ok' : ' done-bad') : ''}" data-qid="${q.qId}" data-num="${num}" data-total="${total}" data-focus="${focus ? 1 : 0}" id="q-${q.qId}">
    <header class="q-head">
      <div class="q-meta">
        <span class="q-num">№ ${num}<i> из ${nf(total)}</i></span>
        <span class="tag pts p${q.Points}">${q.Points} ${plural(q.Points, PT_WORDS)}</span>
        ${multi ? `<span class="tag need multi" id="q-need-${q.qId}">Выберите ${need} ${plural(need, ['ответ', 'ответа', 'ответов'])}</span>` : ''}
        <span class="q-id" title="Официальный идентификатор вопроса в eUprava">qId ${q.qId}</span>
      </div>
      <div class="q-head-actions">
        <button class="ru-btn sm${S.showRu ? ' on' : ''}" data-action="toggle-ru" aria-pressed="${S.showRu}" title="${S.showRu ? 'Скрыть перевод на русский (T)' : 'Показать перевод на русский (T)'}">РУ</button>
        <button class="icon-btn bookmark${marked ? ' on' : ''}" data-action="q-mark" data-qid="${q.qId}" aria-pressed="${marked}" title="${marked ? 'Убрать закладку' : 'В закладки'} (B)" aria-label="Закладка">${ic('bookmark', marked ? 'fill' : '')}</button>
      </div>
    </header>
    ${showSub ? `<button class="q-sub" data-action="go-sub" data-area="${sub.areaId}" data-sub="${sub.id}" data-view="questions"><span class="mono">${sub.no}</span><span class="q-sub-col"><span class="sr" lang="${L()}">${esc(clip(sr(sub.name_cyr), 90))}</span>${subRu ? `<span class="tr-ru q-sub-ru">${esc(clip(subRu, 110))}</span>` : ''}</span></button>` : ''}
    <div class="q-body${q.imageUrl ? ' has-img' : ''}">
    <div class="q-text-wrap">
      <h2 class="q-text sr" id="q-text-${q.qId}" lang="${L()}">${esc(sr(q.Text, q.Text_lat).trim())}</h2>
      ${qRu ? `<p class="tr-ru q-text-ru">${esc(qRu)}</p>` : ''}
    </div>
    ${q.imageUrl ? `<figure class="q-fig"><button class="q-img-btn" data-action="zoom" data-src="${esc(q.imageUrl)}" data-qid="${q.qId}" title="Увеличить"><img class="q-image" src="${esc(q.imageUrl)}" alt="Иллюстрация eUprava к вопросу ${q.qId}" loading="lazy" referrerpolicy="no-referrer"></button></figure>` : ''}
    <div class="choices" role="${multi ? 'group' : 'radiogroup'}" aria-labelledby="q-text-${q.qId}"${multi ? ` aria-describedby="q-need-${q.qId}"` : ''}>${choices}</div>
    ${result}
    </div>
    <div class="q-actions">
      ${r ? `<button class="btn" data-action="q-reset" data-qid="${q.qId}">${ic('refresh')}<span>Сбросить ответ</span></button>`
        : `<button class="btn primary" data-action="q-check" data-qid="${q.qId}"${sel.size === need ? '' : ' disabled'}>${checkLabel(sel.size, need)}</button>`}
      <span class="spacer"></span>
      <button class="btn ghost${hOpen ? ' on' : ''}" data-action="q-helper" data-qid="${q.qId}" aria-expanded="${hOpen}">${ic('bulb')}<span>Словарь и термины вопроса</span></button>
      ${noteBtn('question', q.qId, !!noteOf('questions', q.qId))}
      ${askBtn('question', q.qId)}
    </div>
    ${hOpen ? helperHtml(q) : ''}
    ${noteBlock('questions', q.qId, 'question', q.qId)}${agentBlocks('question', q.qId)}
  </article>`;
}
function helperHtml(q) {
  const h = helperFor(q);
  if (!h.terms.length && !h.words.length) return `<section class="helper"><p class="helper-empty">В этом вопросе нет слов из словаря. Нажмите «Уточнить у агента», чтобы разобрать его целиком.</p></section>`;
  const terms = h.terms.map(t => `<details class="h-item"><summary><span class="h-sr sr" lang="${L()}">${esc(srStressed(t))}</span><span class="h-alt sr alt" lang="${Lalt()}">${esc(srAltStressed(t))}</span><span class="h-ru">${esc(t.ru || '')}</span>${t.trap ? '<span class="tag trap">ловушка</span>' : ''}</summary>
      <div class="h-more">${t.meaning ? `<p>${esc(t.meaning)}</p>` : ''}${t.trap ? `<p class="h-trap"><b>Ловушка:</b> ${esc(t.trap)}</p>` : ''}<button class="link" data-action="open-term" data-id="${esc(t.id)}">Открыть карточку термина</button></div></details>`).join('');
  const words = h.words.map(w => `<details class="h-item"><summary><span class="h-sr sr" lang="${L()}">${w.matchedForm ? esc(sr(w.matchedForm)) + ' → ' : ''}${esc(srStressed(w))}</span><span class="h-alt sr alt" lang="${Lalt()}">${esc(srAltStressed(w))}</span><span class="h-ru">${esc(w.ru || '')}</span>${w.cat === 'traps' ? '<span class="tag trap">ловушка</span>' : ''}</summary>
      <div class="h-more">${w.etym ? `<p>${esc(w.etym)}</p>` : ''}${w.ex ? `<p class="sr" lang="${L()}">${esc(srMix(w.ex))}</p>` : ''}</div></details>`).join('');
  return `<section class="helper">
    ${terms ? `<div class="helper-col"><div class="helper-h">Термины · ${h.terms.length}</div>${terms}</div>` : ''}
    ${words ? `<div class="helper-col"><div class="helper-h">Слова · ${h.words.length}</div>${words}</div>` : ''}
  </section>`;
}
function refreshQuestion(qId) {
  const el = document.getElementById('q-' + qId); if (!el) return;
  const q = QV.byId.get(qId) || S.qIndex.get(qId); if (!q) return;
  const act = document.activeElement, inside = act && el.contains(act);
  const key = inside ? { a: act.dataset.action, pa: act.dataset.pa } : null;
  const tmp = document.createElement('div');
  tmp.innerHTML = questionHtml(q, +el.dataset.num, +el.dataset.total, el.dataset.focus === '1');
  const fresh = tmp.firstElementChild;
  el.replaceWith(fresh);
  if (key && key.a) {
    const t = fresh.querySelector(`[data-action="${key.a}"]${key.pa ? `[data-pa="${key.pa}"]` : ''}`);
    if (t && !t.disabled) t.focus({ preventScroll: true });
  }
  if (el.dataset.focus === '1') syncFocusNav();
}
function updateJumperCell(qId) {
  const b = $(`#jumper [data-qid="${qId}"]`);
  if (b) b.className = jbClass(qId, +b.dataset.i);
}
function scrollJumper(smooth) {
  const j = $('#jumper'), cur = j && j.querySelector('.cur');
  if (!cur) return;
  const top = cur.offsetTop;
  if (top < j.scrollTop || top + cur.offsetHeight > j.scrollTop + j.clientHeight) j.scrollTo({ top: Math.max(0, top - cur.offsetHeight - 6), behavior: smooth ? 'smooth' : 'auto' });
}
function gotoIdx(i, opts = {}) {
  if (!QV.all || !QV.ids.length) return;
  i = Math.max(0, Math.min(QV.ids.length - 1, i));
  if (QV.mode !== 'focus') { QV.idx = i; QV.page = Math.floor(i / PAGE); fillQ(); window.scrollTo(0, 0); return; }
  const current = QV.byId.get(QV.ids[QV.idx]);
  if (i !== QV.idx && !qPass[QV.filter](current)) {
    // Resolve the destination by ID before removing the reviewed question.
    applyQFilter(QV.ids[i]);
    fillQ();
    if (opts.scroll) scrollToFocusCard(opts.scroll);
    return;
  }
  const prev = $('#jumper .cur'); if (prev) prev.classList.remove('cur');
  QV.idx = i;
  const cell = $(`#jumper [data-i="${i}"]`); if (cell) cell.classList.add('cur');
  const f = $('#q-focus');
  if (!f) { fillQ(); return; }
  f.innerHTML = questionHtml(QV.byId.get(QV.ids[i]), i + 1, QV.ids.length, true);
  const pos = $('#q-pos'); if (pos) pos.textContent = i + 1;
  const jn = $('#jump-n'); if (jn) jn.placeholder = i + 1;
  syncFocusNav();
  scrollJumper(true);
  if (opts.scroll) scrollToFocusCard(opts.scroll);
}
function qChoose(input) {
  const qId = +input.dataset.qid, paId = +input.dataset.pa;
  const q = QV.byId.get(qId) || S.qIndex.get(qId);
  if (!q || ansOf(qId)) return;
  let d = QV.draft.get(qId);
  if (!d) { d = new Set(); QV.draft.set(qId, d); }
  if (!input.checked) d.delete(paId);
  else if (q.ChoicesReq === 1) { d.clear(); d.add(paId); }
  else if (d.size < q.ChoicesReq) d.add(paId);
  else {
    input.checked = false;
    toast(`В этом вопросе нужно выбрать ${q.ChoicesReq} ${plural(q.ChoicesReq, ['ответ', 'ответа', 'ответов'])}. Снимите один, чтобы заменить.`);
    return;
  }
  refreshQuestion(qId);
}
function qCheck(qId) {
  const q = QV.byId.get(qId) || S.qIndex.get(qId), d = QV.draft.get(qId);
  if (!q || ansOf(qId)) return;
  if (!d?.size) return toast('Сначала выберите ответ');
  const remaining = q.ChoicesReq - d.size;
  if (remaining > 0) {
    return toast(`Выберите ещё ${remaining} ${plural(remaining, ['ответ', 'ответа', 'ответов'])}.`);
  }
  const ok = matchesAnswerKey(q, d);
  S.progress.answered[qId] = { sel: [...d], ok, a: q.areaId, s: q.subId, t: Date.now() };
  QV.draft.delete(qId);
  progressChanged(qId, 'answer');
  const focus = QV.mode === 'focus' && QV.ids[QV.idx] === qId;
  if (focus && ok && QV.idx + 1 < QV.ids.length) {
    return gotoIdx(QV.idx + 1, { scroll: 'nav' });
  }
  refreshQuestion(qId);
  if (!focus) return;
  const result = $('#q-focus .q-result');
  const bottom = $('#q-nav').getBoundingClientRect().top - 12;
  const rect = result.getBoundingClientRect();
  if (rect.bottom > bottom || rect.top < stickyHeaderOffset()) {
    result.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
function qReset(qId) {
  S.progress.answered[qId] = { deleted: true, t: Date.now() };
  QV.draft.delete(qId);
  progressChanged(qId, 'answer');
  refreshQuestion(qId);
}
function qMark(qId) {
  const q = QV.byId.get(qId) || S.qIndex.get(qId);
  if (isMarked(qId)) S.progress.marked[qId] = { deleted: true, t: Date.now() };
  else S.progress.marked[qId] = { a: q ? q.areaId : '', s: q ? q.subId : '', t: Date.now() };
  progressChanged(qId, 'mark');
  refreshQuestion(qId);
}
async function jumpToQuestion(qId, areaId, subId) {
  qId = Number(qId);
  let q = S.qIndex.get(qId);
  if (!q && !(areaId && subId && S.subById[subId])) {
    try { await ensureAll(); } catch (e) { toast('Не удалось загрузить вопросы', { kind: 'bad' }); return; }
    q = S.qIndex.get(qId);
    if (!q) { toast(`Вопрос qId ${qId} не найден`, { kind: 'bad' }); return; }
  }
  const a = q ? q.areaId : areaId, s = q ? q.subId : subId;
  const inScope = QV.all && QV.key === scopeKey() && QV.byId.has(qId);
  QV.mode = 'focus'; QV.filter = 'all'; QV.search = ''; QV.wantQid = qId;
  if (inScope) go({ view: 'questions' });
  else go({ areaId: a, subId: s, view: 'questions' });
}

/* ───────────────────────── view: cheat sheets ───────────────────────── */
let cheatScrollLockUntil = 0;
let cheatLockTimer = 0;
function cancelCheatScrollLock() {
  cheatScrollLockUntil = 0;
  if (cheatLockTimer) { clearTimeout(cheatLockTimer); cheatLockTimer = 0; }
}
function jumpToCheat(idOrIdx) {
  const sheets = window.CHEATS || [];
  const idx = typeof idOrIdx === 'number' ? idOrIdx : sheets.findIndex(c => c.id === idOrIdx);
  if (idx < 0 || idx >= sheets.length) return;
  const target = document.getElementById('cheat-' + sheets[idx].id);
  if (!target) return;
  cancelCheatScrollLock();
  S.cheatIdx = idx;
  updateCheatNavUi(idx);
  const y = Math.max(0, window.scrollY + target.getBoundingClientRect().top - stickyHeaderOffset());
  const far = Math.abs(y - window.scrollY) > window.innerHeight * 1.5;
  const delay = far ? 120 : 650;
  cheatScrollLockUntil = Date.now() + delay;
  cheatLockTimer = setTimeout(() => { cheatScrollLockUntil = 0; cheatLockTimer = 0; syncCheatNav(); }, delay + 40);
  window.scrollTo({ top: y, behavior: far ? 'auto' : 'smooth' });
  target.classList.remove('flash');
  void target.offsetWidth;
  target.classList.add('flash');
}
function updateCheatNavUi(idx) {
  const sheets = window.CHEATS || [];
  if (!sheets.length) return;
  idx = Math.max(0, Math.min(sheets.length - 1, idx));
  S.cheatIdx = idx;
  const sel = $('#cheat-picker');
  if (sel && sel.value !== sheets[idx].id) sel.value = sheets[idx].id;
  const pb = $('[data-action="cheat-prev"]'), nb = $('[data-action="cheat-next"]');
  if (pb) pb.disabled = idx === 0;
  if (nb) nb.disabled = idx >= sheets.length - 1;
  $$('.cheat-toc [data-action="cheat-jump"]').forEach((b, i) => b.classList.toggle('on', i === idx));
}
function syncCheatNav() {
  if (S.view !== 'cheats' || Date.now() < cheatScrollLockUntil) return;
  const sheets = window.CHEATS || [];
  if (!sheets.length) return;
  const atBottom = window.scrollY > 0 && (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4);
  if (atBottom) { updateCheatNavUi(sheets.length - 1); return; }
  const cut = stickyHeaderOffset() + 28;
  let best = 0;
  for (let i = 0; i < sheets.length; i++) {
    const el = document.getElementById('cheat-' + sheets[i].id);
    if (el && el.getBoundingClientRect().top <= cut) best = i;
  }
  updateCheatNavUi(best);
}
function cheatCellHtml(cell, k, t) {
  const cols = t.cols || [];
  const empty = !String(cell || '').trim();
  if (!k) {
    const leadSr = cell.startsWith('{{');
    const shortLead = String(cell || '').trim().length <= 3;
    const showLabel = !!cols[0] && (!!t.leadLabel || shortLead);
    const labelHtml = showLabel ? `<span class="cell-k${shortLead ? ' inline' : ''}">${rich(cols[0])}</span>${shortLead ? ' ' : ''}` : '';
    return `<th scope="row"${leadSr ? ' class="lead-sr"' : ''}>${labelHtml}${rich(cell)}</th>`;
  }
  return `<td${empty ? ' class="cell-empty"' : ''}><span class="cell-k">${rich(cols[k] || '')}</span><div class="cell-v">${rich(cell)}</div></td>`;
}
function cheatsView() {
  const sheets = window.CHEATS || [];
  if (!sheets.length) return emptyState('Шпаргалки не загружены', 'Файл assets/cheatsheets.js не найден.');
  const idx = Math.max(0, Math.min(sheets.length - 1, S.cheatIdx || 0));
  return `<nav class="cheat-toc" aria-label="Шпаргалки">${sheets.map((c, i) => `<button class="chip${i === idx ? ' on' : ''}" data-action="cheat-jump" data-id="${esc(c.id)}"><span class="mono">${String(i + 1).padStart(2, '0')}</span>${esc(c.short || c.title)}</button>`).join('')}</nav>
    <div class="cheats">${sheets.map((c, i) => `<section class="card cheat" id="cheat-${esc(c.id)}">
      <header class="cheat-head">
        <span class="cheat-no">${String(i + 1).padStart(2, '0')}</span>
        <div><h2>${rich(c.title)}</h2>${c.lead ? `<p class="cheat-lead">${rich(c.lead)}</p>` : ''}</div>
        ${c.law ? `<a class="rule" href="${esc(S.lawUrl + (c.clan ? '#clan_' + c.clan : ''))}" target="_blank" rel="noopener">${ic('scale')}<span>${esc(c.law)}</span>${ic('ext')}</a>` : ''}
      </header>
      ${(c.tables || []).map(t => `<div class="table-wrap">${t.caption ? `<div class="table-cap">${rich(t.caption)}</div>` : ''}<table class="cheat-table"><thead><tr>${t.cols.map(h => `<th>${rich(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map((cell, k) => cheatCellHtml(cell, k, t)).join('')}</tr>`).join('')}</tbody></table></div>`).join('')}
      ${c.remember ? `<div class="callout etym"><div class="callout-h">${ic('bulb')}<span>Как запомнить</span></div><div class="callout-b">${rich(c.remember)}</div></div>` : ''}
      ${c.refs && c.refs.length ? `<div class="cheat-refs"><span>Проверьте себя на билетах:</span>${c.refs.map(qref).join('')}</div>` : ''}
    </section>`).join('')}</div>
    <nav class="q-nav cheat-nav" id="cheat-nav" aria-label="Навигация по темам шпаргалок">
      <button class="btn" data-action="cheat-prev"${idx === 0 ? ' disabled' : ''} aria-label="Предыдущая тема">${ic('arrowL')}<span class="q-nav-lbl-full">Предыдущая</span></button>
      <label class="cheat-pick-wrap">
        <select id="cheat-picker" aria-label="Перейти к теме шпаргалки">${sheets.map((c, i) => `<option value="${esc(c.id)}"${i === idx ? ' selected' : ''}>${String(i + 1).padStart(2, '0')}/${sheets.length} · ${esc(c.short || c.title)}</option>`).join('')}</select>
        ${ic('chevD', 'cheat-pick-chev')}
      </label>
      <button class="btn" data-action="cheat-next"${idx >= sheets.length - 1 ? ' disabled' : ''} aria-label="Следующая тема"><span class="q-nav-lbl-full">Следующая</span>${ic('arrowR')}</button>
    </nav>`;
}

/* ───────────────────────── view: inbox ───────────────────────── */
function markSeen() {
  let changed = false;
  S.inbox.forEach(i => { if (isAnswered(i) && !S.seen.has(i.id)) { S.seen.add(i.id); changed = true; } });
  if (changed) { LS.set('seenAnswers', [...S.seen]); refreshTopbar(); }
}
function targetLabel(i) {
  const t = TYPE_LABEL[i.targetType] || 'Вопрос';
  if (i.targetType === 'question') return `${t} · qId ${i.targetId}`;
  if (i.targetType === 'term') return `${t} · termId ${i.targetId}`;
  if (i.targetType === 'sign') { const sg = findSign(i.targetId); return `${t} · ${sg ? 'qId ' + sg.qId : i.targetId}`; }
  return t;
}
function placeLabel(i) {
  const a = S.areaById[i.areaId], s = S.subById[i.subId];
  return [a ? `Область ${a.order}` : '', s ? `подобласть ${s.no}` : ''].filter(Boolean).join(' · ');
}
function inboxView() {
  const p = pendingCount(), a = answeredCount(), all = S.inbox.length;
  const f = S.iv.filter;
  const list = S.inbox.filter(i => (f === 'all' ? true : f === 'answered' ? isAnswered(i) : !isAnswered(i)));
  const chip = (id, label, n) => `<button class="chip${f === id ? ' on' : ''}" data-action="i-filter" data-f="${id}">${label}<i>${n}</i></button>`;
  const server = S.mode === 'server';
  const how = server
    ? `Очередь хранится в <code>local_state/agent_inbox.json</code> (не коммитится в Git). Напишите агенту в чате: «ответь на вопросы из Inbox». Ответы появятся здесь сами.`
    : `Автономный режим: очередь хранится в этом браузере. Скопируйте ожидающие вопросы в чат или отправьте в GitHub Issue. Локально можно запустить <code>python3 scripts/study_server.py</code>.`;
  const body = list.length ? `<div class="inbox-list">${list.map(inboxCard).join('')}</div>`
    : emptyState(all ? 'В этом разделе пусто' : 'Вопросов агенту пока нет',
      all ? 'Выберите другой фильтр.' : 'Нажмите «Уточнить у агента» в любой карточке термина, слова, знака или вопроса. В очередь вопрос попадёт только по кнопке «В очередь».',
      `<button class="btn agent" data-action="ask" data-type="general" data-id="">${ic('chat')}<span>Задать общий вопрос</span></button>`);
  return `<div class="toolbar">
      <div class="chips">${chip('pending', 'Ожидают ответа', p)}${chip('answered', 'С ответом', a)}${chip('all', 'Все', all)}</div>
      <span class="spacer"></span>
      <button class="btn agent" data-action="agent-setup">${ic('chat')}<span>Настройки агента</span></button>
      <button class="btn primary" data-action="i-copy-all"${p ? '' : ' disabled'}>${ic('copy')}<span>Копировать все ожидающие для чата</span></button>
      ${server ? '' : `<button class="btn" data-action="i-gh-all"${p ? '' : ' disabled'}>${ic('ext')}<span>В GitHub Issue</span></button>`}
      <button class="btn agent" data-action="ask" data-type="general" data-id="">${ic('plus')}<span>Общий вопрос</span></button>
      <button class="icon-btn" data-action="i-refresh" title="Обновить очередь" aria-label="Обновить очередь">${ic('refresh')}</button>
    </div>
    <div class="how">${ic('bulb')}<span>${how}</span></div>
    ${body}
    <div class="io-row">
      <button class="btn ghost" data-action="export">${ic('download')}<span>Экспорт очереди, заметок и прогресса (JSON)</span></button>
      ${server ? '' : `<button class="btn ghost" data-action="import">${ic('upload')}<span>Импорт JSON</span></button><input type="file" id="import-file" accept="application/json,.json" hidden>`}
    </div>`;
}
/* Title and snippet of a queued item. Only the Serbian part follows the script switch. */
function inboxContext(i) {
  const srSpan = (cyr, lat) => `<span class="sr" lang="${L()}">${esc(sr(cyr, lat))}</span>`;
  let title = esc(i.contextTitle || ''), snip = esc(clip(i.contextSnippet, 260)), srSnip = false, trRu = '';
  if (i.targetType === 'question') {
    title = `Вопрос qId ${esc(i.targetId)}`;
    const qRaw = String(i.contextSnippet || '').split(/\n\[[ ✓]\]/)[0].trim();
    snip = esc(srMix(qRaw.slice(0, 500)));   // question text only, no answer key
    trRu = ruOf(qRaw);
    srSnip = true;
  } else if (i.targetType === 'term') {
    const t = findTerm(i.targetId);
    if (t) title = `Термин: ${srSpan(t.cyr, t.lat)}`;
  } else if (i.targetType === 'word') {
    const w = findWord(i.targetId);
    if (w) title = `Слово: ${srSpan(w.cyr, w.lat)}`;
  } else if (i.targetType === 'sign') {
    const sg = findSign(i.targetId);
    if (sg) title = `Знак: ${esc(sg.title_ru)} (qId ${sg.qId})`;
  } else if (i.targetType === 'subarea' && S.subById[i.targetId]) {
    const x = S.subById[i.targetId];
    title = `Подобласть ${x.no}: ${srSpan(clip(x.name_cyr, 150))}`;
    trRu = ruOf(x.name_cyr);
  } else if (i.targetType === 'area' && S.areaById[i.targetId]) {
    const x = S.areaById[i.targetId];
    title = `Область ${x.order}: ${srSpan(x.name_cyr)}`;
    trRu = ruOf(x.name_cyr);
  }
  return `${title ? `<div class="inbox-ctx">${title}</div>` : ''}${snip ? `<div class="inbox-snip${srSnip ? ' sr' : ''}"${srSnip ? ` lang="${L()}"` : ''}>${snip}</div>` : ''}${trRu ? `<div class="tr-ru ctx-ru">${esc(trRu)}</div>` : ''}`;
}
function inboxCard(i) {
  const done = isAnswered(i);
  const canJump = ['term', 'word', 'sign', 'question', 'subarea', 'area'].includes(i.targetType);
  return `<article class="card inbox-item ${done ? 'answered' : 'pending'}" id="inbox-${esc(i.id)}">
    <header class="inbox-head">
      <span class="tag state">${done ? ic('check') + 'с ответом' : ic('clock') + 'ожидает ответа'}</span>
      <span class="tag mono">${esc(targetLabel(i))}</span>
      ${placeLabel(i) ? `<span class="inbox-place">${esc(placeLabel(i))}</span>` : ''}
      <span class="spacer"></span>
      <time class="inbox-time">${esc(i.createdAt || '')}</time>
      <span class="tag mono" title="Идентификатор записи в очереди">№ ${esc(i.id)}</span>
    </header>
    ${inboxContext(i)}
    <div class="inbox-q"><span class="inbox-q-h">Мой вопрос</span><div class="pre">${esc(i.userQuestion || '')}</div></div>
    ${done ? `<div class="callout agent"><div class="callout-h">${ic('chat')}<span>Ответ агента</span>${i.updatedAt ? `<span class="callout-q">${esc(i.updatedAt)}</span>` : ''}</div><div class="callout-b md">${md(i.agentAnswer || '')}</div></div>` : ''}
    <footer class="card-actions">
      ${canJump ? `<button class="btn" data-action="i-jump" data-id="${esc(i.id)}">${ic('arrowR')}<span>Перейти к ${{ term: 'термину', word: 'слову', sign: 'знаку', question: 'вопросу', subarea: 'подобласти', area: 'области' }[i.targetType]}</span></button>` : ''}
      <button class="btn ghost" data-action="i-copy" data-id="${esc(i.id)}">${ic('copy')}<span>Копировать для чата</span></button>
      <span class="spacer"></span>
      <button class="btn ghost danger" data-action="i-del" data-id="${esc(i.id)}">${ic('trash')}<span>Удалить</span></button>
    </footer>
  </article>`;
}
function inboxItemText(i, n) {
  const lines = [`${n ? n + ') ' : ''}[№ ${i.id}] ${targetLabel(i)}${placeLabel(i) ? ' · ' + placeLabel(i) : ''}`];
  if (i.contextTitle) lines.push(`   Контекст: ${i.contextTitle}`);
  if (i.contextSnippet) lines.push(`   Текст: ${String(i.contextSnippet).replace(/\n/g, '\n          ')}`);
  if (i.targetType === 'question') {
    const q = S.qIndex.get(Number(i.targetId));
    if (q && q.imageUrl) lines.push(`   Иллюстрация: ${fullImgUrl(q.imageUrl)}`);
  } else if (i.targetType === 'sign') {
    const sg = findSign(i.targetId);
    if (sg && sg.img) lines.push(`   Иллюстрация: ${fullImgUrl(sg.img)}`);
  }
  lines.push(`   Вопрос: ${String(i.userQuestion || '').replace(/\n/g, '\n           ')}`);
  return lines.join('\n');
}
function copyAllPending() {
  const items = S.inbox.filter(i => !isAnswered(i));
  if (!items.length) return;
  const text = `Ответь, пожалуйста, на мои вопросы по теории сербского экзамена ПДД (eUprava). В очереди ${items.length}:\n\n`
    + items.map((i, k) => inboxItemText(i, k + 1)).join('\n\n')
    + `\n\nОтвечай по-русски, сербские слова давай кириллицей и латиницей.`
    + (S.mode === 'server' ? ` Запиши каждый ответ в local_state/agent_inbox.json: поле agentAnswer у записи с тем же id и status: "answered".` : '');
  copyText(text, `Скопировано: ${items.length} ${plural(items.length, Q_WORDS)}. Вставьте в чат с агентом.`);
}
function jumpToItem(i) {
  if (i.targetType === 'question') return jumpToQuestion(i.targetId, i.areaId, i.subId);
  if (i.targetType === 'term') return showTerm(i.targetId);
  if (i.targetType === 'word') return showWord(i.targetId);
  if (i.targetType === 'sign') return showSign(i.targetId);
  if (i.targetType === 'subarea' && S.subById[i.targetId]) return go({ areaId: S.subById[i.targetId].areaId, subId: i.targetId, view: 'terms' });
  if (i.targetType === 'area' && S.areaById[i.targetId]) return go({ areaId: i.targetId, view: 'terms' });
  toast('Объект не найден', { kind: 'bad' });
}
function flash(sel) {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}
function showTerm(id) {
  const t = findTerm(id);
  if (!t) { toast('Термин не найден', { kind: 'bad' }); return; }
  S.tv.search = ''; S.tv.filter = 'all';
  if (scopeTerms().includes(t)) go({ view: 'terms' }, { keepScroll: true });
  else go({ areaId: 'ALL', view: 'terms' }, { keepScroll: true });
  flash('#term-' + CSS.escape(t.id));
}
function showWord(key) {
  const w = findWord(key);
  if (!w) { toast('Слово не найдено', { kind: 'bad' }); return; }
  S.wv.search = ''; S.wv.cat = 'all';
  if (scopeWords().includes(w)) go({ view: 'words' }, { keepScroll: true });
  else go({ areaId: 'ALL', view: 'words' }, { keepScroll: true });
  flash('#word-' + w._i);
}

/* ───────────────────────── agent drawer ───────────────────────── */
function pick(list, preferred) { return list && list.length ? (list.includes(preferred) ? preferred : list[0]) : ''; }
function ctxFor(type, id) {
  if (type === 'term') {
    const t = findTerm(id); if (!t) return null;
    const subId = pick(t.subcategories, S.subId);
    const areaId = (subId && S.subById[subId] && S.subById[subId].areaId) || pick(t.areas, S.areaId);
    return { type, id: t.id, areaId, subId, cyr: t.cyr, lat: t.lat, ru: t.ru, stress: t.cyr_stressed, idLabel: 'termId ' + t.id,
      title: `Термин: ${t.cyr} (${toLat(t.lat || t.cyr)})`, snippet: clip([t.ru, t.meaning].filter(Boolean).join(' — '), 420), extra: t.meaning, bucket: 'terms', key: t.id };
  }
  if (type === 'word') {
    const w = findWord(id); if (!w) return null;
    const subId = pick(w.sub_all, S.subId);
    const areaId = (subId && S.subById[subId] && S.subById[subId].areaId) || pick(w.areas_found, S.areaId);
    return { type, id: w.key, areaId, subId, cyr: w.cyr, lat: w.lat, ru: w.ru, stress: w.cyr_stressed, idLabel: 'слово',
      title: `Слово: ${w.cyr} (${toLat(w.lat || w.cyr)})`, snippet: clip([w.ru, w.ex].filter(Boolean).join(' · '), 420), extra: w.etym, bucket: 'words', key: w.key };
  }
  if (type === 'sign') {
    const sg = findSign(id); if (!sg) return null;
    const extra = [sg.ru, sg.usage ? `Использование: ${sg.usage}` : '', sg.trap ? `Ловушка: ${sg.trap}` : ''].filter(Boolean).join(' ');
    return { type, id: sg.id, areaId: sg.areaId, subId: sg.subId, cyr: sg.cyr, lat: sg.lat, ru: sg.title_ru, extra, img: sg.img, qId: sg.qId, idLabel: 'qId ' + sg.qId,
      title: `Знак: ${sg.title_ru} (qId ${sg.qId})`, snippet: clip(`${sg.ru} · eUprava: ${sg.cyr}`, 420), bucket: 'signs', key: sg.id };
  }
  if (type === 'question') {
    const q = QV.byId.get(Number(id)) || S.qIndex.get(Number(id)); if (!q) return null;
    const text = q.Text.trim();
    return { type, id: q.qId, areaId: q.areaId, subId: q.subId, cyr: text, lat: q.Text_lat, idLabel: 'qId ' + q.qId, q,
      title: `Вопрос qId ${q.qId} (${q.Points} ${plural(q.Points, PT_WORDS)})`,
      snippet: text + '\n' + q.Choices.map((c, i) => `${c.isCorrect ? '[✓]' : '[ ]'} ${i + 1}) ${c.Text.trim()}`).join('\n'), bucket: 'questions', key: String(q.qId) };
  }
  if (type === 'subarea') {
    const s = S.subById[id]; if (!s) return null;
    return { type, id: s.id, areaId: s.areaId, subId: s.id, cyr: s.name_cyr, idLabel: 'subId ' + s.id,
      title: `Подобласть ${s.no}: ${s.name_cyr}`, snippet: `${s.questionCount} ${plural(s.questionCount, Q_WORDS)} eUprava`, bucket: 'subareas', key: 's' + s.id };
  }
  if (type === 'area') {
    const a = S.areaById[id]; if (!a) return null;
    return { type, id: a.id, areaId: a.id, subId: '', cyr: a.name_cyr, idLabel: 'areaId ' + a.id,
      title: `Область ${a.order}: ${a.name_cyr}`, snippet: `${a.questionCount} ${plural(a.questionCount, Q_WORDS)} eUprava, ${a.subcategories.length} подобластей`, bucket: 'subareas', key: 'a' + a.id };
  }
  return { type: 'general', id: '', areaId: S.areaId === 'ALL' ? '' : S.areaId, subId: S.subId || '', cyr: '', idLabel: '', title: 'Общий вопрос по теории экзамена', snippet: '' };
}
function syncInert() {
  const overlay = D.open || !!$('#modal') || !!($('#lightbox-root') && $('#lightbox-root').firstChild);
  const top = $('#topbar'), lay = $('.layout'), sb = $('#sidebar');
  if (top) top.inert = overlay;
  if (lay) lay.inert = overlay;
  if (sb) {
    const mobile = window.matchMedia('(max-width: 980px)').matches;
    sb.inert = overlay || (mobile && !document.body.classList.contains('sb-open'));
  }
  document.body.style.overflow = overlay ? 'hidden' : '';
}
/* Personal agent. Only an explicit send can call the destination. */
const agentStorage = 'sde.personalAgent';
function agentConfig(data) {
  if (!data || !['webhook', 'chat'].includes(data.format)) return null;
  let url;
  try { url = new URL(data.url); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || /[?#]/.test(url.href) || url.href.length > 512) return null;
  const model = data.format === 'chat' ? String(data.model || '').trim() : '';
  if (data.format === 'chat' && !model) return null;
  const token = String(data.token || '').trim();
  if (token && !/^[A-Za-z0-9._~+\/-]+=*$/.test(token)) return null;
  return { url: url.href, format: data.format, model, token, remember: data.remember === true };
}
let agent = null;
try {
  const saved = agentConfig(JSON.parse(sessionStorage.getItem(agentStorage)));
  if (saved?.remember) agent = saved;
} catch { /* Private browsing can disable storage. */ }

const agentUrlExample = { chat: 'https://example.org/v1/chat/completions', webhook: 'https://example.org/ask' };
function agentSettings() {
  const format = agent?.format ?? 'chat';
  const chat = format === 'chat';
  return `<form id="agent-setup" class="agent-setup" autocomplete="off">
    <p>Подключите свой сервер. Он получит вопрос и содержимое карточки, а ответ появится здесь.</p>
    <label>Формат<select id="agent-format">
      <option value="chat"${chat ? ' selected' : ''}>OpenAI-совместимый · Chat Completions</option>
      <option value="webhook"${chat ? '' : ' selected'}>Webhook · JSON</option>
    </select></label>
    <label>Полный URL запроса<input id="agent-url" type="url" inputmode="url" required autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="${agentUrlExample[format]}" value="${esc(agent?.url || '')}"></label>
    <label id="agent-model-row"${chat ? '' : ' hidden'}>ID модели<input id="agent-model" type="text" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Точный ID модели на вашем сервере" value="${esc(agent?.model || '')}"${chat ? ' required' : ''}></label>
    <label>Токен доступа к серверу<input id="agent-token" type="password" autocomplete="off" placeholder="${agent?.token ? 'Введите токен заново' : 'Bearer-токен без префикса'}" spellcheck="false"></label>
    <p class="d-hint">Используйте только доверенный HTTPS-сервер и отзывной токен с ограниченными правами. Ключ провайдера оставьте на сервере. Без токена подключайтесь только в закрытой сети.</p>
    <label class="agent-remember"><input id="agent-remember" type="checkbox"${agent?.remember ? ' checked' : ''}>Запомнить настройки и токен в этой вкладке</label>
    <p class="d-hint">Без галочки данные исчезнут при перезагрузке. С галочкой они сохранятся до закрытия вкладки и будут доступны другим страницам ${esc(location.origin)} в этой вкладке.</p>
    <a class="link" href="https://github.com/${GH_REPO}#personal-agent" target="_blank" rel="noopener noreferrer">Как настроить сервер</a>
    <p id="agent-error" role="alert" hidden></p>
    ${agent ? '<button type="button" class="btn danger" data-action="agent-disconnect">Отключить и удалить настройки</button>' : ''}
  </form>`;
}
function setAgent(next) {
  try {
    sessionStorage.removeItem(agentStorage);
    if (next?.remember) sessionStorage.setItem(agentStorage, JSON.stringify(next));
  } catch {
    toast('Хранилище недоступно. Проверьте данные вкладки в браузере.', { kind: 'bad' });
    if (next) next.remember = false;
  }
  agent = next;
  D.tab = 'ask';
  D.reply = null;
  renderDrawer();
}
function saveAgent() {
  const config = agentConfig({
    url: $('#agent-url').value, format: $('#agent-format').value, model: $('#agent-model').value,
    token: $('#agent-token').value, remember: $('#agent-remember').checked,
  });
  if (!config) {
    const err = $('#agent-error');
    err.hidden = false;
    err.textContent = 'Проверьте HTTPS-адрес без логина, параметров и #, название модели и формат токена.';
    err.scrollIntoView({ block: 'nearest' });
    return;
  }
  setAgent(config);
}
function stopAgent() {
  D.request?.abort();
  D.request = null;
  D.reply = null;
}
function agentResult() {
  if (D.request) return `<div class="callout agent" role="status">Ждём ответ агента…</div>`;
  if (!D.reply) return '';
  if (D.reply.error) return `<div class="callout trap" role="alert">${esc(D.reply.error)}</div>`;
  return `<div class="callout agent direct-answer" aria-live="polite">
    <div class="callout-h">${ic('chat')}Ответ агента<button class="link" data-action="agent-copy">Копировать</button></div>
    <div class="md">${md(D.reply.answer)}</div>
    <p class="d-hint">Ответ исчезнет при закрытии. Для экзамена сверяйтесь с ключом eUprava.</p>
  </div>`;
}
async function askDirect() {
  if (!D.open || D.tab !== 'ask' || D.request || D.busy) return;
  const config = agentConfig(agent);
  if (!config) { D.tab = 'setup'; renderDrawer(); return; }
  if (!drawerQuestions().length) { $('#d-text').focus(); return; }
  const prompt = drawerPrompt(true);
  const chat = config.format === 'chat';
  const body = chat ? { model: config.model, messages: [{ role: 'user', content: prompt }], stream: false } : { prompt };
  const headers = { 'Content-Type': 'application/json' };
  if (config.token) headers.Authorization = 'Bearer ' + config.token;
  const controller = new AbortController();
  D.request = controller;
  D.reply = null;
  renderDrawer();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await fetch(config.url, {
      method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal,
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    });
    if (D.request !== controller) return;
    if (!res.ok) {
      const reason = [401, 403].includes(res.status) ? 'Проверьте токен и доступ.' :
        res.status === 429 ? 'Лимит запросов исчерпан. Попробуйте позже.' : 'Проверьте адрес и настройки сервера.';
      D.reply = { error: `Ошибка HTTP ${res.status}. ${reason}` };
    } else {
      const data = await res.json();
      if (D.request !== controller) return;
      const answer = chat ? data?.choices?.[0]?.message?.content : data?.answer;
      D.reply = typeof answer === 'string' && answer.trim()
        ? { answer: answer.trim() } : { error: 'Нет текста ответа. Проверьте формат подключения.' };
    }
  } catch (err) {
    if (D.request !== controller) return;
    D.reply = { error: controller.signal.aborted ? 'За две минуты ответ не пришёл. Попробуйте ещё раз.' :
      err.name === 'SyntaxError' ? 'Сервер вернул неверный JSON.' : 'Нет связи с агентом. Проверьте сеть, адрес сервера и CORS.' };
  } finally {
    clearTimeout(timer);
    if (D.request === controller) {
      D.request = null;
      renderDrawer();
    }
  }
}

function openDrawer(ctx, tab, preset) {
  stopAgent();
  if (!ctx) { toast('Не удалось открыть контекст', { kind: 'bad' }); return; }
  D.ctx = ctx; D.tab = tab === 'setup' ? 'setup' : ctx.bucket ? (tab || 'ask') : 'ask';
  D.presets = new Set(preset ? [preset] : []);
  D.text = ''; D.note = ctx.bucket ? noteOf(ctx.bucket, ctx.key) : '';
  D.open = true; D.busy = false; D.returnFocus = document.activeElement;
  renderDrawer();
  syncInert();
  requestAnimationFrame(() => {
    $('#drawer').classList.add('in');
    const ta = $(D.tab === 'note' ? '#d-note' : '#d-text');
    if (ta) ta.focus({ preventScroll: true });
  });
}
function closeDrawer() {
  if (!D.open) return;
  stopAgent();
  D.open = false;
  syncInert();
  const root = $('#drawer-root');
  const d = $('#drawer');
  if (d) d.classList.remove('in');
  setTimeout(() => { if (!D.open) root.innerHTML = ''; }, 220);
  if (D.returnFocus && document.contains(D.returnFocus)) D.returnFocus.focus({ preventScroll: true });
}
function ctxCard(c) {
  const a = S.areaById[c.areaId], s = S.subById[c.subId];
  const place = [a ? `Область ${a.order} · ${sr(a.name_cyr)}` : '', s ? `Подобласть ${s.no} · ${clip(sr(s.name_cyr), 70)}` : ''].filter(Boolean);
  let body = '';
  if (c.type === 'question') {
    const shown = !!ansOf(c.q.qId);   // no spoilers before the user has answered
    const qRu = ruOf(c.q.Text);
    body = `<div class="ctx-sr sr" lang="${L()}">${esc(sr(c.q.Text, c.q.Text_lat).trim())}</div>
      ${qRu ? `<div class="tr-ru ctx-ru">${esc(qRu)}</div>` : ''}
      <ol class="ctx-choices">${c.q.Choices.map(ch => {
        const cRu = ruOf(ch.Text);
        return `<li class="${shown && ch.isCorrect ? 'ok' : ''}"><span class="sr" lang="${L()}">${esc(sr(ch.Text, ch.Text_lat).trim())}</span>${shown && ch.isCorrect ? ic('check') : ''}${cRu ? `<div class="tr-ru ctx-choice-ru">${esc(cRu)}</div>` : ''}</li>`;
      }).join('')}</ol>
      ${shown ? '' : '<div class="ctx-extra">Агент получит ключ eUprava и может назвать верный ответ до проверки.</div>'}`;
  } else if (c.type === 'sign') {
    body = `${c.img ? `<div class="ctx-sign-wrap"><img class="ctx-sign-thumb" src="${esc(c.img)}" alt="${esc(c.ru || '')}"></div>` : ''}
      <div class="ctx-sr">${esc(c.ru || '')}</div>
      <div class="ctx-alt"><span class="sr" lang="${L()}">${esc(sr(c.cyr, c.lat))}</span></div>
      ${c.extra ? `<div class="ctx-extra">${esc(clip(c.extra, 240))}</div>` : ''}`;
  } else if (c.cyr) {
    const cRu = (c.type === 'area' || c.type === 'subarea') ? ruOf(c.cyr) : '';
    body = `<div class="ctx-sr sr" lang="${L()}">${esc(sr(c.cyr, c.lat))}</div>
      ${cRu ? `<div class="tr-ru ctx-ru">${esc(cRu)}</div>` : ''}
      ${c.type === 'term' || c.type === 'word' ? `<div class="ctx-alt"><span class="sr alt" lang="${Lalt()}">${esc(srAlt(c.cyr, c.lat))}</span>${c.ru ? ` — ${esc(c.ru)}` : ''}</div>` : ''}
      ${c.extra ? `<div class="ctx-extra">${esc(clip(c.extra, 240))}</div>` : ''}`;
  } else body = `<div class="ctx-extra">Вопрос без привязки к карточке. Опишите, что нужно разобрать.</div>`;
  return `<div class="ctx-card">
    <div class="ctx-card-h"><span class="tag type">${esc(TYPE_LABEL[c.type])}</span>${c.idLabel ? `<span class="tag mono">${esc(c.idLabel)}</span>` : ''}</div>
    ${place.length ? `<div class="ctx-place sr" lang="${L()}">${place.map(esc).join('<br>')}</div>` : ''}
    ${body}
  </div>`;
}
function renderDrawer() {
  const c = D.ctx, root = $('#drawer-root');
  const wasIn = !!$('#drawer.in');
  if (D.tab === 'setup') {
    root.innerHTML = `<div class="scrim show" data-action="d-close"></div>
      <aside class="drawer${wasIn ? ' in' : ''}" id="drawer" role="dialog" aria-modal="true" aria-label="Настройки агента">
        <header class="drawer-head"><h2>Свой агент</h2><button class="icon-btn" data-action="d-close" aria-label="Закрыть">${ic('x')}</button></header>
        <div class="drawer-body">${agentSettings()}</div>
        <footer class="drawer-foot">
          <button class="btn" data-action="d-tab" data-tab="ask">Назад</button>
          <button class="btn primary" type="submit" form="agent-setup">Сохранить</button>
        </footer>
      </aside>`;
    return;
  }
  const history = c.type === 'general' ? [] : itemsFor(c.type, c.id);
  const canSend = D.presets.size || D.text.trim();
  const server = S.mode === 'server';
  const other = `<details class="agent-other"><summary>Другие действия</summary>
    <div><button class="btn" data-action="d-copy">${ic('copy')}Копировать промпт</button>
    <button class="btn" data-action="d-send" id="d-send"${canSend ? '' : ' disabled'}>${ic('clock')}В очередь</button>
    ${server ? '' : `<button class="btn ghost" data-action="d-gh-issue">${ic('ext')}В GitHub Issue</button>`}</div>
  </details>`;
  const ask = `
    <div class="d-section">
      <div class="d-label">Быстрые запросы <span>можно выбрать несколько</span></div>
      <div class="presets">${PRESETS.map((p, i) => `<button class="preset${D.presets.has(p.id) ? ' on' : ''}" data-action="d-preset" data-id="${p.id}" aria-pressed="${D.presets.has(p.id)}"><span class="preset-n">${i + 1}</span><span>${esc(p.label)}</span>${ic('check')}</button>`).join('')}</div>
    </div>
    <div class="d-section">
      <label class="d-label" for="d-text">Свой вопрос</label>
      <textarea id="d-text" rows="4" placeholder="Например: чем «претицање» отличается от «обилажење» в этой ситуации?">${esc(D.text)}</textarea>
    </div>
    ${history.length ? `<div class="d-section"><div class="d-label">Уже спрашивали · ${history.length}</div><ul class="d-history">${history.map(i => `<li class="${isAnswered(i) ? 'answered' : 'pending'}">${ic(isAnswered(i) ? 'check' : 'clock')}<span>${esc(clip(i.userQuestion, 120))}</span></li>`).join('')}</ul></div>` : ''}
    ${other}`;
  const direct = D.request ? '<button class="btn" data-action="agent-stop">Отменить запрос</button>' :
    `<div class="agent-dest">${agent ? `<span>${esc(agent.url)}${agent.model ? ` · <b>${esc(agent.model)}</b>` : ''}</span><button class="link" data-action="agent-setup">Настройки</button>` :
      'Подключите свой сервер, чтобы получать ответы здесь без очереди.'}</div>
    <button class="btn primary" data-action="agent-ask"${agent && !canSend ? ' disabled' : ''}>${ic(agent ? 'send' : 'chat')}<span>${!agent ? 'Подключить агента' : D.reply?.error ? 'Повторить запрос' : 'Спросить агента'}</span></button>`;
  const note = `
    <div class="d-section">
      <label class="d-label" for="d-note">Моя заметка или дополнение</label>
      <textarea id="d-note" rows="9" placeholder="Своя мнемоника, пример, уточнение от инструктора…">${esc(D.note)}</textarea>
    </div>
    <p class="d-hint">${server ? 'Заметка сохраняется в <code>local_state/user_notes.json</code> и показывается в карточке.' : 'Заметка сохраняется в этом браузере и показывается в карточке.'}</p>`;
  root.innerHTML = `<div class="scrim show" data-action="d-close"></div>
    <aside class="drawer${wasIn ? ' in' : ''}" id="drawer" role="dialog" aria-modal="true" aria-label="Уточнить у агента">
      <header class="drawer-head">
        <div><div class="eyebrow">Контекст</div><h2>${D.tab === 'note' ? 'Моя заметка' : 'Уточнить у агента'}</h2></div>
        <button class="icon-btn" data-action="d-close" aria-label="Закрыть">${ic('x')}</button>
      </header>
      <div class="drawer-body">
        ${D.tab === 'ask' ? agentResult() : ''}
        ${ctxCard(c)}
        ${c.bucket && !D.request ? `<div class="seg wide" role="tablist">
          <button class="${D.tab === 'ask' ? 'on' : ''}" data-action="d-tab" data-tab="ask" role="tab" aria-selected="${D.tab === 'ask'}">${ic('chat')}<span>Вопрос агенту</span></button>
          <button class="${D.tab === 'note' ? 'on' : ''}" data-action="d-tab" data-tab="note" role="tab" aria-selected="${D.tab === 'note'}">${ic('pencil')}<span>Моя заметка${noteOf(c.bucket, c.key) ? ' •' : ''}</span></button>
        </div>` : ''}
        ${D.tab === 'note' ? note : D.request ? '' : ask}
      </div>
      <footer class="drawer-foot">
        ${D.tab === 'note'
          ? `<button class="btn primary" data-action="d-save-note">${ic('check')}<span>Сохранить заметку</span></button>${noteOf(c.bucket, c.key) ? `<button class="btn ghost danger" data-action="d-del-note">${ic('trash')}<span>Удалить</span></button>` : ''}`
          : direct}
      </footer>
    </aside>`;
}
function drawerQuestions() {
  const qs = PRESETS.filter(p => D.presets.has(p.id)).map(p => p.label);
  if (D.text.trim()) qs.push(D.text.trim());
  return qs;
}
function drawerPayload() {
  const c = D.ctx, qs = drawerQuestions();
  return {
    targetType: c.type, targetId: String(c.id ?? ''), areaId: String(c.areaId || ''), subId: String(c.subId || ''),
    contextTitle: c.title, contextSnippet: c.snippet,
    promptKind: D.presets.size ? [...D.presets].join('+') + (D.text.trim() ? '+custom' : '') : 'custom',
    userQuestion: qs.length > 1 ? qs.map((q, i) => `${i + 1}. ${q}`).join('\n') : (qs[0] || ''),
  };
}
function drawerPrompt(direct = false) {
  const image = path => direct
    ? (/^images\/q_\d+\.jpg$/.test(path) ? 'https://skychik.github.io/serbia-driving-exam/' + path : 'недоступна')
    : fullImgUrl(path);
  const c = D.ctx, a = S.areaById[c.areaId], s = S.subById[c.subId], qs = drawerQuestions();
  const lines = ['Уточнение по теории сербского экзамена ПДД (eUprava).', ''];
  lines.push(`Тип: ${TYPE_LABEL[c.type]}${c.idLabel ? ' · ' + c.idLabel : ''}`);
  if (a) lines.push(`Область ${a.order}: ${a.name_cyr} (areaId ${a.id})`);
  if (s) lines.push(`Подобласть ${s.no}: ${s.name_cyr} (subId ${s.id})`);
  if (c.type === 'question') {
    lines.push('', `Вопрос (ћирилица): ${c.q.Text.trim()}`, `Pitanje (latinica): ${toLat(c.q.Text_lat || c.q.Text).trim()}`, `Баллы: ${c.q.Points}, нужно выбрать ответов: ${c.q.ChoicesReq}`, 'Варианты ответа:');
    c.q.Choices.forEach((ch, i) => lines.push(`  ${ch.isCorrect ? '[✓]' : '[ ]'} ${i + 1}) ${ch.Text.trim()}`));
    if (c.q.imageUrl) lines.push(`Иллюстрация: ${image(c.q.imageUrl)}`);
  } else if (c.cyr) {
    lines.push('', `Текст (ћирилица): ${c.cyr}`, `Tekst (latinica): ${toLat(c.lat || c.cyr)}`);
    if (c.stress) lines.push(`Ударение: ${c.stress}`);
    if (c.ru) lines.push(`Перевод: ${c.ru}`);
    if (c.extra) lines.push(`Текущее объяснение: ${clip(c.extra, 600)}`);
    if (c.img) lines.push(`Иллюстрация: ${image(c.img)}`);
  }
  lines.push('', 'Что нужно:');
  if (qs.length) qs.forEach((q, i) => lines.push(`  ${i + 1}. ${q}`));
  else lines.push('  1. Объясни подробно и простыми словами.');
  lines.push('', 'Отвечай по-русски. Сербские слова давай кириллицей и латиницей.');
  if (direct && c.q) lines.push('Отметки [✓] взяты из ключа eUprava. Не меняй их. Если не уверен в объяснении, скажи об этом.');
  if (direct && (c.img || c.q?.imageUrl)) lines.push('Если не видишь иллюстрацию, скажи об этом и не додумывай детали.');
  return lines.join('\n');
}
async function drawerSend() {
  if (D.busy || D.request || D.tab !== 'ask') return;
  const payload = drawerPayload();
  if (!payload.userQuestion) return;
  D.busy = true;
  const item = await addInbox(payload);
  D.busy = false;
  if (!item) return;
  closeDrawer();
  softRender();
  toast(item.local ? 'Сохранено в браузере. Скопируйте вопрос в чат с агентом.' : `Отправлено в очередь агенту · № ${item.id}`,
    { kind: 'agent', action: { label: 'Открыть очередь', fn: () => { S.iv.filter = 'pending'; go({ view: 'inbox' }); } } });
}
async function drawerSaveNote(text) {
  const c = D.ctx;
  if (!c || !c.bucket) return;
  const ok = await saveNotes({ action: 'set_note', bucket: c.bucket, key: c.key, text });
  if (!ok) return;
  closeDrawer();
  softRender();
  toast(text.trim() ? 'Заметка сохранена' : 'Заметка удалена');
}

/* ───────────────────────── modal: add custom term / word ───────────────────────── */
let modalSubmit = null, modalReturnFocus = null;
function openModal({ title, lead, fields, submit, onSubmit }) {
  modalSubmit = onSubmit;
  modalReturnFocus = document.activeElement;
  $('#modal-root').innerHTML = `<div class="scrim show" data-action="m-close"></div>
    <form class="modal" id="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
      <header class="drawer-head"><div><div class="eyebrow">Свой материал</div><h2>${esc(title)}</h2></div><button type="button" class="icon-btn" data-action="m-close" aria-label="Закрыть">${ic('x')}</button></header>
      <div class="modal-body">
        ${lead ? `<p class="d-hint">${lead}</p>` : ''}
        ${fields.map(f => `<div class="form-row${f.half ? ' half' : ''}"><label class="d-label" for="m-${f.name}">${esc(f.label)}${f.required ? ' <span class="req">обязательно</span>' : ''}</label>
          ${f.type === 'select' ? `<select id="m-${f.name}" name="${f.name}">${f.options.map(o => `<option value="${esc(o[0])}"${o[0] === f.value ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
            : f.type === 'textarea' ? `<textarea id="m-${f.name}" name="${f.name}" rows="3" placeholder="${esc(f.placeholder || '')}"></textarea>`
            : `<input id="m-${f.name}" name="${f.name}" type="text" placeholder="${esc(f.placeholder || '')}"${f.required ? ' required' : ''} autocomplete="off"${f.sr ? ' lang="sr"' : ''}>`}
          <div class="form-err" hidden>Заполните это поле</div></div>`).join('')}
      </div>
      <footer class="drawer-foot"><button class="btn primary" type="submit">${ic('check')}<span>${esc(submit)}</span></button><button class="btn ghost" type="button" data-action="m-close">Отмена</button></footer>
    </form>`;
  syncInert();
  requestAnimationFrame(() => { const m = $('#modal'); if (m) { m.classList.add('in'); const f = m.querySelector('input,textarea,select'); if (f) f.focus(); } });
}
function closeModal() {
  $('#modal-root').innerHTML = ''; modalSubmit = null;
  syncInert();
  if (modalReturnFocus && document.contains(modalReturnFocus)) modalReturnFocus.focus({ preventScroll: true });
}
function scopeHint() {
  const a = curArea(), s = curSub();
  return a ? `Будет привязано к теме: <b>${esc(s ? `${s.no} ${clip(sr(s.name_cyr), 60)}` : `Область ${a.order}. ${sr(a.name_cyr)}`)}</b>.` : 'Будет показано во всех областях.';
}
function addTermModal() {
  openModal({
    title: 'Добавить свой термин', lead: scopeHint(), submit: 'Добавить термин',
    fields: [
      { name: 'cyr', label: 'Термин на сербском (ћирилица)', required: true, placeholder: 'Раскрсница', sr: true, half: true },
      { name: 'lat', label: 'Latinica', placeholder: 'заполнится автоматически', sr: true, half: true },
      { name: 'ru', label: 'Перевод', required: true, placeholder: 'Перекрёсток' },
      { name: 'meaning', label: 'Значение', type: 'textarea', placeholder: 'Определение своими словами' },
      { name: 'rule', label: 'Источник', placeholder: 'ЗОБС, чл. 7', half: true },
      { name: 'trap', label: 'Ловушка экзамена', placeholder: 'С чем легко перепутать', half: true },
      { name: 'etymology', label: 'Мнемоника', type: 'textarea', placeholder: 'Как запомнить' },
    ],
    onSubmit: async v => {
      const term = Object.assign({}, v, { lat: v.lat || toLat(v.cyr), areas: S.areaId === 'ALL' ? [] : [S.areaId], subcategories: S.subId ? [S.subId] : [], global: S.areaId === 'ALL' });
      if (await saveNotes({ action: 'add_custom_term', term })) { closeModal(); S.tv.search = ''; S.tv.filter = 'all'; softRender(); toast('Термин добавлен'); }
    },
  });
}
function addWordModal() {
  openModal({
    title: 'Добавить слово', lead: scopeHint(), submit: 'Добавить слово',
    fields: [
      { name: 'cyr', label: 'Слово на сербском (ћирилица)', required: true, placeholder: 'зауставити', sr: true, half: true },
      { name: 'lat', label: 'Latinica', placeholder: 'заполнится автоматически', sr: true, half: true },
      { name: 'ru', label: 'Перевод', required: true, placeholder: 'остановить' },
      { name: 'cat', label: 'Категория', type: 'select', options: Object.entries(CAT_LABEL), value: S.wv.cat !== 'all' ? S.wv.cat : 'nouns' },
      { name: 'ex', label: 'Пример из билета', type: 'textarea', placeholder: 'дужни сте да зауставите возило' },
      { name: 'etym', label: 'Мнемоника', type: 'textarea', placeholder: 'Как запомнить' },
    ],
    onSubmit: async v => {
      const word = Object.assign({}, v, { lat: v.lat || toLat(v.cyr), areaId: S.areaId === 'ALL' ? '' : S.areaId, subId: S.subId || '', global: S.areaId === 'ALL' });
      if (await saveNotes({ action: 'add_custom_word', word })) { closeModal(); S.wv.search = ''; S.wv.cat = 'all'; softRender(); toast('Слово добавлено'); }
    },
  });
}

/* ───────────────────────── lightbox ───────────────────────── */
let lbReturnFocus = null;
function openLightbox(src, qId) {
  lbReturnFocus = document.activeElement;
  $('#lightbox-root').innerHTML = `<div class="lightbox" data-action="lb-close" role="dialog" aria-modal="true" aria-label="Иллюстрация к вопросу ${esc(qId)}">
    <div class="lb-bar"><span class="tag mono">qId ${esc(qId)}</span><span class="lb-hint">Нажмите на изображение, чтобы увеличить до 100%</span><a class="btn ghost" href="${esc(src)}" target="_blank" rel="noopener">${ic('ext')}<span>Открыть в новой вкладке</span></a><button class="icon-btn" id="lb-close-btn" data-action="lb-close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="lb-stage"><img src="${esc(src)}" alt="Иллюстрация eUprava к вопросу ${esc(qId)}" data-action="lb-zoom" referrerpolicy="no-referrer"></div>
  </div>`;
  syncInert();
  const btn = $('#lb-close-btn');
  if (btn) btn.focus({ preventScroll: true });
}
const closeLightbox = () => {
  $('#lightbox-root').innerHTML = '';
  syncInert();
  if (lbReturnFocus && document.contains(lbReturnFocus)) lbReturnFocus.focus({ preventScroll: true });
};

/* ───────────────────────── toasts & clipboard ───────────────────────── */
function toast(msg, opts = {}) {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + (opts.kind || '');
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (opts.action) {
    const b = document.createElement('button');
    b.className = 'link'; b.textContent = opts.action.label;
    b.addEventListener('click', () => { opts.action.fn(); el.remove(); });
    el.appendChild(b);
  }
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); }, opts.action ? 6500 : 3200);
}
async function copyText(text, okMsg) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      if (!ok) throw new Error('copy failed');
    }
    toast(okMsg || 'Скопировано');
  } catch (e) { toast('Не удалось скопировать. Разрешите доступ к буферу обмена.', { kind: 'bad' }); }
}

/* ───────────────────────── export / import ───────────────────────── */
function exportJson() {
  const blob = new Blob([JSON.stringify({ exportedAt: stamp(), inbox: { items: S.inbox }, notes: S.notes, progress: S.progress }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `vozacki-ispit-${stamp().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function validateImport(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Корень JSON должен быть объектом');
  const nextInbox = new Map(S.inbox.map(i => [i.id, i]));
  if (d.inbox != null) {
    if (typeof d.inbox !== 'object' || !Array.isArray(d.inbox.items)) throw new Error('inbox.items должен быть массивом');
    for (const i of d.inbox.items) {
      if (!i || typeof i !== 'object' || !i.id || typeof i.userQuestion !== 'string') throw new Error('Некорректный элемент в inbox.items');
      nextInbox.set(String(i.id), Object.assign({}, nextInbox.get(String(i.id)) || {}, {
        id: String(i.id),
        createdAt: String(i.createdAt || stamp()),
        targetType: String(i.targetType || 'general'),
        targetId: String(i.targetId || ''),
        areaId: String(i.areaId || ''),
        subId: String(i.subId || ''),
        contextTitle: String(i.contextTitle || ''),
        contextSnippet: String(i.contextSnippet || ''),
        promptKind: String(i.promptKind || 'custom'),
        userQuestion: i.userQuestion,
        status: i.status === 'answered' ? 'answered' : 'pending',
        agentAnswer: typeof i.agentAnswer === 'string' ? i.agentAnswer : '',
        updatedAt: i.updatedAt ? String(i.updatedAt) : null,
      }));
    }
  }
  const nextNotes = Object.assign(emptyNotes(), JSON.parse(JSON.stringify(S.notes)));
  if (d.notes != null) {
    if (typeof d.notes !== 'object' || Array.isArray(d.notes)) throw new Error('notes должен быть объектом');
    for (const b of ['terms', 'words', 'questions', 'subareas', 'signs']) {
      if (d.notes[b] == null) continue;
      if (typeof d.notes[b] !== 'object' || Array.isArray(d.notes[b])) throw new Error(`notes.${b} должен быть объектом`);
      for (const [k, v] of Object.entries(d.notes[b])) {
        const text = typeof v === 'string' ? v : (v && typeof v === 'object' && typeof v.text === 'string' ? v.text : null);
        if (text == null) throw new Error(`Некорректная заметка notes.${b}.${k}`);
        if (text.trim()) nextNotes[b][k] = { text: text.trim(), updatedAt: (v && v.updatedAt) ? String(v.updatedAt) : stamp() };
      }
    }
    if (d.notes.customTerms != null) {
      if (!Array.isArray(d.notes.customTerms)) throw new Error('notes.customTerms должен быть массивом');
      const have = new Set(nextNotes.customTerms.map(x => String(x.id)));
      for (const t of d.notes.customTerms) {
        if (!t || typeof t !== 'object' || typeof t.cyr !== 'string' || !t.cyr.trim()) throw new Error('Некорректный термин в customTerms');
        if (t.examples != null && !Array.isArray(t.examples)) throw new Error('term.examples должен быть массивом строк');
        if (t.areas != null && !Array.isArray(t.areas)) throw new Error('term.areas должен быть массивом');
        if (t.subcategories != null && !Array.isArray(t.subcategories)) throw new Error('term.subcategories должен быть массивом');
        const id = String(t.id || makeId());
        if (!have.has(id)) {
          have.add(id);
          nextNotes.customTerms.push({
            id, cyr: t.cyr.trim(), lat: String(t.lat || toLat(t.cyr)), ru: String(t.ru || ''),
            meaning: String(t.meaning || ''), rule: String(t.rule || ''), trap: String(t.trap || ''),
            etymology: String(t.etymology || ''),
            areas: (t.areas || []).map(String), subcategories: (t.subcategories || []).map(String),
            examples: (t.examples || []).map(String),
            global: typeof t.global === 'boolean' ? t.global : !((t.areas && t.areas.length) || (t.subcategories && t.subcategories.length)),
          });
        }
      }
    }
    if (d.notes.customWords != null) {
      if (!Array.isArray(d.notes.customWords)) throw new Error('notes.customWords должен быть массивом');
      const have = new Set(nextNotes.customWords.map(x => String(x.id)));
      for (const w of d.notes.customWords) {
        if (!w || typeof w !== 'object' || typeof w.cyr !== 'string' || !w.cyr.trim()) throw new Error('Некорректное слово в customWords');
        const id = String(w.id || makeId());
        if (!have.has(id)) {
          have.add(id);
          nextNotes.customWords.push({
            id, cyr: w.cyr.trim(), lat: String(w.lat || toLat(w.cyr)), ru: String(w.ru || ''),
            cat: String(w.cat || 'nouns'), ex: String(w.ex || ''), etym: String(w.etym || ''),
            areaId: String(w.areaId || ''), subId: String(w.subId || ''),
            global: typeof w.global === 'boolean' ? w.global : !(w.areaId || w.subId),
          });
        }
      }
    }
  }
  const nextProg = {
    answered: mergeProgressMaps(S.progress.answered, d.progress && d.progress.answered),
    marked: mergeProgressMaps(S.progress.marked, d.progress && d.progress.marked),
  };
  return { inbox: [...nextInbox.values()], notes: nextNotes, progress: nextProg };
}
function importJson(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const parsed = JSON.parse(fr.result);
      const next = validateImport(parsed);
      S.inbox = next.inbox;
      S.notes = next.notes;
      S.progress = next.progress;
      LS.set('inbox', S.inbox); LS.set('notes', S.notes); LS.set('progress', S.progress);
      rebuildCustom(); buildMatchers(); recomputeStats(); render();
      toast('Импорт завершён');
    } catch (e) { toast('Ошибка импорта: ' + (e && e.message ? e.message : 'некорректный JSON'), { kind: 'bad' }); }
  };
  fr.readAsText(file);
}

/* ───────────────────────── global search ───────────────────────── */
const GS = { items: [], sel: 0, q: '' };
function runSearch() {
  const pop = $('#gsearch-pop'), input = $('#gsearch-input');
  const raw = input.value.trim(), s = norm(raw);
  GS.q = raw; GS.items = []; GS.sel = 0;
  if (s.length < 2) { pop.hidden = true; return; }
  const groups = [];
  const subs = [];
  S.areas.forEach(a => {
    const aRu = ruLookup(a.name_cyr);
    if (norm(a.name_cyr + ' ' + aRu).includes(s)) subs.push({ a: 'go-area', d: { area: a.id }, main: sr(a.name_cyr), side: (S.showRu && aRu) ? clip(aRu, 46) : `Область ${a.order}`, n: a.questionCount });
    a.subcategories.forEach(x => {
      const xRu = ruLookup(x.name_cyr);
      if (norm(x.name_cyr + ' ' + xRu).includes(s)) subs.push({ a: 'go-sub', d: { area: a.id, sub: x.id }, main: sr(x.name_cyr), side: (S.showRu && xRu) ? clip(xRu, 46) : `Подобласть ${x.no}`, n: x.questionCount });
    });
  });
  if (subs.length) groups.push({ title: 'Области и подобласти', total: subs.length, items: subs.slice(0, 5) });
  const terms = S.allTerms.filter(t => norm([t.cyr, t.lat, t.ru].join(' ')).includes(s));
  const terms2 = terms.length < 5 ? terms.concat(S.allTerms.filter(t => !terms.includes(t) && norm(t.meaning).includes(s))) : terms;
  if (terms2.length) groups.push({ title: 'Термины', total: terms2.length, items: terms2.slice(0, 5).map(t => ({ a: 'open-term', d: { id: t.id }, main: sr(t.cyr, t.lat), side: t.ru })) });
  const words = S.allWords.filter(w => wordSearchText(w).includes(s))
    .sort((a, b) => exactWordMatch(b, s) - exactWordMatch(a, s));
  if (words.length) groups.push({ title: 'Словарь', total: words.length, items: words.slice(0, 5).map(w => ({ a: 'open-word', d: { id: w.key }, main: sr(w.cyr, w.lat), side: w.ru })) });
  const signs = S.signs.filter(sg => norm([sg.title_ru, sg.ru, sg.cyr, sg.lat, String(sg.qId)].join(' ')).includes(s));
  if (signs.length) groups.push({ title: 'Дорожные знаки', total: signs.length, items: signs.slice(0, 5).map(sg => ({ a: 'open-sign', d: { id: sg.id }, main: sg.title_ru, side: `qId ${sg.qId}`, ru: true, mono: true })) });
  let qNote = '';
  if (S.allQ) {
    const qs = searchQuestions(S.allQ, raw);
    if (qs.length) {
      const items = qs.slice(0, 6).map(q => ({ a: 'open-q', d: { qid: q.qId }, main: clip(sr(q.Text, q.Text_lat), 92), side: `qId ${q.qId}`, mono: true }));
      if (qs.length > 6) items.push({ a: 'search-all-q', d: {}, main: `Показать все ${nf(qs.length)} ${plural(qs.length, Q_WORDS)} в билетах`, more: true });
      groups.push({ title: 'Билеты eUprava', total: qs.length, items });
    }
  } else {
    qNote = '<div class="sp-note">Загружаю вопросы для поиска…</div>';
    ensureAll().then(() => { if ($('#gsearch-input').value.trim() === raw && !pop.hidden) runSearch(); }).catch(() => {});
  }
  let k = 0, html = '';
  groups.forEach(g => {
    html += `<div class="sp-group"><div class="sp-h">${g.title}<i>${nf(g.total)}</i></div>`;
    g.items.forEach(it => {
      GS.items.push(it);
      html += `<button class="sp-item${k === 0 ? ' sel' : ''}${it.more ? ' more' : ''}" data-action="gs-pick" data-k="${k}"><span class="sp-main${it.more || it.ru ? '' : ' sr'}" lang="${it.more || it.ru ? 'ru' : L()}">${esc(it.main)}</span>${it.side ? `<span class="sp-side${it.mono ? ' mono' : ''}">${esc(clip(it.side, 46))}</span>` : ''}</button>`;
      k++;
    });
    html += '</div>';
  });
  pop.innerHTML = (html || (qNote ? '' : `<div class="sp-note">Ничего не найдено по запросу «${esc(raw)}»</div>`)) + qNote;
  pop.hidden = false;
}
function pickSearch(k) {
  const it = GS.items[k]; if (!it) return;
  const input = $('#gsearch-input'), raw = GS.q;
  $('#gsearch-pop').hidden = true;
  input.value = ''; input.blur();
  if (it.a === 'go-area') go({ areaId: it.d.area, view: S.view === 'inbox' || S.view === 'cheats' || S.view === 'signs' ? 'terms' : S.view });
  else if (it.a === 'go-sub') go({ areaId: it.d.area, subId: it.d.sub, view: S.view === 'inbox' || S.view === 'cheats' || S.view === 'signs' ? 'terms' : S.view });
  else if (it.a === 'open-term') showTerm(it.d.id);
  else if (it.a === 'open-word') showWord(it.d.id);
  else if (it.a === 'open-sign') showSign(it.d.id);
  else if (it.a === 'open-q') jumpToQuestion(it.d.qid);
  else if (it.a === 'search-all-q') { QV.filter = 'all'; QV.search = raw; QV.mode = 'list'; QV.key = null; go({ areaId: 'ALL', view: 'questions' }, { keepSearch: true }); }
}

/* ───────────────────────── events ───────────────────────── */
function onClick(e) {
  const pop = $('#gsearch-pop');
  if (pop && !pop.hidden && !e.target.closest('#gsearch')) pop.hidden = true;
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action, d = el.dataset;
  switch (a) {
    case 'toggle-sidebar':
      if (window.matchMedia('(max-width: 980px)').matches) { document.body.classList.toggle('sb-open'); syncInert(); }
      else { const c = document.body.classList.toggle('sb-collapsed'); LS.set('sbCollapsed', c); }
      break;
    case 'close-sidebar': document.body.classList.remove('sb-open'); syncInert(); break;
    case 'home': e.preventDefault(); go({ areaId: 'ALL', view: 'terms' }); break;
    case 'set-script': S.script = d.script; LS.set('script', S.script); softRender(); if (D.open) renderDrawer(); break;
    case 'toggle-ru': toggleRu(el); break;
    case 'toggle-theme': S.theme = S.theme === 'dark' ? 'light' : 'dark'; LS.set('theme', S.theme); refreshTopbar(); break;
    case 'open-inbox': S.iv.filter = pendingCount() || !answeredCount() ? 'pending' : 'answered'; go({ view: 'inbox' }); break;
    case 'go-area': go({ areaId: d.area, view: d.view || (S.view === 'inbox' || S.view === 'cheats' || S.view === 'signs' ? 'terms' : S.view) }); break;
    case 'go-sub': go({ areaId: d.area, subId: d.sub, view: d.view || (S.view === 'inbox' || S.view === 'cheats' || S.view === 'signs' ? 'terms' : S.view) }); break;
    case 'toggle-area': if (S.expanded.has(d.area)) S.expanded.delete(d.area); else S.expanded.add(d.area); LS.set('expanded', [...S.expanded]); renderSidebar(); break;
    case 'set-view': go({ view: d.view }, { keepScroll: true }); break;
    case 'toggle-title': {
      const open = el.getAttribute('aria-expanded') !== 'true';
      S.openTitle = open ? scopeKey() : null;
      el.setAttribute('aria-expanded', String(open));
      break;
    }
    /* terms */
    case 't-filter': S.tv.filter = d.f; $$('[data-action="t-filter"]').forEach(b => b.classList.toggle('on', b.dataset.f === d.f)); fillTerms(); break;
    case 't-clear': S.tv.filter = 'all'; S.tv.search = ''; renderMain(); break;
    case 'add-term': addTermModal(); break;
    case 'del-term': if (confirm('Удалить свой термин?')) saveNotes({ action: 'delete_custom_term', id: d.id }).then(ok => { if (ok) { softRender(); toast('Термин удалён'); } }); break;
    case 'open-term': showTerm(d.id); break;
    /* words */
    case 'w-cat': S.wv.cat = d.c; $$('[data-action="w-cat"]').forEach(b => b.classList.toggle('on', b.dataset.c === d.c)); fillWords(); break;
    case 'w-sort': S.wv.sort = d.s; $$('[data-action="w-sort"]').forEach(b => b.classList.toggle('on', b.dataset.s === d.s)); fillWords(); break;
    case 'w-clear': S.wv.cat = 'all'; S.wv.search = ''; renderMain(); break;
    case 'add-word': addWordModal(); break;
    case 'del-word': if (confirm('Удалить своё слово?')) saveNotes({ action: 'delete_custom_word', id: d.id }).then(ok => { if (ok) { softRender(); toast('Слово удалено'); } }); break;
    case 'open-word': showWord(d.id); break;
    /* signs */
    case 's-cat':
      S.sv.cat = d.c;
      $$('[data-action="s-cat"]').forEach(b => { const on = b.dataset.c === d.c; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      fillSigns();
      break;
    case 's-trap':
      S.sv.onlyTrap = !S.sv.onlyTrap;
      { const b = $('#s-trap-btn'); if (b) { b.classList.toggle('on', S.sv.onlyTrap); b.setAttribute('aria-pressed', String(S.sv.onlyTrap)); } }
      fillSigns();
      break;
    case 's-mode':
      S.sv.mode = d.m; S.sv.revealed.clear(); if (d.m !== 'quiz') S.sv.order = null;
      renderMain();
      { const b = $('#s-mode-' + d.m); if (b) b.focus({ preventScroll: true }); }
      break;
    case 's-shuffle': {
      const ids = S.signs.map(x => x.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      S.sv.order = ids; S.sv.revealed.clear(); renderMain();
      { const b = $('#s-shuffle-btn'); if (b) b.focus({ preventScroll: true }); }
      toast('Карточки знаков перемешаны');
      break;
    }
    case 's-reveal':
      if (S.sv.revealed.has(d.id)) S.sv.revealed.delete(d.id); else S.sv.revealed.add(d.id);
      refreshSignCard(d.id, true);
      break;
    case 's-reveal-all': {
      const vis = filteredSigns();
      if (allVisibleRevealed(vis)) vis.forEach(x => S.sv.revealed.delete(x.id));
      else vis.forEach(x => S.sv.revealed.add(x.id));
      fillSigns();
      { const b = $('#s-reveal-all'); if (b) b.focus({ preventScroll: true }); }
      break;
    }
    case 's-clear': S.sv.cat = 'all'; S.sv.search = ''; S.sv.onlyTrap = false; renderMain(); break;
    case 'open-sign': showSign(d.id); break;
    /* questions */
    case 'q-mode':
      if (d.m !== QV.mode) applyQFilter();
      QV.mode = d.m;
      LS.set('qmode', QV.mode);
      $$('[data-action="q-mode"]').forEach(b => b.classList.toggle('on', b.dataset.m === d.m));
      fillQ();
      break;
    case 'q-filter': QV.filter = d.f; applyQFilter(); updateQChips(); fillQ(); break;
    case 'q-clear': QV.filter = 'all'; QV.search = ''; { const i = $('#q-search'); if (i) i.value = ''; } applyQFilter(); updateQChips(); fillQ(); break;
    case 'q-retry': loadQV(); break;
    case 'q-jump': gotoIdx(+d.i, { scroll: 'jump' }); break;
    case 'q-prev': gotoIdx(QV.idx - 1, { scroll: 'nav' }); break;
    case 'q-next': gotoIdx(QV.idx + 1, { scroll: 'nav' }); break;
    case 'q-scroll-jumper': {
      const jw = $('.jumper-wrap');
      if (jw) {
        const y = Math.max(0, window.scrollY + jw.getBoundingClientRect().top - stickyHeaderOffset());
        window.scrollTo({ top: y, behavior: 'smooth' });
        jw.classList.remove('flash');
        void jw.offsetWidth;
        jw.classList.add('flash');
      }
      break;
    }
    case 'q-page': QV.page = Math.max(0, +d.p); QV.idx = QV.page * PAGE; fillQ(); $('#view').scrollIntoView({ block: 'start' }); break;
    case 'q-check': qCheck(+d.qid); break;
    case 'q-reset': qReset(+d.qid); break;
    case 'q-mark': qMark(+d.qid); break;
    case 'q-helper': {
      const id = +d.qid, art = el.closest('.q');
      if (art && art.dataset.focus === '1') { QV.helperSticky = !QV.helperSticky; LS.set('helperSticky', QV.helperSticky); }
      else if (QV.helper.has(id)) QV.helper.delete(id); else QV.helper.add(id);
      refreshQuestion(id);
      break;
    }
    case 'open-q': jumpToQuestion(d.qid); break;
    case 'zoom': openLightbox(d.src, d.qid); break;
    case 'lb-close': if (e.target === el || el.tagName === 'BUTTON') closeLightbox(); else if (!e.target.closest('.lb-bar') && e.target.tagName !== 'IMG') closeLightbox(); break;
    case 'lb-zoom': e.stopPropagation(); el.classList.toggle('zoomed'); el.parentElement.classList.toggle('zoomed'); break;
    /* cheats */
    case 'cheat-jump': jumpToCheat(d.id); break;
    case 'cheat-prev': jumpToCheat(S.cheatIdx - 1); break;
    case 'cheat-next': jumpToCheat(S.cheatIdx + 1); break;
    /* drawer */
    case 'ask': openDrawer(ctxFor(d.type, d.id), 'ask', d.preset); break;
    case 'note': openDrawer(ctxFor(d.type, d.id), 'note'); break;
    case 'd-close': closeDrawer(); break;
    case 'd-tab': D.tab = d.tab; renderDrawer(); { const ta = $(D.tab === 'note' ? '#d-note' : '#d-text'); if (ta) ta.focus(); } break;
    case 'd-preset': {
      const body = $('.drawer-body'), y = body.scrollTop;
      if (D.presets.has(d.id)) D.presets.delete(d.id); else D.presets.add(d.id);
      renderDrawer();
      $('.drawer-body').scrollTop = y;
      $(`.preset[data-id="${d.id}"]`).focus({ preventScroll: true });
      break;
    }
    case 'agent-setup':
      if (D.request || D.busy) break;
      if (D.open) { D.tab = 'setup'; renderDrawer(); }
      else openDrawer(ctxFor('general', ''), 'setup');
      break;
    case 'agent-disconnect': setAgent(null); break;
    case 'agent-ask': askDirect(); break;
    case 'agent-stop': stopAgent(); renderDrawer(); break;
    case 'agent-copy': copyText(D.reply.answer, 'Ответ скопирован'); break;
    case 'd-send': drawerSend(); break;
    case 'd-copy': copyText(drawerPrompt(), 'Промпт скопирован. Вставьте его в чат с агентом.'); break;
    case 'd-gh-issue': openGithubIssue(`[Уточнение] ${D.ctx ? D.ctx.title : 'ПДД Сербии'}`, drawerPrompt()); break;
    case 'd-save-note': drawerSaveNote(D.note); break;
    case 'd-del-note': drawerSaveNote(''); break;
    /* modal */
    case 'm-close': closeModal(); break;
    /* inbox */
    case 'i-filter': S.iv.filter = d.f; renderMain(); break;
    case 'i-refresh': pollInbox(true); break;
    case 'i-copy-all': copyAllPending(); break;
    case 'i-gh-all': {
      const items = S.inbox.filter(i => !isAnswered(i));
      if (!items.length) break;
      const body = `Вопросы из тренажёра ПДД Сербии (${items.length}):\n\n` + items.map((i, k) => inboxItemText(i, k + 1)).join('\n\n');
      openGithubIssue(`[Вопросы из сайта] ${items.length} ${plural(items.length, Q_WORDS)}`, body);
      break;
    }
    case 'i-copy': { const i = S.inbox.find(x => x.id === d.id); if (i) copyText('Уточнение по теории сербского экзамена ПДД (eUprava).\n\n' + inboxItemText(i) + '\n\nОтвечай по-русски, сербские слова давай кириллицей и латиницей.', 'Вопрос скопирован'); break; }
    case 'i-jump': { const i = S.inbox.find(x => x.id === d.id); if (i) jumpToItem(i); break; }
    case 'i-del': if (confirm('Удалить этот вопрос из очереди?')) deleteInbox(d.id).then(ok => { if (ok) { softRender(); toast('Удалено из очереди'); } }); break;
    case 'export': exportJson(); break;
    case 'import': { const f = $('#import-file'); if (f) f.click(); break; }
    /* search */
    case 'gs-pick': pickSearch(+d.k); break;
    /* fallback screen */
    case 'copy-cmd': copyText('python3 scripts/study_server.py', 'Команда скопирована'); break;
    case 'pick-files': { const f = $('#fallback-files'); if (f) f.click(); break; }
    case 'retry-boot': location.reload(); break;
    default: break;
  }
}
const onSearchInput = {
  't-search': debounce(v => { S.tv.search = v; fillTerms(); }, 120),
  'w-search': debounce(v => { S.wv.search = v; fillWords(); }, 120),
  's-search': debounce(v => { S.sv.search = v; fillSigns(); }, 120),
  'q-search': debounce(() => {
    const input = $('#q-search');
    if (!input) return;
    QV.search = input.value;
    applyQFilter();
    updateQChips();
    fillQ();
  }, 160),
  'gsearch-input': debounce(() => runSearch(), 120),
};
function onInput(e) {
  const t = e.target;
  if (t.id === 'agent-url') $('#agent-token').value = '';
  if (t.id === 'd-text') {
    D.text = t.value;
    const empty = !(D.presets.size || D.text.trim());
    $('#d-send').disabled = empty;
    if (agent) $('[data-action="agent-ask"]').disabled = empty;
    return;
  }
  if (t.id === 'd-note') { D.note = t.value; return; }
  if (t.id === 'sb-filter') { S.sbFilter = t.value; fillSidebarAreasSoon(); return; }
  if (onSearchInput[t.id]) onSearchInput[t.id](t.value);
}
function onChange(e) {
  const t = e.target;
  if (t.id === 'agent-format') {
    $('#agent-url').placeholder = agentUrlExample[t.value];
    $('#agent-model-row').hidden = t.value !== 'chat';
    $('#agent-model').required = t.value === 'chat';
    $('#agent-token').value = '';
  }
  if (t.dataset.action === 'q-choose') qChoose(t);
  if (t.id === 'import-file' && t.files[0]) importJson(t.files[0]);
  if (t.id === 'fallback-files' && t.files.length) bootFromFiles(t.files);
  if (t.id === 'jump-n') { const n = parseInt(t.value, 10); if (n >= 1) gotoIdx(n - 1, { scroll: 'nav' }); t.value = ''; }
  if (t.id === 'cheat-picker' && t.value) jumpToCheat(t.value);
}
function onSubmit(e) {
  if (e.target.id === 'agent-setup') { e.preventDefault(); saveAgent(); return; }
  if (e.target.id !== 'modal') return;
  e.preventDefault();
  const v = {}; let bad = null;
  $$('#modal [name]').forEach(f => {
    v[f.name] = f.value.trim();
    const row = f.closest('.form-row'), err = row.querySelector('.form-err');
    const miss = f.required && !v[f.name];
    err.hidden = !miss; row.classList.toggle('invalid', miss);
    if (miss && !bad) bad = f;
  });
  if (bad) { bad.focus(); return; }
  if (modalSubmit) modalSubmit(v);
}
function onKey(e) {
  const t = e.target, typing = t.matches && t.matches('input:not([data-action="q-choose"]), textarea, select, [contenteditable]');
  if (e.key === 'Escape') {
    if ($('#lightbox-root').firstChild) return closeLightbox();
    if ($('#modal')) return closeModal();
    if (D.open) return closeDrawer();
    const pop = $('#gsearch-pop');
    if (!pop.hidden) { pop.hidden = true; $('#gsearch-input').blur(); return; }
    if (document.body.classList.contains('sb-open')) { document.body.classList.remove('sb-open'); syncInert(); }
    return;
  }
  if (t.id === 'gsearch-input') {
    const pop = $('#gsearch-pop');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!GS.items.length) return;
      GS.sel = (GS.sel + (e.key === 'ArrowDown' ? 1 : -1) + GS.items.length) % GS.items.length;
      $$('.sp-item', pop).forEach((b, i) => { b.classList.toggle('sel', i === GS.sel); if (i === GS.sel) b.scrollIntoView({ block: 'nearest' }); });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if ($('#gsearch-input').value.trim() !== GS.q) runSearch();
      pickSearch(GS.sel);
    }
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && D.open) { e.preventDefault(); if (D.tab === 'note') drawerSaveNote(D.note); else if (D.tab === 'ask') askDirect(); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (D.open || $('#modal') || $('#lightbox-root').firstChild || document.body.classList.contains('sb-open')) return;
  if (e.key === '/') { e.preventDefault(); $('#gsearch-input').focus(); return; }
  if (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е') { e.preventDefault(); toggleRu(); return; }
  if (S.view !== 'questions' || QV.mode !== 'focus' || !QV.all || !QV.ids.length || QV.key !== scopeKey() || !$('#q-focus .card.q')) return;
  const qId = QV.ids[QV.idx];
  if (e.key === 'ArrowRight') { e.preventDefault(); gotoIdx(QV.idx + 1, { scroll: 'nav' }); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); gotoIdx(QV.idx - 1, { scroll: 'nav' }); }
  else if (e.key === 'Enter') {
    if (t.closest && t.closest('button, a')) return;
    e.preventDefault();
    if (ansOf(qId)) gotoIdx(QV.idx + 1, { scroll: 'nav' });
    else qCheck(qId);
  } else if (/^[1-9]$/.test(e.key)) {
    const choice = $$('#q-focus input[data-action="q-choose"]')[+e.key - 1];
    if (choice && !choice.disabled) {
      e.preventDefault();
      choice.focus({ preventScroll: true });
      choice.click();
    }
  } else if (e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И') qMark(qId);
}

/* ───────────────────────── boot ───────────────────────── */
function fallbackScreen(detail) {
  document.body.classList.add('no-data');
  $('#main').innerHTML = `<div class="page"><div class="fallback card">
    <div class="eyebrow">Данные не загружены</div>
    <h1 class="ctx-title ru">Откройте приложение через локальный сервер</h1>
    <p>${location.protocol === 'file:' ? 'Файл открыт напрямую (<code>file://</code>). В этом режиме браузер не даёт странице читать соседние JSON-файлы.' : 'Сервер не ответил, и статические файлы из <code>data/</code> недоступны.'}</p>
    <ol class="fallback-steps">
      <li><b>Рекомендуется.</b> Запустите сервер в папке проекта и откройте <a href="http://127.0.0.1:8765/">http://127.0.0.1:8765/</a>. Очередь агенту, заметки и прогресс будут сохраняться в <code>local_state/</code>.
        <div class="cmd"><code>python3 scripts/study_server.py</code><button class="btn ghost" data-action="copy-cmd">${ic('copy')}<span>Копировать</span></button></div></li>
      <li><b>Без сервера.</b> Выберите файлы из папки <code>data/</code>: <code>all_questions.json</code>, <code>glossary_all.json</code>, <code>vocabulary_all.json</code> (и опционально <code>signs_all.json</code>, <code>ru_translations.json</code>). Заметки и прогресс сохранятся в этом браузере.
        <div class="cmd"><button class="btn primary" data-action="pick-files">${ic('upload')}<span>Выбрать файлы данных</span></button><input type="file" id="fallback-files" accept="application/json,.json" multiple hidden><button class="btn ghost" data-action="retry-boot">${ic('refresh')}<span>Повторить загрузку</span></button></div></li>
    </ol>
    ${detail ? `<p class="fallback-err">${esc(detail)}</p>` : ''}
  </div></div>`;
}
function bootFromFiles(files) {
  const want = { 'all_questions.json': null, 'glossary_all.json': null, 'vocabulary_all.json': null, 'signs_all.json': null, 'ru_translations.json': null, 'user_notes.json': null, 'agent_inbox.json': null, 'progress.json': null };
  const picked = Array.from(files).filter(f => f.name in want);
  Promise.all(picked.map(f => f.text().then(t => { want[f.name] = JSON.parse(t); }))).then(() => {
    const miss = ['all_questions.json', 'glossary_all.json', 'vocabulary_all.json'].filter(n => !want[n]);
    if (miss.length) { toast('Не хватает файлов: ' + miss.join(', '), { kind: 'bad' }); return; }
    if (!Array.isArray(want['all_questions.json'].areas) || !Array.isArray(want['glossary_all.json'].terms) || !Array.isArray(want['vocabulary_all.json'].words)) {
      toast('Некорректный формат JSON-файлов данных.', { kind: 'bad' });
      return;
    }
    if (want['ru_translations.json'] && typeof want['ru_translations.json'] === 'object' && !Array.isArray(want['ru_translations.json'])) {
      S.ruMap = want['ru_translations.json'];
      S.ruGen = (S.ruGen || 0) + 1;
    }
    document.body.classList.remove('no-data');
    start(bundleFromStatic(want['all_questions.json'], want['glossary_all.json'], want['vocabulary_all.json'], want['user_notes.json'], want['agent_inbox.json'], want['progress.json'], want['signs_all.json']), 'static');
  }).catch(() => toast('Не удалось прочитать файлы. Нужны JSON из папки data/.', { kind: 'bad' }));
}
function start(bundle, mode) {
  S.mode = mode;
  S.online = mode === 'server';
  initData(bundle);
  ensureRu();
  if (mode === 'server' && LS.get('progressDirty', false)) {
    // Merge local progress with server progress using per-question timestamps (including deletion tombstones).
    const local = LS.get('progress', null);
    if (local) {
      S.progress.answered = mergeProgressMaps(S.progress.answered, local.answered);
      S.progress.marked = mergeProgressMaps(S.progress.marked, local.marked);
      recomputeStats();
      pushProgress();
    }
  }
  LS.set('progress', S.progress);
  inboxSig = sigOf(S.inbox);
  const r = parseHash() || LS.get('last', null);
  if (r && (r.areaId === 'ALL' || S.areaById[r.areaId]) && VIEWS.some(v => v.id === r.view)) applyRoute({ areaId: r.areaId, subId: r.subId && S.subById[r.subId] ? r.subId : null, view: r.view });
  history.replaceState(null, '', hashOf());
  render();
  syncInert();
  window.addEventListener('resize', debounce(() => { syncInert(); syncCheatNav(); }, 150));
  let cheatScrollRaf = 0;
  window.addEventListener('scroll', () => {
    if (S.view !== 'cheats' || cheatScrollRaf) return;
    cheatScrollRaf = requestAnimationFrame(() => { cheatScrollRaf = 0; syncCheatNav(); });
  }, { passive: true });
  inboxReady = true;
  if (mode === 'server') {
    if (S.outbox.length) pollInbox();
    setInterval(() => { if (!document.hidden) pollInbox(); }, 15000);
    window.addEventListener('focus', () => pollInbox());
  }
}
async function boot() {
  $$('[data-icon]').forEach(el => { el.innerHTML = ic(el.dataset.icon) + el.innerHTML; });
  if (LS.get('sbCollapsed', false)) document.body.classList.add('sb-collapsed');
  // The top bar wraps on narrow screens: keep the sticky offsets equal to its real height.
  const topbar = $('#topbar');
  const syncTop = () => document.documentElement.style.setProperty('--top', topbar.offsetHeight + 'px');
  if (window.ResizeObserver) new ResizeObserver(syncTop).observe(topbar);
  syncTop();
  refreshTopbar();
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKey);
  document.addEventListener('error', e => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('q-image')) {
      const fig = t.closest('.q-fig');
      if (fig) fig.innerHTML = `<div class="img-fail">${ic('image')}<span>Иллюстрация не загрузилась. <a href="${esc(t.src)}" target="_blank" rel="noopener">Открыть файл</a></span></div>`;
    } else if (t && t.classList && t.classList.contains('sign-img')) {
      const target = t.closest('.sign-img-btn') || t;
      const box = document.createElement('div');
      box.className = 'img-fail';
      box.innerHTML = `${ic('image')}<span>Иллюстрация не загрузилась. <a href="${esc(t.src)}" target="_blank" rel="noopener">Открыть файл</a></span>`;
      target.replaceWith(box);
    }
  }, true);
  window.addEventListener('popstate', () => { const r = parseHash(); if (r && S.mode !== 'boot') { applyRoute(r); render(); } });
  $('#gsearch-input').addEventListener('focus', () => { if (S.mode !== 'boot') { ensureAll().catch(() => {}); if ($('#gsearch-input').value.trim().length >= 2) runSearch(); } });

  let bundle = null, mode = 'static';
  if (location.protocol !== 'file:') {
    try {
      const h = await API.get('/api/health');
      if (h && h.ok) { bundle = await API.get('/api/bundle'); mode = 'server'; }
    } catch (e) { /* no API: fall back to static files */ }
  }
  if (!bundle) {
    // Browsers block fetch() of neighbour files on file://, so go straight to the file picker.
    if (location.protocol === 'file:') { fallbackScreen(); return; }
    try { bundle = await loadStatic(); } catch (e) { fallbackScreen(e && e.message); return; }
  }
  start(bundle, mode);
}

window.__sde = { toLat, toLatMixed, norm, md, S, QV };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
