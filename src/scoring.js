/**
 * Pure scoring function for Infinite Nebula.
 * 
 * Hard Rule: NEVER hardcode data values (temperatures, names, weights, thresholds) in code.
 * Everything is passed into this function from /data/*.json or /data/config.json.
 * 
 * Formula:
 * For each parameter p:
 *   sim_p = clamp(1 - abs(mars_p - earth_p) / (max_p - min_p), 0, 1)
 *   score = 100 * sum(weight_p * sim_p)
 * Weights must sum to 1; renormalize user-set weights.
 * Gravity, pressure, and radiation are NEVER scored (handled separately as limits).
 */

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function extractParamValue(entity, paramKey) {
  if (entity == null) return 0;
  if (entity.params && entity.params[paramKey] !== undefined) {
    const val = entity.params[paramKey];
    if (typeof val === 'object' && val !== null && 'value' in val) {
      return Number(val.value);
    }
    return Number(val);
  }
  if (entity[paramKey] !== undefined) {
    const val = entity[paramKey];
    if (typeof val === 'object' && val !== null && 'value' in val) {
      return Number(val.value);
    }
    return Number(val);
  }
  return 0;
}

/**
 * Calculates similarity score and breakdown between a Mars zone and an Earth site.
 * 
 * @param {Object} marsEntity - Mars zone object or params mapping
 * @param {Object} earthEntity - Earth site object or params mapping
 * @param {Object} weights - Mapping of parameter keys to weight values (from config)
 * @param {Object} ranges - Mapping of parameter keys to { min, max } bounds (from config)
 * @returns {Object} { score: number, breakdown: Object, normalizedWeights: Object }
 */
export function calculateScore(marsEntity, earthEntity, weights, ranges) {
  if (!weights || typeof weights !== 'object') {
    throw new Error('Weights object is required');
  }
  if (!ranges || typeof ranges !== 'object') {
    throw new Error('Ranges object is required');
  }

  const paramKeys = Object.keys(weights);
  if (paramKeys.length === 0) {
    throw new Error('Weights object must have at least one parameter');
  }

  // Renormalize weights to ensure sum is exactly 1
  let totalWeight = 0;
  for (const key of paramKeys) {
    totalWeight += (Number(weights[key]) || 0);
  }

  const normalizedWeights = {};
  for (const key of paramKeys) {
    normalizedWeights[key] = totalWeight > 0 ? (Number(weights[key]) || 0) / totalWeight : 0;
  }

  let weightedSimilaritySum = 0;
  const breakdown = {};

  for (const key of paramKeys) {
    const range = ranges[key];
    if (!range || typeof range.min !== 'number' || typeof range.max !== 'number') {
      throw new Error(`Missing range definition { min, max } for parameter: ${key}`);
    }

    const marsVal = extractParamValue(marsEntity, key);
    const earthVal = extractParamValue(earthEntity, key);
    const rangeSpan = range.max - range.min;

    let sim_p = 0;
    if (rangeSpan <= 0) {
      sim_p = marsVal === earthVal ? 1 : 0;
    } else {
      const diff = Math.abs(marsVal - earthVal);
      sim_p = clamp(1 - (diff / rangeSpan), 0, 1);
    }

    const weight = normalizedWeights[key];
    const contribution = weight * sim_p;
    weightedSimilaritySum += contribution;

    breakdown[key] = {
      mars: marsVal,
      earth: earthVal,
      diff: Math.abs(marsVal - earthVal),
      similarity: sim_p,
      weight,
      contribution: 100 * contribution
    };
  }

  const finalScore = 100 * weightedSimilaritySum;

  const result = {
    score: finalScore,
    breakdown,
    normalizedWeights,
    valueOf() {
      return this.score;
    }
  };

  return result;
}

// Alias for flexibility
export const calculateSimilarity = calculateScore;
