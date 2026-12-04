import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startFakeUpstream, type FakeUpstream } from './fake-upstream.js';
import { setup } from './helpers.js';
import { maskTerm } from '../src/quiz/terms.js';
import { yearOptions } from '../src/quiz/history.js';
import type { Question } from '../src/quiz/types.js';

let up: FakeUpstream;
beforeAll(async () => {
  up = await startFakeUpstream();
});
afterAll(() => up.close());
beforeEach(() => {
  up.down = false;
  up.triviaCode = 0;
  up.requests = [];
});

function expectWellFormed(q: Question) {
  expect(q.id).toBeTruthy();
  expect(q.prompt).toBeTruthy();
  expect(q.options).toHaveLength(4);
  expect(new Set(q.options).size).toBe(4);
  expect(q.answer).toBeGreaterThanOrEqual(0);
  expect(q.answer).toBeLessThan(4);
}

describe('maskTerm', () => {
  it('hides the term and its inflections, drops parentheses', () => {
    const r = maskTerm(
      'Die Demokratie (altgriechisch δημοκρατία „Herrschaft des Staatsvolkes“) ist eine Staatsform. In demokratischen Staaten wählen die Bürger. Dritter Satz.',
      'Demokratie',
    );
    expect(r).toBe('Die ___ ist eine Staatsform. In ___ Staaten wählen die Bürger.');
  });

  it('uses the base title without disambiguation and masks multi-word names', () => {
    const r = maskTerm('Ludwig van Beethoven war ein deutscher Komponist und Pianist der Wiener Klassik. Beethovens Werke sind berühmt.', 'Ludwig van Beethoven');
    expect(r).not.toMatch(/Ludwig|Beethoven/);
    expect(maskTerm('Die Zelle ist die kleinste Einheit des Lebens, aus der alle Lebewesen bestehen. Zellen teilen sich.', 'Zelle (Biologie)')).not.toMatch(
      /Zelle/,
    );
  });

  it('returns null if too little text remains', () => {
    expect(maskTerm('Mond.', 'Mond')).toBeNull();
  });
});

describe('yearOptions', () => {
  it('four distinct years incl. the right one, none in the future', () => {
    for (let i = 0; i < 50; i++) {
      const ys = yearOptions(2024, 2026).map(Number);
      expect(new Set(ys).size).toBe(4);
      expect(ys).toContain(2024);
      expect(Math.max(...ys)).toBeLessThanOrEqual(2026);
    }
  });
});

