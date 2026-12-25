/**
 * quick-test-explanations.js
 * Run: node quick-test-explanations.js
 */

const {
  explainTechnicalDebt,
  explainFutureHealth,
  suggestSimplePredictionApproach,
} = require('./backend/src/services/explanationFormatter.service');

const samples = require('./backend/data/sample-validation-cases.json');

console.log('=== TECHNICAL DEBT EXPLANATIONS ===\n');
for (const { label, input } of samples.technicalDebtCases) {
  console.log(`--- ${label} ---`);
  console.log(JSON.stringify(explainTechnicalDebt(input), null, 2));
  console.log('');
}

console.log('=== FUTURE HEALTH EXPLANATIONS ===\n');
for (const { label, input } of samples.futureHealthCases) {
  console.log(`--- ${label} ---`);
  console.log(JSON.stringify(explainFutureHealth(input), null, 2));
  console.log('');
}

console.log('=== SUGGESTED SIMPLE PREDICTION APPROACH ===\n');
console.log(`--- ${samples.predictionApproachSample.label} ---`);
console.log(JSON.stringify(suggestSimplePredictionApproach(samples.predictionApproachSample.input), null, 2));
