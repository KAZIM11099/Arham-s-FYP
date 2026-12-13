require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const ruleEngine = require('../services/ruleEngine');
const aiClient = require('../services/aiClient');
const fraudService = require('../services/fraudService');
const fraudConfig = require('../config/fraudConfig');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const AI_ROOT = path.join(ROOT, 'ai-service');
const DATA_DIR = path.join(AI_ROOT, 'data');
const MODEL_META_PATH = path.join(AI_ROOT, 'models', 'model_meta.json');
const OUTPUT_PATH = path.join(ROOT, 'docs', 'rules_vs_ai.md');
const COLLUSION_TUNING_PATH = path.join(ROOT, 'docs', '_collusion_tuning.json');
const MODULES = ['ato', 'scam_receiver', 'collusion'];
const SAMPLE_FRAUD = 150;
const SAMPLE_NORMAL = 350;
const REQUEST_CONCURRENCY = 4;
const THRESHOLDS = [0.30, 0.60, 0.85];
const NEUTRAL_FEATURES = {
  ato: {
    device_changed: 0,
    failed_logins_24h: 0,
    amount_z: 0,
    is_new_receiver: 0,
  },
  scam_receiver: {
    receiver_complaints: 0,
    receiver_trust: 65,
    receiver_age_days: 365,
    amount_z: 0,
  },
  collusion: {
    pair_txn_count: 0,
    both_accounts_new: 0,
    reciprocal_5star_count: 0,
    receiver_other_senders_count: 4,
  },
};

function parseCsvLine(line) {
  const cells = [];
  let cell = '';
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (inQuotes && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === ',' && !inQuotes) {
      cells.push(cell);
      cell = '';
    } else {
      cell += character;
    }
  }
  cells.push(cell);
  return cells;
}

function readCsv(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift());
  return lines.map((line) => {
    const cells = parseCsvLine(line);
    return Object.fromEntries(headers.map((header, index) => {
      const value = cells[index] ?? '';
      return [header, header === 'fraud_variant' ? value : Number(value)];
    }));
  });
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function sampleRows(rows, count, random) {
  const shuffled = [...rows];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, count);
}

function createModuleFeatures(module, row, orderedFeatures) {
  const features = { ...NEUTRAL_FEATURES[module] };
  for (const feature of orderedFeatures) features[feature] = row[feature];
  return features;
}

