import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../public/js/core.js') as {
  parseTargetDate: (target: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute?: number;
    second?: number;
    timezoneOffset?: string;
  }) => number;
  computeCountdown: (targetMs: number, nowMs: number) => {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    daysText: string;
    hoursText: string;
    minutesText: string;
    secondsText: string;
    isComplete: boolean;
  };
  diffDigits: (prevText: string | null, nextText: string) => {
    digits: string[];
    changedIndices: number[];
  };
  formatAriaCountdown: (parts: {
    days: number;
    hours: number;
    minutes: number;
    isComplete: boolean;
  }) => string;
  computeRingProgress: (
    parts: {
      days: number;
      hours: number;
      minutes: number;
      seconds: number;
      isComplete?: boolean;
    },
    daysScale?: number
  ) => {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  };
  shouldEnableLiteMode: (env: {
    reducedMotion?: boolean;
    saveData?: boolean;
    deviceMemory?: number;
    hardwareConcurrency?: number;
  }) => boolean;
  getNextSlideIndex: (current: number, total: number, delta?: number) => number;
  createSafeStorage: (storage: {
    getItem: (k: string) => string | null;
    setItem: (k: string, v: string) => void;
  } | null) => {
    get: (k: string) => string | null;
    set: (k: string, v: string) => boolean;
  };
  isValidPhotoSlide: (slide: unknown) => boolean;
};

test('parseTargetDate resolves local time by default and honours explicit ISO offset', () => {
  const localMs = Core.parseTargetDate({ year: 2026, month: 12, day: 26, hour: 14 });
  const expectedLocal = new Date(2026, 11, 26, 14, 0, 0, 0).getTime();
  assert.equal(localMs, expectedLocal);

  const offsetMs = Core.parseTargetDate({
    year: 2026,
    month: 12,
    day: 26,
    hour: 14,
    timezoneOffset: '+05:30',
  });
  assert.equal(offsetMs, Date.parse('2026-12-26T14:00:00+05:30'));
});

test('computeCountdown computes exact future duration and zero-pads two digits', () => {
  const target = Date.UTC(2026, 11, 26, 14, 0, 0);
  const now = Date.UTC(2026, 11, 24, 9, 54, 51); // 2d 4h 5m 9s remaining
  const res = Core.computeCountdown(target, now);
  assert.equal(res.isComplete, false);
  assert.equal(res.days, 2);
  assert.equal(res.hours, 4);
  assert.equal(res.minutes, 5);
  assert.equal(res.seconds, 9);
  assert.equal(res.daysText, '02');
  assert.equal(res.hoursText, '04');
  assert.equal(res.minutesText, '05');
  assert.equal(res.secondsText, '09');
});

test('computeCountdown supports triple-digit days and clamps at zero when passed', () => {
  const target = Date.UTC(2026, 11, 26, 14, 0, 0);
  const far = target - 125 * 86400 * 1000;
  assert.equal(Core.computeCountdown(target, far).daysText, '125');

  const exact = Core.computeCountdown(target, target);
  assert.equal(exact.isComplete, true);
  assert.equal(exact.daysText, '00');
  assert.equal(exact.secondsText, '00');

  const past = Core.computeCountdown(target, target + 999999);
  assert.equal(past.isComplete, true);
  assert.equal(past.hoursText, '00');
  assert.equal(past.minutesText, '00');
});

test('diffDigits flags only the changed digit indices', () => {
  assert.deepEqual(Core.diffDigits('49', '48'), { digits: ['4', '8'], changedIndices: [1] });
  assert.deepEqual(Core.diffDigits('40', '39'), { digits: ['3', '9'], changedIndices: [0, 1] });
  assert.deepEqual(Core.diffDigits('19', '19'), { digits: ['1', '9'], changedIndices: [] });
  assert.deepEqual(Core.diffDigits('100', '99'), { digits: ['9', '9'], changedIndices: [0, 1] });
});

test('formatAriaCountdown formats accessible minute-level summary', () => {
  assert.equal(
    Core.formatAriaCountdown({ days: 1, hours: 1, minutes: 1, isComplete: false }),
    '1 day, 1 hour, 1 minute.'
  );
  assert.equal(
    Core.formatAriaCountdown({ days: 19, hours: 3, minutes: 0, isComplete: false }),
    '19 days, 3 hours, 0 minutes.'
  );
  assert.equal(
    Core.formatAriaCountdown({ days: 0, hours: 0, minutes: 0, isComplete: true }),
    '0 days, 0 hours, 0 minutes.'
  );
});

