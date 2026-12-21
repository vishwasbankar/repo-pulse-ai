

const path = require("path");
const { scanRepository } = require("./scanner.service");
const { countFileLines } = require("./line-counter.service");
const { analyzeCodeChurn } = require("./gitChurn.service");

const SOURCE_EXTENSIONS = new Set([
  ".js", ".jsx", ".ts", ".tsx",
  ".py", ".java", ".c", ".cpp",
  ".h", ".hpp", ".cs", ".go",
  ".rs", ".php", ".rb",
  ".html", ".css", ".scss", ".sql"
]);

const SCORING_RULES = {
  largeFileLines: 500,
  veryLargeFileLines: 1000,
  averageLinesWarning: 300,
  averageLinesHigh: 500,

  penalties: {
    largeFile: 8,
    veryLargeFile: 15,
    averageWarning: 5,
    averageHigh: 10,
    missingTests: 10,
    mediumChurn: 5,
    highChurn: 10
  }
};

const RISK_RULES = {
  lowMaximumPenalty: 10,
  mediumMaximumPenalty: 24
};

function isTestFile(filePath) {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const fileName = normalizedPath.split("/").pop();

  return (
    /^(test|spec)[-_].+\.[^.]+$/i.test(fileName) ||
    /\.(test|spec)\.[^.]+$/i.test(fileName) ||
    /(^|\/)(__tests__|tests|test)(\/|$)/i.test(normalizedPath)
  );
}

function analyzeTechnicalDebt(repoPath) {
  if (!repoPath || typeof repoPath !== "string") {
    throw new Error("A valid repository path is required.");
  }

  // Step 1: Scan repository.
  const scanResult = scanRepository(repoPath);

  const sourceFiles = scanResult.files.filter(file =>
    SOURCE_EXTENSIONS.has(path.extname(file).toLowerCase())
  );

  const testFiles = scanResult.files.filter(isTestFile);

  if (sourceFiles.length === 0) {
    return {
      status: "INSUFFICIENT_DATA",
      score: null,
      risk: "UNKNOWN",
      factors: [],
      metrics: {
        totalSourceFiles: 0,
        totalLines: 0,
        averageLinesPerFile: null,
        testFilesDetected: testFiles.length,
        gitChurn: null
      },
      notEvaluated: [
        "No supported source files were available."
      ],
      summary: "Technical debt could not be evaluated."
    };
  }

  // Step 2: Calculate source-file metrics.
  const fileMetrics = sourceFiles.map(file => {
    const absolutePath = path.join(scanResult.rootPath, file);

    return {
      file,
      lines: countFileLines(absolutePath)
    };
  });

  const totalLines = fileMetrics.reduce(
    (total, item) => total + item.lines,
    0
  );

  const averageLinesPerFile = Math.round(
    totalLines / sourceFiles.length
  );

  // Step 3: Initialize health score.
  let score = 100;
  const factors = [];

  function addFactor({
    type,
    severity,
    penalty,
    filePath,
    message,
    observed
  }) {
    score -= penalty;

    factors.push({
      type,
      severity,
      penalty,
      filePath: filePath || null,
      observed,
      message
    });
  }

  // Step 4: Detect large files.
  for (const item of fileMetrics) {
    if (item.lines > SCORING_RULES.veryLargeFileLines) {
      addFactor({
        type: "VERY_LARGE_FILE",
        severity: "HIGH",
        penalty: SCORING_RULES.penalties.veryLargeFile,
        filePath: item.file,
        observed: item.lines,
        message: `File contains ${item.lines} lines.`
      });
    } else if (item.lines > SCORING_RULES.largeFileLines) {
      addFactor({
        type: "LARGE_FILE",
        severity: "MEDIUM",
        penalty: SCORING_RULES.penalties.largeFile,
        filePath: item.file,
        observed: item.lines,
        message: `File contains ${item.lines} lines.`
      });
    }
  }

  // Step 5: Detect high average file size.
  if (averageLinesPerFile > SCORING_RULES.averageLinesHigh) {
    addFactor({
      type: "HIGH_AVERAGE_FILE_SIZE",
      severity: "HIGH",
      penalty: SCORING_RULES.penalties.averageHigh,
      observed: averageLinesPerFile,
      message: "Repository has a high average number of lines per source file."
    });
  } else if (
    averageLinesPerFile > SCORING_RULES.averageLinesWarning
  ) {
    addFactor({
      type: "ELEVATED_AVERAGE_FILE_SIZE",
      severity: "MEDIUM",
      penalty: SCORING_RULES.penalties.averageWarning,
      observed: averageLinesPerFile,
      message: "Repository has an elevated average number of lines per source file."
    });
  }

  // Step 6: Detect test-file presence.
  if (testFiles.length === 0) {
    addFactor({
      type: "NO_TEST_FILES_DETECTED",
      severity: "MEDIUM",
      penalty: SCORING_RULES.penalties.missingTests,
      observed: 0,
      message: "No recognizable test files or test directories were detected."
    });
  }

  // Step 7: Integrate Git churn analysis.
  const churnResult = analyzeCodeChurn(repoPath);

  if (churnResult.status === "COMPLETED") {
    for (const finding of churnResult.findings) {
      const isHigh = finding.severity === "HIGH";

      addFactor({
        type: isHigh ? "HIGH_CODE_CHURN" : "MEDIUM_CODE_CHURN",
        severity: finding.severity,
        penalty: isHigh
          ? SCORING_RULES.penalties.highChurn
          : SCORING_RULES.penalties.mediumChurn,
        filePath: finding.filePath,
        observed: finding.modifications,
        message: finding.message
      });
    }
  }

  // Step 8: Calculate final health score.
  score = Math.max(0, Math.min(100, score));

  const totalPenalty = 100 - score;

  // Step 9: Determine risk level.
  let risk = "HIGH";

  if (totalPenalty <= RISK_RULES.lowMaximumPenalty) {
    risk = "LOW";
  } else if (totalPenalty <= RISK_RULES.mediumMaximumPenalty) {
    risk = "MEDIUM";
  }

  // Step 10: Document unsupported checks.
  const notEvaluated = [
    "Function complexity requires additional code analysis.",
    "Code duplication requires a duplication detector.",
    "Test coverage requires coverage reports.",
    "Security debt requires security-analysis findings.",
    "Outdated dependencies require dependency-version analysis."
  ];

  if (churnResult.status !== "COMPLETED") {
    notEvaluated.push(
      "Code churn could not be evaluated because Git history was unavailable."
    );
  }

  return {
    status: "COMPLETED",
    score,
    risk,
    factors,
    metrics: {
      totalSourceFiles: sourceFiles.length,
      totalLines,
      averageLinesPerFile,
      testFilesDetected: testFiles.length,
      gitChurn: {
        status: churnResult.status,
        analysisPeriodDays: churnResult.metrics.analysisPeriodDays,
        filesAnalyzed: churnResult.metrics.filesAnalyzed,
        totalCommitsAnalyzed: churnResult.metrics.totalCommitsAnalyzed,
        totalModifications: churnResult.metrics.totalModifications,
        findingsCount: churnResult.findings.length
      }
    },
    notEvaluated,
    summary:
      factors.length === 0
        ? "No technical debt indicators were detected by the available checks."
        : "Potential technical debt indicators require review."
  };
}

module.exports = {
  analyzeTechnicalDebt,
  SCORING_RULES,
  RISK_RULES
};
