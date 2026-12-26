import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateScore } from '../src/scoring.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const REQUIRED_PARAMS = [
  'temp_mean_c',
  'temp_swing_c',
  'humidity_pct',
  'slope_deg',
  'relief_m',
  'wind_ms'
];

let totalChecks = 0;
let failedChecks = 0;
const errors = [];

function check(condition, message) {
  totalChecks++;
  if (!condition) {
    failedChecks++;
    errors.push(message);
    console.error(`  ❌ FAIL: ${message}`);
  } else {
    console.log(`  ✓ PASS: ${message}`);
  }
}

function loadJson(relPath) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${relPath}`);
  }
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

console.log('====================================================');
console.log('   INFINITE NEBULA - DATA VALIDATION SUITE');
console.log('====================================================\n');

try {
  // 1. Validate config.json
  console.log('📂 1. Validating /data/config.json...');
  const config = loadJson('data/config.json');

  check(config.weights && typeof config.weights === 'object', 'config has weights object');
  check(config.ranges && typeof config.ranges === 'object', 'config has ranges object');
  check(typeof config.win_threshold === 'number', 'config has win_threshold number');
  check(typeof config.level1_min_gap === 'number', 'config has level1_min_gap number');
  check(typeof config.level2_max_gap === 'number', 'config has level2_max_gap number');
  check(config.diamonds && typeof config.diamonds === 'object', 'config has diamonds object');
  check(typeof config.diamonds.required_per_site['1'] === 'number', 'config.diamonds has level 1 requirement');
  check(typeof config.diamonds.required_per_site['2'] === 'number', 'config.diamonds has level 2 requirement');
  check(typeof config.diamonds.required_per_site['3'] === 'number', 'config.diamonds has level 3 requirement');
  check(config.spaceship_integrity && typeof config.spaceship_integrity === 'object', 'config has spaceship_integrity object');

  // Check weights sum
  let weightSum = 0;
  for (const param of REQUIRED_PARAMS) {
    check(typeof config.weights[param] === 'number', `config.weights.${param} is a number`);
    weightSum += config.weights[param] || 0;
  }
  const weightsSumCloseTo1 = Math.abs(weightSum - 1.0) < 1e-5;
  check(weightsSumCloseTo1, `config.weights sum to 1.0 (actual: ${weightSum.toFixed(4)})`);

  // Check ranges
  for (const param of REQUIRED_PARAMS) {
    const r = config.ranges[param];
    check(r && typeof r.min === 'number' && typeof r.max === 'number' && r.max > r.min,
      `config.ranges.${param} has valid {min, max} with max > min`
    );
  }

  // 2. Validate mars_zones.json
  console.log('\n📂 2. Validating /data/mars_zones.json...');
  const marsZones = loadJson('data/mars_zones.json');
  check(Array.isArray(marsZones) && marsZones.length === 5, 'mars_zones.json has exactly 5 zones');

  const marsMap = new Map();
  for (const [idx, zone] of marsZones.entries()) {
    const id = zone.id;
    check(Boolean(id) && typeof id === 'string', `Zone #${idx + 1} has valid string id "${id}"`);
    check(!marsMap.has(id), `Zone #${idx + 1} id "${id}" is unique`);
    marsMap.set(id, zone);

    check(Boolean(zone.name), `Zone [${id}] has name`);
    check(Boolean(zone.terrain), `Zone [${id}] has terrain`);
    check(Boolean(zone.description), `Zone [${id}] has description`);
    check(Boolean(zone.image), `Zone [${id}] has image`);
    check(Boolean(zone.image_credit), `Zone [${id}] has image_credit`);
    check(zone.coordinates && typeof zone.coordinates.lat === 'number' && typeof zone.coordinates.lon === 'number',
      `Zone [${id}] has valid coordinates {lat, lon}`
    );
    check(typeof zone.demo === 'boolean', `Zone [${id}] has valid demo boolean flag`);

    // Limits
    check(zone.limits && typeof zone.limits.gravity_ms2 === 'number', `Zone [${id}] has limits.gravity_ms2`);
    check(zone.limits && typeof zone.limits.pressure_pa === 'number', `Zone [${id}] has limits.pressure_pa`);
    check(zone.limits && Boolean(zone.limits.radiation_note), `Zone [${id}] has limits.radiation_note`);

    // Params & range bounds
    check(Boolean(zone.params), `Zone [${id}] has params object`);
    if (zone.params) {
      for (const param of REQUIRED_PARAMS) {
        const pObj = zone.params[param];
        check(Boolean(pObj), `Zone [${id}] params.${param} exists`);
        if (pObj) {
          check(typeof pObj.value === 'number', `Zone [${id}] params.${param}.value is a number`);
          check(pObj.source_type === 'measured' || pObj.source_type === 'modeled',
            `Zone [${id}] params.${param}.source_type is "measured" or "modeled" (was: "${pObj.source_type}")`
          );
          check(Boolean(pObj.source), `Zone [${id}] params.${param}.source is provided`);

          // Units in range
          const r = config.ranges[param];
          if (r && typeof pObj.value === 'number') {
            check(pObj.value >= r.min && pObj.value <= r.max,
              `Zone [${id}] params.${param}.value (${pObj.value}) within config range [${r.min}, ${r.max}]`
            );
          }
        }
      }
    }
  }

  // 3. Validate earth_sites.json
  console.log('\n📂 3. Validating /data/earth_sites.json...');
  const earthSites = loadJson('data/earth_sites.json');
  check(Array.isArray(earthSites) && earthSites.length === 15, 'earth_sites.json has 15 placeholder sites');

  const earthMap = new Map();
  for (const [idx, site] of earthSites.entries()) {
    const id = site.id;
    check(Boolean(id) && typeof id === 'string', `Site #${idx + 1} has valid string id "${id}"`);
    check(!earthMap.has(id), `Site #${idx + 1} id "${id}" is unique`);
    earthMap.set(id, site);

    check(Boolean(site.name), `Site [${id}] has name`);
    check(Boolean(site.country), `Site [${id}] has country`);
    check([1, 2, 3].includes(site.difficulty), `Site [${id}] difficulty is 1, 2, or 3 (was: ${site.difficulty})`);
    check(typeof site.famous === 'boolean', `Site [${id}] famous is boolean (was: ${site.famous})`);
    check(Boolean(site.terrain), `Site [${id}] has terrain`);
    check(Boolean(site.description), `Site [${id}] has description`);
    check(Boolean(site.image), `Site [${id}] has image`);
    check(Boolean(site.image_credit), `Site [${id}] has image_credit`);
    check(site.coordinates && typeof site.coordinates.lat === 'number' && typeof site.coordinates.lon === 'number',
      `Site [${id}] has valid coordinates {lat, lon}`
    );
    check(typeof site.demo === 'boolean', `Site [${id}] has valid demo boolean flag`);

    // Limits
    check(site.limits && typeof site.limits.gravity_ms2 === 'number', `Site [${id}] has limits.gravity_ms2`);
    check(site.limits && typeof site.limits.pressure_pa === 'number', `Site [${id}] has limits.pressure_pa`);
    check(site.limits && Boolean(site.limits.radiation_note), `Site [${id}] has limits.radiation_note`);

    // Params & range bounds
    check(Boolean(site.params), `Site [${id}] has params object`);
    if (site.params) {
      for (const param of REQUIRED_PARAMS) {
        const pObj = site.params[param];
        check(Boolean(pObj), `Site [${id}] params.${param} exists`);
        if (pObj) {
          check(typeof pObj.value === 'number', `Site [${id}] params.${param}.value is a number`);
          check(pObj.source_type === 'measured' || pObj.source_type === 'modeled',
            `Site [${id}] params.${param}.source_type is "measured" or "modeled" (was: "${pObj.source_type}")`
          );
          check(Boolean(pObj.source), `Site [${id}] params.${param}.source is provided`);

          // Units in range
          const r = config.ranges[param];
          if (r && typeof pObj.value === 'number') {
            check(pObj.value >= r.min && pObj.value <= r.max,
              `Site [${id}] params.${param}.value (${pObj.value}) within config range [${r.min}, ${r.max}]`
            );
          }
        }
      }
    }
  }

  // 4. Validate questions.json
  console.log('\n📂 4. Validating /data/questions.json and question scoring logic...');
  const questions = loadJson('data/questions.json');
  check(Array.isArray(questions), 'questions.json is an array');

  const level1Questions = questions.filter(q => q.level === 1);
  const level2Questions = questions.filter(q => q.level === 2);
  check(level1Questions.length === 5, 'questions.json has 5 Level 1 questions');
  check(level2Questions.length === 5, 'questions.json has 5 Level 2 questions');

  for (const [idx, q] of questions.entries()) {
    const qLabel = `Q#${idx + 1} (Level ${q.level}, zone: ${q.zone_id})`;
    check(marsMap.has(q.zone_id), `${qLabel} zone_id "${q.zone_id}" exists in mars_zones.json`);
    check(Array.isArray(q.options) && q.options.length === 3, `${qLabel} has exactly 3 options`);

    const uniqueOptions = new Set(q.options);
    check(uniqueOptions.size === 3, `${qLabel} options are distinct`);

    for (const opt of q.options) {
      check(earthMap.has(opt), `${qLabel} option "${opt}" exists in earth_sites.json`);
    }

    check(q.options.includes(q.correct), `${qLabel} correct "${q.correct}" is one of the options`);

    if (marsMap.has(q.zone_id) && q.options.every(opt => earthMap.has(opt))) {
      const zone = marsMap.get(q.zone_id);
      const scoredOptions = q.options.map(optId => {
        const site = earthMap.get(optId);
        const res = calculateScore(zone, site, config.weights, config.ranges);
        return { id: optId, score: res.score };
      }).sort((a, b) => b.score - a.score);

      const topOption = scoredOptions[0];
      const runnerUpOption = scoredOptions[1];
      const gap = topOption.score - runnerUpOption.score;

      check(topOption.id === q.correct,
        `${qLabel} correct option (${q.correct}) scores highest (top: ${topOption.id} with ${topOption.score.toFixed(2)})`
      );

      if (q.level === 1) {
        check(gap >= config.level1_min_gap,
          `${qLabel} Level 1 gap to runner-up >= ${config.level1_min_gap} (actual gap: ${gap.toFixed(2)}: top=${topOption.score.toFixed(2)}, runnerUp=${runnerUpOption.score.toFixed(2)})`
        );
      } else if (q.level === 2) {
        check(gap > 0 && gap <= config.level2_max_gap,
          `${qLabel} Level 2 gap to runner-up > 0 and <= ${config.level2_max_gap} (actual gap: ${gap.toFixed(2)}: top=${topOption.score.toFixed(2)}, runnerUp=${runnerUpOption.score.toFixed(2)})`
        );
      }
    }
  }

  // 5. Validate missions.json
  console.log('\n📂 5. Validating /data/missions.json...');
  const missions = loadJson('data/missions.json');
  check(Array.isArray(missions) && missions.length === 5, 'missions.json has 5 mission briefs');

  for (const [idx, m] of missions.entries()) {
    const mLabel = `Mission #${idx + 1} (zone: ${m.zone_id})`;
    check(marsMap.has(m.zone_id), `${mLabel} zone_id exists in mars_zones.json`);
    check(Boolean(m.brief) && typeof m.brief === 'string', `${mLabel} brief is provided`);
    check(m.expected_weights && typeof m.expected_weights === 'object', `${mLabel} expected_weights is an object`);

    let mWeightSum = 0;
    for (const param of REQUIRED_PARAMS) {
      check(typeof m.expected_weights[param] === 'number', `${mLabel} expected_weights.${param} is a number`);
      mWeightSum += m.expected_weights[param] || 0;
    }
    const mWeightsCloseTo1 = Math.abs(mWeightSum - 1.0) < 1e-5;
    check(mWeightsCloseTo1, `${mLabel} expected_weights sum to 1.0 (actual: ${mWeightSum.toFixed(4)})`);

    // Verify at least one site scores >= win_threshold with expected_weights
    const zone = marsMap.get(m.zone_id);
    let maxMissionScore = 0;
    let winningSite = null;
    for (const site of earthSites) {
      const res = calculateScore(zone, site, m.expected_weights, config.ranges);
      if (res.score > maxMissionScore) {
        maxMissionScore = res.score;
        winningSite = site;
      }
    }
    check(maxMissionScore >= config.win_threshold,
      `${mLabel} top site [${winningSite?.id}] scores >= win_threshold ${config.win_threshold} (actual: ${maxMissionScore.toFixed(2)})`
    );
  }

} catch (err) {
  failedChecks++;
  errors.push(`Critical execution error: ${err.message}`);
  console.error(`\n❌ FATAL: ${err.stack || err.message}`);
}

console.log('\n====================================================');
console.log(`SUMMARY: ${totalChecks} checks run | ${totalChecks - failedChecks} PASSED | ${failedChecks} FAILED`);
console.log('====================================================');

if (failedChecks > 0) {
  console.error('\nFAILURES DETAIL:');
  for (const err of errors) {
    console.error(`- ${err}`);
  }
  process.exit(1);
} else {
  console.log('\n🎉 ALL VALIDATION CHECKS PASSED SUCCESSFULLY!\n');
  process.exit(0);
}