test('computeRingProgress computes normalized orbital progress ratios and clamps cleanly', () => {
  assert.deepEqual(
    Core.computeRingProgress({ days: 15, hours: 12, minutes: 30, seconds: 45, isComplete: false }, 30),
    { days: 0.5, hours: 0.5, minutes: 0.5, seconds: 0.75 }
  );
  assert.deepEqual(
    Core.computeRingProgress({ days: 0, hours: 0, minutes: 0, seconds: 0, isComplete: true }, 30),
    { days: 0, hours: 0, minutes: 0, seconds: 0 }
  );
  assert.equal(
    Core.computeRingProgress({ days: 90, hours: 6, minutes: 0, seconds: 0, isComplete: false }, 30).days,
    1
  );
});

test('shouldEnableLiteMode activates on reduced motion, save-data, ultra-low RAM (<=1GB), or dual-core CPU (<=2)', () => {
  assert.equal(Core.shouldEnableLiteMode({}), false);
  assert.equal(Core.shouldEnableLiteMode({ deviceMemory: 8, hardwareConcurrency: 8 }), false);
  assert.equal(Core.shouldEnableLiteMode({ deviceMemory: 2, hardwareConcurrency: 4 }), false);
  assert.equal(Core.shouldEnableLiteMode({ reducedMotion: true }), true);
  assert.equal(Core.shouldEnableLiteMode({ saveData: true }), true);
  assert.equal(Core.shouldEnableLiteMode({ deviceMemory: 1, hardwareConcurrency: 8 }), true);
  assert.equal(Core.shouldEnableLiteMode({ deviceMemory: 8, hardwareConcurrency: 2 }), true);
});

test('getNextSlideIndex wraps cleanly forward, backward, and handles single-slide mode', () => {
  assert.equal(Core.getNextSlideIndex(0, 3), 1);
  assert.equal(Core.getNextSlideIndex(2, 3), 0);
  assert.equal(Core.getNextSlideIndex(0, 3, -1), 2);
  assert.equal(Core.getNextSlideIndex(0, 1), 0);
  assert.equal(Core.getNextSlideIndex(0, 0), 0);
});

test('createSafeStorage never throws when browser storage is blocked', () => {
  const blocked = Core.createSafeStorage({
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
  });
  assert.equal(blocked.get('k'), null);
  assert.equal(blocked.set('k', '1'), false);

  const mem = new Map<string, string>();
  const working = Core.createSafeStorage({
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => { mem.set(k, v); },
  });
  assert.equal(working.set('opened', '1'), true);
  assert.equal(working.get('opened'), '1');
});

test('source files contain zero matches for removed terms and include exact approved copy', () => {
  const files = ['index.html', 'public/css/styles.css', 'public/js/core.js', 'public/js/main.js'];
  const content = files.map((f) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8')).join('\n');

  const forbidden = [
    'bWVo' + 'bmRp',
    'cnN2' + 'cA==',
    'a2luZGx5IHJlcGx5',
    'Y2FwdHVyZWQgbW9tZW50cw==',
    'b3VyIGxvdmUgc3Rvcnk=',
    'd2hlbiAmIHdoZXJl',
    'bWFkZSB3aXRoIGxvdmU=',
    'YmFjay10by10b3A=',
    'bGlnaHRib3g=',
  ].map((b64) => new RegExp(Buffer.from(b64, 'base64').toString('utf8'), 'i'));
  for (const re of forbidden) {
    assert.equal(re.test(content), false, `Removed phrase found matching ${re.source.length} chars`);
  }

  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  const requiredStrings = [
    'Samiya weds Riyaz',
    "You're Invited",
    'WE ARE GETTING MARRIED',
    '24 — 27 DECEMBER 2026',
    '“Two Hearts. One Beautiful Journey.”',
    'A COUNTDOWN TO FOREVER',
    'THE CELEBRATIONS',
    'A Celebration of Love and Togetherness',
    'Open Invitation',
    'Haldi',
    '25 December 2026',
    '9 AM',
    'Wedding',
    '26 December 2026',
    '2 PM',
    'Reception',
    '27 December 2026',
    '4 PM',
    'data-location-link="haldi"',
    'data-location-link="wedding"',
    'data-location-link="reception"',
    'id="bg-floral-layer"',
    'id="touch-sparkle-layer"',
    'id="scroll-progress-bar"',
    'data-ring="days"',
    'data-ring="seconds"',
  ];
  for (const s of requiredStrings) {
    assert.equal(html.includes(s), true, `Missing required copy or hook in index.html: ${s}`);
  }
  assert.equal(html.includes('slideshow-toggle'), false, 'Slideshow stop button must be removed');
});