async function getAiRisk(module, features) {
  const serviceUrl = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000')
    .replace(/\/+$/, '');
  const { payload } = aiClient.sanitizeForAi(features);
  const response = await fetch(`${serviceUrl}/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`AI prediction returned HTTP ${response.status}`);
  }
  const result = await response.json();
  const risk = result?.risks?.[module];
  if (!Number.isFinite(risk) || risk < 0 || risk > 1) {
    throw new Error(`AI prediction returned an invalid ${module} risk`);
  }
  return risk;
}

function evaluateApproach(rows, key) {
  const fraudRows = rows.filter((row) => row.is_fraud === 1);
  const normalRows = rows.filter((row) => row.is_fraud === 0);
  const metrics = {};
  for (const threshold of THRESHOLDS) {
    const truePositives = fraudRows.filter((row) => row[key] >= threshold).length;
    metrics[`recall_${threshold.toFixed(2)}`] = truePositives / fraudRows.length;
    if (threshold !== 0.85) {
      const falsePositives = normalRows.filter((row) => row[key] >= threshold).length;
      metrics[`fpr_${threshold.toFixed(2)}`] = falsePositives / normalRows.length;
    }
  }
  return metrics;
}

function recallByVariant(rows) {
  const variants = [...new Set(
    rows
      .filter((row) => row.is_fraud === 1 && row.fraud_variant !== 'label_noise')
      .map((row) => row.fraud_variant),
  )].sort();
  return variants.map((variant) => {
    const variantRows = rows.filter(
      (row) => row.is_fraud === 1
        && row.fraud_variant === variant
        && row.fraud_variant !== 'label_noise',
    );
    return {
      variant,
      count: variantRows.length,
      recall: variantRows.filter((row) => row.combined_policy >= 0.5).length / variantRows.length,
    };
  });
}

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function renderReport(results) {
  const lines = [
    '# Rules vs AI Comparison',
    '',
    `Run date: ${new Date().toISOString()}`,
    '',
    'This comparison uses simulated shifted CSV data. It is not evidence of real-world fraud accuracy.',
    '',
    `Per module sample: ${SAMPLE_FRAUD} labeled fraud rows and ${SAMPLE_NORMAL} labeled normal rows, selected with a fixed seed.`,
    '',
    '## Metrics by approach',
    '',
    '| Module | Approach | Recall @ 0.30 | Recall @ 0.60 | Recall @ 0.85 | FPR @ 0.30 | FPR @ 0.60 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  const consoleRows = [];
  for (const module of MODULES) {
    for (const approach of ['rules', 'ai', 'combined_max', 'combined_policy']) {
      const metrics = results[module].metrics[approach];
      const row = {
        module,
        approach,
        recall030: percent(metrics['recall_0.30']),
        recall060: percent(metrics['recall_0.60']),
        recall085: percent(metrics['recall_0.85']),
        fpr030: percent(metrics['fpr_0.30']),
        fpr060: percent(metrics['fpr_0.60']),
      };
      consoleRows.push(row);
      lines.push(
        `| ${module} | ${approach} | ${row.recall030} | ${row.recall060} `
        + `| ${row.recall085} | ${row.fpr030} | ${row.fpr060} |`,
      );
    }
  }

  lines.push(
    '',
    '## Combined recall by fraud variant',
    '',
    '| Module | Fraud variant | Sampled rows | Recall @ 0.50 |',
    '| --- | --- | ---: | ---: |',
  );
  for (const module of MODULES) {
    for (const item of results[module].variantRecall) {
      lines.push(
        `| ${module} | ${item.variant} | ${item.count} | ${percent(item.recall)} |`,
      );
    }
  }
  const labelNoiseNote = 'label_noise rows are normal-looking rows whose labels were flipped on purpose, low recall is expected';
  lines.push('', labelNoiseNote, '');

  const recallImprovements = [];
  const extraFalseAlarms = [];
  const blockRecallTradeoffs = [];
  for (const module of MODULES) {
    const rules = results[module].metrics.rules;
    const ai = results[module].metrics.ai;
    const combinedMax = results[module].metrics.combined_max;
    const combinedPolicy = results[module].metrics.combined_policy;
    if (combinedPolicy['recall_0.85'] < combinedMax['recall_0.85']) {
      blockRecallTradeoffs.push(
        `${module}: ${percent(combinedMax['recall_0.85'])} to ${percent(combinedPolicy['recall_0.85'])}`,
      );
    }
    for (const threshold of ['0.30', '0.60', '0.85']) {
      if (ai[`recall_${threshold}`] > rules[`recall_${threshold}`]) {
        recallImprovements.push(`${module} at ${threshold}`);
      }
    }
    for (const threshold of ['0.30', '0.60']) {
      if (ai[`fpr_${threshold}`] > rules[`fpr_${threshold}`]) {
        extraFalseAlarms.push(`${module} at ${threshold}`);
      }
    }
  }
  lines.push(
    '',
    '## Conclusion',
    '',
    recallImprovements.length
      ? `Compared with rules-only, AI-only adds recall for ${recallImprovements.join(', ')}.`
      : 'Compared with rules-only, AI-only adds no recall at the measured thresholds in this sample.',
    extraFalseAlarms.length
      ? `AI-only has more false alarms for ${extraFalseAlarms.join(', ')}.`
      : 'AI-only has no higher measured false-positive rates than rules-only in this sample.',
    blockRecallTradeoffs.length
      ? `At the block threshold, combined_policy recall is lower than combined_max for ${blockRecallTradeoffs.join(', ')}.`
      : 'At the block threshold, combined_policy recall is not lower than combined_max for these sampled rows.',
    'This is the policy cost: capping AI may reduce block-level recall. The benefit is that AI alone cannot auto-block: a strong AI risk can still send the payment to admin review, while a block requires rule risk of at least 0.60. The tables show false-positive rates and recall for the sampled rows. All results are from simulated data and do not establish real-world fraud performance.',
    '',
  );

  let tuningRows = null;
  if (fs.existsSync(COLLUSION_TUNING_PATH)) {
    const tuning = JSON.parse(fs.readFileSync(COLLUSION_TUNING_PATH, 'utf8'));
    tuningRows = ['before', 'after'].map((period) => ({
      period,
      rulesFpr: percent(tuning[period].rulesFprAt030),
      policyRecall: percent(tuning[period].combinedPolicyRecallAt060),
    }));
    lines.push(
      '## Collusion rule tuning',
      '',
      '| Measurement | Before | After |',
      '| --- | ---: | ---: |',
      `| Collusion rules FPR @ 0.30 | ${tuningRows[0].rulesFpr} | ${tuningRows[1].rulesFpr} |`,
      `| Collusion combined-policy recall @ 0.60 | ${tuningRows[0].policyRecall} | ${tuningRows[1].policyRecall} |`,
      '',
    );
  }
  console.log('\nRules vs AI metrics:');
  console.table(consoleRows);
  if (tuningRows) {
    console.log('\nCollusion rule tuning (before vs after):');
    console.table([
      {
        measurement: 'Rules FPR @ 0.30',
        before: tuningRows[0].rulesFpr,
        after: tuningRows[1].rulesFpr,
      },
      {
        measurement: 'Combined-policy recall @ 0.60',
        before: tuningRows[0].policyRecall,
        after: tuningRows[1].policyRecall,
      },
    ]);
  }
  console.log('\nCombined recall by fraud variant:');
  console.table(MODULES.flatMap((module) => (
    results[module].variantRecall.map((item) => ({
      module,
      variant: item.variant,
      sampled: item.count,
      recall: percent(item.recall),
    }))
  )));
  console.log(`\nNote: ${labelNoiseNote}`);
  fs.writeFileSync(OUTPUT_PATH, lines.join('\n'), 'utf8');
  console.log(`Wrote ${OUTPUT_PATH}`);
}

async function main() {
  const metadata = JSON.parse(fs.readFileSync(MODEL_META_PATH, 'utf8'));
  const results = {};
  for (const [moduleIndex, module] of MODULES.entries()) {
    const rows = readCsv(path.join(DATA_DIR, `${module}_shifted.csv`));
    const fraudRows = rows.filter((row) => row.is_fraud === 1);
    const normalRows = rows.filter((row) => row.is_fraud === 0);
    if (fraudRows.length < SAMPLE_FRAUD || normalRows.length < SAMPLE_NORMAL) {
      throw new Error(`${module} shifted file does not have enough labeled rows`);
    }
    const random = seededRandom(42 + moduleIndex);
    const sample = [
      ...sampleRows(fraudRows, SAMPLE_FRAUD, random),
      ...sampleRows(normalRows, SAMPLE_NORMAL, random),
    ];

    async function scoreSample(row) {
      const features = {
        ato: { ...NEUTRAL_FEATURES.ato },
        scam_receiver: { ...NEUTRAL_FEATURES.scam_receiver },
        collusion: { ...NEUTRAL_FEATURES.collusion },
      };
      features[module] = createModuleFeatures(
        module,
        row,
        metadata.features[module],
      );
      const ruleRisks = ruleEngine.scoreRules(features).risks;
      const ruleRisk = ruleRisks[module];
      const aiRisk = await getAiRisk(module, features);
      row.rules = ruleRisk;
      row.ai = aiRisk;
      row.combined_max = Math.max(ruleRisk, aiRisk);
      row.combined_policy = fraudService.combineRisks(
        ruleRisks,
        { [module]: aiRisk },
        fraudConfig,
      ).final[module];
    }
    for (let start = 0; start < sample.length; start += REQUEST_CONCURRENCY) {
      await Promise.all(
        sample.slice(start, start + REQUEST_CONCURRENCY).map(scoreSample),
      );
    }

    results[module] = {
      metrics: {
        rules: evaluateApproach(sample, 'rules'),
        ai: evaluateApproach(sample, 'ai'),
        combined_max: evaluateApproach(sample, 'combined_max'),
        combined_policy: evaluateApproach(sample, 'combined_policy'),
      },
      variantRecall: recallByVariant(sample),
    };
  }

  renderReport(results);
}

main().catch((error) => {
  console.error(`Rules-vs-AI comparison failed: ${error.message}`);
  process.exitCode = 1;
});