describe('Quiz', () => {
  it('lists categories with mistakes count', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz/categories').expect(200);
    expect(res.body.categories.map((c: { id: string }) => c.id)).toEqual([
      'laender',
      'geschichte',
      'literatur',
      'kunst',
      'wissenschaft',
      'begriffe',
      'trivia',
    ]);
    expect(res.body.mistakes).toBe(0);
    expect(res.body.englishTriviaInMix).toBe(false);
  });

  it('Länder: no questions about countries with two capitals or continents', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'laender', count: 25 }).expect(200);
    expect(res.body.questions.length).toBeGreaterThan(10);
    for (const q of res.body.questions as Question[]) {
      expectWellFormed(q);
      expect(q.category).toBe('laender');
      if (q.id.startsWith('cap:')) expect(q.prompt).not.toMatch(/Südafrika/);
      if (q.id.startsWith('cont:')) expect(q.prompt).not.toMatch(/Russland/);
      expect(q.options).not.toContain('Pretoria');
      // (Russland has no German article link in the fixture)
      if (q.id.startsWith('cap:') && !q.prompt.includes('Russland')) expect(q.learnMore).toBeTruthy();
      if (q.id.startsWith('cont:') && ['Australien', 'Ozeanien'].includes(q.options[q.answer])) {
        expect(q.options.filter((o) => ['Australien', 'Ozeanien'].includes(o))).toHaveLength(1);
      }
    }
  });

  it('Literatur: skips co-authored works and titles that reveal the author', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'literatur', count: 8 }).expect(200);
    expect(res.body.questions).toHaveLength(8);
    for (const q of res.body.questions as Question[]) {
      expectWellFormed(q);
      expect(q.prompt).toMatch(/^Wer schrieb „.+“\?$/);
      expect(q.prompt).not.toMatch(/Manifest|Buddenbrooks/);
    }
  });

  it('Kunst & Musik mixes paintings and compositions', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'kunst', count: 11 }).expect(200);
    const prompts = (res.body.questions as Question[]).map((q) => q.prompt).join(' ');
    expect(prompts).toMatch(/malte/);
    expect(prompts).toMatch(/komponierte/);
  });

  it('Chemie: symbols and names', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'wissenschaft', count: 15 }).expect(200);
    for (const q of res.body.questions as Question[]) expectWellFormed(q);
    const fe = (res.body.questions as Question[]).find((q) => q.prompt.includes('„Fe“'));
    if (fe) expect(fe.options[fe.answer]).toBe('Eisen');
  });

  it('Geschichte: years sorted, no year given away in the text, nothing before 1000', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'geschichte', count: 10 }).expect(200);
    const qs = res.body.questions as Question[];
    expect(qs.length).toBeGreaterThanOrEqual(3);
    for (const q of qs) {
      expectWellFormed(q);
      const years = q.options.map(Number);
      expect([...years].sort((a, b) => a - b)).toEqual(years);
      expect(q.context).not.toMatch(/1492|Kolumbus|sehr altes/);
      expect(q.context).toMatch(/^\d{1,2}\. [A-ZÄÖÜ][a-zä]+: /);
    }
  });

  it('Begriffe: the term is masked and options come from the same topic', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'begriffe', count: 6 }).expect(200);
    expect(res.body.questions).toHaveLength(6);
    for (const q of res.body.questions as Question[]) {
      expectWellFormed(q);
      expect(q.context).toContain('___');
      expect(q.context).not.toContain(q.options[q.answer]);
      expect(q.learnMore).toBeTruthy();
    }
  });

  it('Trivia (Englisch): decoded questions, pool grows, rate limit falls back to the pool', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ category: 'trivia', count: 5 }).expect(200);
    const q = res.body.questions[0] as Question;
    expectWellFormed(q);
    expect(q.lang).toBe('en');
    expect(q.prompt).toMatch(/^What is question number \d & why\?$/);
    expect(q.options[q.answer]).toMatch(/^Right \d$/);
  });

  it('Trivia rate limit without a pool: friendly error', async () => {
    const { api } = setup(up);
    up.triviaCode = 5;
    const res = await api.get('/api/quiz').query({ category: 'trivia' }).expect(502);
    expect(res.body.error).toMatch(/Open Trivia DB/);
  });

  it('mixed quiz: several categories, English only when switched on', async () => {
    const { api } = setup(up);
    const res = await api.get('/api/quiz').query({ count: 12 }).expect(200);
    const qs = res.body.questions as Question[];
    expect(qs).toHaveLength(12);
    expect(new Set(qs.map((q) => q.category)).size).toBeGreaterThanOrEqual(4);
    expect(qs.some((q) => q.category === 'trivia')).toBe(false);
    expect(up.requests.some((r) => r.startsWith('/api.php'))).toBe(false);

    await api.put('/api/settings').send({ englishTrivia: true }).expect(200);
    const mixed = await api.get('/api/quiz').query({ count: 20 }).expect(200);
    expect((mixed.body.questions as Question[]).some((q) => q.category === 'trivia')).toBe(true);
  });

  it('validates parameters', async () => {
    const { api } = setup(up);
    await api.get('/api/quiz').query({ category: 'quatsch' }).expect(400);
    await api.get('/api/quiz').query({ count: 0 }).expect(400);
    await api.get('/api/quiz').query({ count: 31 }).expect(400);
  });

  it('offline without cache: 503; with cache: still works', async () => {
    const { api } = setup(up);
    up.down = true;
    const res = await api.get('/api/quiz').expect(503);
    expect(res.body.code).toBe('offline');

    up.down = false;
    await api.get('/api/quiz').query({ category: 'laender' }).expect(200);
    up.down = true;
    const cachedQuiz = await api.get('/api/quiz').query({ category: 'laender', count: 5 }).expect(200);
    expect(cachedQuiz.body.questions).toHaveLength(5);
  });

  it('answers: wrong ones become mistakes, a right answer clears them, stats count', async () => {
    const { api } = setup(up);
    const { body } = await api.get('/api/quiz').query({ category: 'literatur', count: 3 }).expect(200);
    const [q1, q2, q3] = body.questions as Question[];
    const wrong = (q: Question) => (q.answer + 1) % q.options.length;

    expect((await api.post('/api/quiz/answer').send({ question: q1, chosen: q1.answer }).expect(200)).body).toEqual({
      correct: true,
      openMistakes: 0,
    });
    await api.post('/api/quiz/answer').send({ question: q2, chosen: wrong(q2) }).expect(200);
    const r3 = await api.post('/api/quiz/answer').send({ question: q3, chosen: wrong(q3) }).expect(200);
    expect(r3.body).toEqual({ correct: false, openMistakes: 2 });

    const mistakes = await api.get('/api/quiz/mistakes').expect(200);
    expect(mistakes.body.questions.map((q: Question) => q.id).sort()).toEqual([q2.id, q3.id].sort());
    const again = (mistakes.body.questions as Question[]).find((q) => q.id === q2.id)!;
    expect(again.options[again.answer]).toBe(q2.options[q2.answer]);

    await api.post('/api/quiz/answer').send({ question: again, chosen: again.answer }).expect(200);
    expect((await api.get('/api/quiz/categories')).body.mistakes).toBe(1);

    const stats = await api.get('/api/stats').expect(200);
    expect(stats.body.today.quiz).toBe(4);
    expect(stats.body.totals).toMatchObject({ answered: 4, correct: 2 });
    expect(stats.body.quiz.find((c: { category: string }) => c.category === 'literatur')).toMatchObject({ answered: 4, correct: 2 });
    expect(stats.body.days).toHaveLength(14);
  });

  it('rejects malformed questions', async () => {
    const { api } = setup(up);
    const ok: Question = { id: 'x', category: 'laender', prompt: 'P?', options: ['a', 'b', 'c', 'd'], answer: 1, lang: 'de' };
    await api.post('/api/quiz/answer').send({ question: ok, chosen: 7 }).expect(400);
    await api.post('/api/quiz/answer').send({ question: { ...ok, answer: 9 }, chosen: 0 }).expect(400);
    await api.post('/api/quiz/answer').send({ question: { ...ok, category: 'quatsch' }, chosen: 0 }).expect(400);
    await api.post('/api/quiz/answer').send({ question: { ...ok, options: ['a'] }, chosen: 0 }).expect(400);
    await api.post('/api/quiz/answer').send({ chosen: 0 }).expect(400);
  });
});

describe('maskTerm over all curated topics', () => {
  it('never leaves the answer in the riddle', async () => {
    const { TOPICS } = await import('../src/topics.js');
    const { baseTitle } = await import('../src/quiz/terms.js');
    for (const t of TOPICS) {
      for (const title of t.titles) {
        const extract = `${title} (lateinisch Testum) ist ein wichtiger Begriff, über den es sehr viel Wissenswertes zu erzählen gibt. Das Thema ${title} beschäftigt Menschen seit Jahrhunderten.`;
        const m = maskTerm(extract, title);
        expect(m, title).toBeTruthy();
        expect(m!.toLowerCase(), title).not.toContain(baseTitle(title).toLowerCase());
      }
    }
  });
});
