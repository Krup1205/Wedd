/**
 * Pure, framework-free logic module for Samiya weds Riyaz.
 * Works both in the browser via global `InvitationCore` (including file://)
 * and in Node.js unit tests via CommonJS/ESM interop.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.InvitationCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Parse the configured wedding countdown target into epoch milliseconds.
   * Uses the visitor's local time zone unless a non-empty ISO offset (e.g. "+05:30") is provided.
   *
   * @param {{ year: number, month: number, day: number, hour: number, minute?: number, second?: number, timezoneOffset?: string }} target
   * @returns {number}
   */
  function parseTargetDate(target) {
    var minute = target.minute || 0;
    var second = target.second || 0;
    if (target.timezoneOffset && typeof target.timezoneOffset === 'string' && target.timezoneOffset.trim() !== '') {
      var pad = function (n) { return String(n).padStart(2, '0'); };
      var iso =
        String(target.year).padStart(4, '0') + '-' +
        pad(target.month) + '-' +
        pad(target.day) + 'T' +
        pad(target.hour) + ':' +
        pad(minute) + ':' +
        pad(second) +
        target.timezoneOffset.trim();
      var parsed = Date.parse(iso);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
    return new Date(target.year, target.month - 1, target.day, target.hour, minute, second, 0).getTime();
  }

  /**
   * Compute remaining days, hours, minutes, seconds directly from clock timestamps.
   * Holds cleanly at zeros when target has passed.
   *
   * @param {number} targetMs
   * @param {number} nowMs
   */
  function computeCountdown(targetMs, nowMs) {
    var rawDiff = targetMs - nowMs;
    if (!Number.isFinite(rawDiff) || rawDiff <= 0) {
      return {
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        daysText: '00',
        hoursText: '00',
        minutesText: '00',
        secondsText: '00',
        isComplete: true
      };
    }

    var totalSeconds = Math.floor(rawDiff / 1000);
    var days = Math.floor(totalSeconds / 86400);
    var remAfterDays = totalSeconds % 86400;
    var hours = Math.floor(remAfterDays / 3600);
    var remAfterHours = remAfterDays % 3600;
    var minutes = Math.floor(remAfterHours / 60);
    var seconds = remAfterHours % 60;

    return {
      days: days,
      hours: hours,
      minutes: minutes,
      seconds: seconds,
      daysText: String(days).padStart(2, '0'),
      hoursText: String(hours).padStart(2, '0'),
      minutesText: String(minutes).padStart(2, '0'),
      secondsText: String(seconds).padStart(2, '0'),
      isComplete: false
    };
  }

  /**
   * Identify which digit positions changed between two formatted numeric strings.
   * Only changed indices animate inside the clipped medallion windows.
   *
   * @param {string} prevText
   * @param {string} nextText
   * @returns {{ digits: string[], changedIndices: number[] }}
   */
  function diffDigits(prevText, nextText) {
    var next = String(nextText || '00');
    var prev = typeof prevText === 'string' ? prevText : '';
    var digits = next.split('');
    var changedIndices = [];

    if (prev.length !== next.length) {
      for (var i = 0; i < digits.length; i++) {
        changedIndices.push(i);
      }
      return { digits: digits, changedIndices: changedIndices };
    }

    for (var j = 0; j < digits.length; j++) {
      if (prev.charAt(j) !== next.charAt(j)) {
        changedIndices.push(j);
      }
    }
    return { digits: digits, changedIndices: changedIndices };
  }

  /**
   * Format a calm, once-a-minute screen-reader sentence (no noisy seconds churn).
   *
   * @param {{ days: number, hours: number, minutes: number, isComplete: boolean }} parts
   * @returns {string}
   */
  function formatAriaCountdown(parts) {
    if (!parts || parts.isComplete) {
      return '0 days, 0 hours, 0 minutes.';
    }
    var plural = function (val, unit) {
      return val + ' ' + unit + (val === 1 ? '' : 's');
    };
    return (
      plural(parts.days, 'day') + ', ' +
      plural(parts.hours, 'hour') + ', ' +
      plural(parts.minutes, 'minute') + '.'
    );
  }

  /**
   * Compute normalized [0, 1] orbital progress values for the four countdown rings.
   *
   * @param {{ days: number, hours: number, minutes: number, seconds: number, isComplete?: boolean }} parts
   * @param {number} [daysScale=30]
   */
  function computeRingProgress(parts, daysScale) {
    if (!parts || parts.isComplete) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    }
    var maxDays = typeof daysScale === 'number' && daysScale > 0 ? daysScale : 30;
    var clamp01 = function (v) { return Math.max(0, Math.min(1, v)); };
    return {
      days: clamp01((parts.days % maxDays === 0 && parts.days > 0 ? maxDays : Math.min(parts.days, maxDays)) / maxDays),
      hours: clamp01(parts.hours / 24),
      minutes: clamp01(parts.minutes / 60),
      seconds: clamp01(parts.seconds / 60)
    };
  }

  /**
   * Decide whether Lite Mode should activate on this device.
   * Always honours prefers-reduced-motion and Save-Data, plus ultra-low-memory (<= 1 GB) / dual-core devices.
   *
   * @param {{ reducedMotion?: boolean, saveData?: boolean, deviceMemory?: number, hardwareConcurrency?: number }} env
   * @returns {boolean}
   */
  function shouldEnableLiteMode(env) {
    if (!env) return false;
    if (env.reducedMotion === true) return true;
    if (env.saveData === true) return true;
    if (typeof env.deviceMemory === 'number' && env.deviceMemory > 0 && env.deviceMemory <= 1) {
      return true;
    }
    if (typeof env.hardwareConcurrency === 'number' && env.hardwareConcurrency > 0 && env.hardwareConcurrency <= 2) {
      return true;
    }
    return false;
  }

  /**
   * Advance or step back a slideshow index safely.
   *
   * @param {number} current
   * @param {number} total
   * @param {number} [delta=1]
   * @returns {number}
   */
  function getNextSlideIndex(current, total, delta) {
    if (!Number.isFinite(total) || total <= 1) return 0;
    var step = typeof delta === 'number' && Number.isFinite(delta) ? delta : 1;
    var safeCurrent = Number.isFinite(current) ? current : 0;
    return ((safeCurrent + step) % total + total) % total;
  }

  /**
   * Safe wrapper around sessionStorage/localStorage for private/in-app browsers.
   *
   * @param {Storage | null | undefined} storage
   */
  function createSafeStorage(storage) {
    return {
      get: function (key) {
        try {
          return storage ? storage.getItem(key) : null;
        } catch (_err) {
          return null;
        }
      },
      set: function (key, value) {
        try {
          if (storage) storage.setItem(key, String(value));
          return true;
        } catch (_err) {
          return false;
        }
      }
    };
  }

  /**
   * Check whether a slide manifest entry has usable optimized image metadata.
   *
   * @param {any} slide
   * @returns {boolean}
   */
  function isValidPhotoSlide(slide) {
    return Boolean(
      slide &&
      typeof slide === 'object' &&
      typeof slide.fallback === 'string' &&
      slide.fallback.trim().length > 0
    );
  }

  return {
    parseTargetDate: parseTargetDate,
    computeCountdown: computeCountdown,
    computeRingProgress: computeRingProgress,
    diffDigits: diffDigits,
    formatAriaCountdown: formatAriaCountdown,
    shouldEnableLiteMode: shouldEnableLiteMode,
    getNextSlideIndex: getNextSlideIndex,
    createSafeStorage: createSafeStorage,
    isValidPhotoSlide: isValidPhotoSlide
  };
});
