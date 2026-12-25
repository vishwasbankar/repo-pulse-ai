/**
 * backend/src/services/explanationFormatter.service.js
 *
 * Sprint 4 — AI/ML member: Analysis Reasoning Support
 *
 * Turns Madhur's technical-debt output and Tejshri's future-health
 * prediction into plain-English explanations a non-technical judge
 * can read, with confidence/limitations wording built in by RULE —
 * no LLM, no vector database, no ML model. Per the task's own scope
 * line: "do not introduce an LLM, vector database, or complex ML
 * model unless the team lead approves it."
 *
 * ASSUMPTION: Madhur's and Tejshri's modules don't exist in this
 * conversation yet, so the two input shapes below (TECHNICAL DEBT
 * INPUT / FUTURE HEALTH INPUT) are my best-guess contract, matching
 * what their roster descriptions say they'll produce (score + risk
 * level + factors/evidence for Madhur; git metrics + churn + 3/6/12
 * month prediction for Tejshri). Confirm the real field names with
 * them before this is wired into the actual pipeline — only the
 * function signatures may need to change, the wording logic won't.
 */

// ---------------------------------------------------------------
// WORDING RULES (the "confidence/limitations wording" deliverable)
// ---------------------------------------------------------------
// 1. Never state a prediction as certain. Use "is estimated to",
//    "the trend suggests", never "will".
// 2. Every explanation must name what it's based on (which factors,
//    how many data points) — no unexplained verdicts.
// 3. Confidence is derived from how much data was available, not
//    from how extreme the result looks.
// 4. Low confidence must be stated plainly, with the reason, not
//    buried in a footnote.

function confidenceFromDataPoints(dataPoints) {
  if (dataPoints >= 10) {
    return { level: 'high', reason: `based on ${dataPoints} historical data points` };
  }
  if (dataPoints >= 4) {
    return { level: 'moderate', reason: `based on only ${dataPoints} historical data points` };
  }
  return { level: 'low', reason: `based on just ${dataPoints} historical data point(s) — too little history for a confident read` };
}

/**
 * @param {{ score: number, riskLevel: 'low'|'medium'|'high', factors: { name: string, evidence: string }[] }} debt
 * @returns {{ explanation: string, confidence: object, basedOn: string[] }}
 */
function explainTechnicalDebt(debt) {
  if (!debt || typeof debt.score !== 'number' || !Array.isArray(debt.factors)) {
    throw new Error('explainTechnicalDebt requires { score, riskLevel, factors[] }');
  }

  const topFactors = debt.factors.slice(0, 3);
  const factorList = topFactors.map((f) => f.name).join(', ');

  const explanation =
    `This repository has an estimated technical-debt score of ${debt.score}/100, ` +
    `placing it in the ${debt.riskLevel} risk band. The strongest contributors ` +
    `are ${factorList || 'no specific factors were reported'}. This score reflects ` +
    `patterns found in the code as of this scan — it is a snapshot, not a ` +
    `guarantee of future problems.`;

  // Confidence here is about evidence breadth, not data-point count.
  const confidence =
    topFactors.length >= 3
      ? { level: 'moderate-to-high', reason: `backed by ${debt.factors.length} measured factors` }
      : { level: 'low', reason: `only ${debt.factors.length} factor(s) were available to support this score` };

  return {
    explanation,
    confidence,
    basedOn: topFactors.map((f) => f.evidence),
  };
}

/**
 * @param {{ interval: '3m'|'6m'|'12m', commitTrend: 'increasing'|'stable'|'declining', churnRate: number, dataPoints: number }} prediction
 * @returns {{ explanation: string, confidence: object, basedOn: string[] }}
 */
function explainFutureHealth(prediction) {
  if (!prediction || !['3m', '6m', '12m'].includes(prediction.interval)) {
    throw new Error('explainFutureHealth requires { interval, commitTrend, churnRate, dataPoints }');
  }

  const intervalLabel = { '3m': '3 months', '6m': '6 months', '12m': '12 months' }[prediction.interval];

  const trendPhrase = {
    increasing: 'the trend suggests rising development activity',
    stable: 'the trend suggests development activity staying roughly level',
    declining: 'the trend suggests slowing development activity',
  }[prediction.commitTrend] || 'the trend is unclear from the data available';

  const churnPhrase =
    prediction.churnRate >= 0.4
      ? 'a high rate of code being rewritten rather than added'
      : prediction.churnRate >= 0.15
        ? 'a moderate rate of code churn'
        : 'a low, stable rate of code churn';

  const confidence = confidenceFromDataPoints(prediction.dataPoints);

  const explanation =
    `Looking ahead ${intervalLabel}, ${trendPhrase}, alongside ${churnPhrase}. ` +
    `This is an estimate drawn from past patterns, not a guaranteed outcome — ` +
    `confidence in this estimate is ${confidence.level} (${confidence.reason}).`;

  return {
    explanation,
    confidence,
    basedOn: [
      `commit trend: ${prediction.commitTrend}`,
      `churn rate: ${Math.round(prediction.churnRate * 100)}%`,
      `data points: ${prediction.dataPoints}`,
    ],
  };
}

/**
 * Proposed simple, explainable calculation for Tejshri to review
 * (deliverable #2: "review the prediction approach ... suggest a
 * simple, explainable calculation"). This is a SUGGESTION, not a
 * replacement for her implementation — it deliberately avoids any
 * ML model, per the Sprint 4 scope constraint.
 *
 * Idea: linear extrapolation of recent commit frequency, with
 * confidence tied directly to how many historical periods exist.
 * No hidden weights, no training — every number in the output can
 * be traced back to a simple average or ratio.
 */
function suggestSimplePredictionApproach(history) {
  // history: [{ period: 'month label', commitCount: number }]
  if (!Array.isArray(history) || history.length === 0) {
    throw new Error('suggestSimplePredictionApproach requires a non-empty history array');
  }

  const counts = history.map((h) => h.commitCount);
  const average = counts.reduce((a, b) => a + b, 0) / counts.length;
  const recent = counts.slice(-3);
  const recentAverage = recent.reduce((a, b) => a + b, 0) / recent.length;

  const direction =
    recentAverage > average * 1.1 ? 'increasing'
    : recentAverage < average * 0.9 ? 'declining'
    : 'stable';

  return {
    direction,
    overallAverage: Math.round(average * 10) / 10,
    recentAverage: Math.round(recentAverage * 10) / 10,
    dataPoints: history.length,
    method: 'compares the average of the last 3 periods against the all-time average — no model, no training, fully traceable',
  };
}

module.exports = { explainTechnicalDebt, explainFutureHealth, suggestSimplePredictionApproach };