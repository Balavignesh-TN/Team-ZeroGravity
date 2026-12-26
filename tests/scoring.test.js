import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateScore, calculateSimilarity } from '../src/scoring.js';

test('calculateScore: perfect match returns score of 100', () => {
  const mars = {
    params: {
      temp_mean_c: { value: -20 },
      humidity_pct: { value: 10 }
    }
  };
  const earth = {
    params: {
      temp_mean_c: { value: -20 },
      humidity_pct: { value: 10 }
    }
  };
  const weights = { temp_mean_c: 0.5, humidity_pct: 0.5 };
  const ranges = {
    temp_mean_c: { min: -100, max: 50 },
    humidity_pct: { min: 0, max: 100 }
  };

  const result = calculateScore(mars, earth, weights, ranges);
  assert.equal(Math.round(result.score), 100);
  assert.equal(result.breakdown.temp_mean_c.similarity, 1);
  assert.equal(result.breakdown.humidity_pct.similarity, 1);
});

test('calculateScore: maximum divergence clamps to 0', () => {
  const mars = {
    params: {
      temp_mean_c: { value: -100 }
    }
  };
  const earth = {
    params: {
      temp_mean_c: { value: 50 }
    }
  };
  const weights = { temp_mean_c: 1.0 };
  const ranges = {
    temp_mean_c: { min: -100, max: 50 } // span 150, diff 150 -> sim = 0
  };

  const result = calculateScore(mars, earth, weights, ranges);
  assert.equal(result.score, 0);
  assert.equal(result.breakdown.temp_mean_c.similarity, 0);
});

test('calculateScore: difference beyond range span clamps to 0 without going negative', () => {
  const mars = {
    params: {
      temp_mean_c: { value: -120 }
    }
  };
  const earth = {
    params: {
      temp_mean_c: { value: 60 }
    }
  };
  const weights = { temp_mean_c: 1.0 };
  const ranges = {
    temp_mean_c: { min: -100, max: 50 } // span 150, diff 180 -> sim clamp to 0
  };

  const result = calculateScore(mars, earth, weights, ranges);
  assert.equal(result.score, 0);
  assert.equal(result.breakdown.temp_mean_c.similarity, 0);
});

test('calculateScore: renormalizes user weights that do not sum to 1', () => {
  const mars = {
    params: {
      temp_mean_c: { value: 0 },
      humidity_pct: { value: 0 }
    }
  };
  const earth = {
    params: {
      temp_mean_c: { value: 0 },
      humidity_pct: { value: 50 }
    }
  };
  // User weights sum to 4 (1 + 3) -> normalized to 0.25 and 0.75
  const weights = { temp_mean_c: 1, humidity_pct: 3 };
  const ranges = {
    temp_mean_c: { min: -100, max: 50 }, // span 150, diff 0 -> sim 1.0
    humidity_pct: { min: 0, max: 100 }   // span 100, diff 50 -> sim 0.5
  };

  const result = calculateScore(mars, earth, weights, ranges);
  // expected score = 100 * (0.25 * 1.0 + 0.75 * 0.5) = 100 * (0.25 + 0.375) = 62.5
  assert.equal(result.normalizedWeights.temp_mean_c, 0.25);
  assert.equal(result.normalizedWeights.humidity_pct, 0.75);
  assert.equal(result.score, 62.5);
});

test('calculateScore: numeric coercion via valueOf works for comparisons', () => {
  const mars = { params: { wind_ms: { value: 10 } } };
  const earth = { params: { wind_ms: { value: 10 } } };
  const weights = { wind_ms: 1 };
  const ranges = { wind_ms: { min: 0, max: 30 } };

  const result = calculateScore(mars, earth, weights, ranges);
  assert.ok(result >= 70);
  assert.equal(Number(result), 100);
});

test('calculateScore: limits fields (gravity, pressure, radiation) are never scored', () => {
  const mars = {
    params: { temp_mean_c: { value: 0 } },
    limits: { gravity_ms2: 3.71, pressure_pa: 600, radiation_note: "extreme" }
  };
  const earth = {
    params: { temp_mean_c: { value: 0 } },
    limits: { gravity_ms2: 9.81, pressure_pa: 101325, radiation_note: "shielded" }
  };
  const weights = { temp_mean_c: 1.0 };
  const ranges = { temp_mean_c: { min: -100, max: 50 } };

  const result = calculateScore(mars, earth, weights, ranges);
  assert.equal(result.score, 100);
  assert.equal(result.breakdown.gravity_ms2, undefined);
  assert.equal(result.breakdown.pressure_pa, undefined);
  assert.equal(result.breakdown.radiation_note, undefined);
});

test('calculateScore: accepts calculateSimilarity alias', () => {
  assert.equal(typeof calculateSimilarity, 'function');
  assert.equal(calculateSimilarity, calculateScore);
});
