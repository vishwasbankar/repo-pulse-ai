
const { execFileSync } = require("child_process");
const path = require("path");

const SOURCE_EXTENSIONS = new Set([
  ".js", ".jsx", ".ts", ".tsx",
  ".py", ".java", ".c", ".cpp",
  ".h", ".hpp", ".cs", ".go",
  ".rs", ".php", ".rb",
  ".html", ".css", ".scss", ".sql"
]);

const CHURN_RULES = {
  mediumChanges: 5,
  highChanges: 10
};

function analyzeCodeChurn(repoPath, days = 90) {
  if (!repoPath || typeof repoPath !== "string") {
    throw new Error("A valid repository path is required.");
  }

  if (!Number.isInteger(days) || days <= 0) {
    throw new Error("Analysis period must be a positive integer.");
  }

  const rootPath = path.resolve(repoPath);
  
  let totalCommitsAnalyzed = 0;

  // Verify that the supplied path is a Git repository.
  try {
    execFileSync(
      "git",
      ["rev-parse", "--is-inside-work-tree"],
      { cwd: rootPath, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    );
  } catch (error) {
    return {
      status: "INSUFFICIENT_DATA",
      metrics: {
        analysisPeriodDays: days,
        filesAnalyzed: 0,
        totalCommitsAnalyzed
      },
      findings: [],
      summary: "Git history is unavailable for this repository."
    };
  }

  // Read file-level additions and deletions from Git history.
  let history;
  

  try {
    history = execFileSync(
      "git",
      [
        "log",
        `--since=${days}.days`,
        "--numstat",
        "--format=",
        "--no-renames"
      ],
      {
        cwd: rootPath,
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024
      }
    );
  } catch (error) {
    return {
      status: "INSUFFICIENT_DATA",
      metrics: {
        analysisPeriodDays: days,
        filesAnalyzed: 0,
        totalCommitsAnalyzed
      },
      findings: [],
      summary: "Unable to read Git history."
    };
  }

   // Count the commits included in the selected analysis period.
  try {
    totalCommitsAnalyzed = Number(
      execFileSync(
        "git",
        ["rev-list", "--count", `--since=${days}.days`, "HEAD"],
        {
          cwd: rootPath,
          encoding: "utf8"
        }
      ).trim()
    );
  } catch (error) {
    totalCommitsAnalyzed = 0;
  }
  const fileStats = new Map();

  for (const line of history.split(/\r?\n/)) {
    if (!line.trim()) continue;

    const parts = line.split("\t");
    if (parts.length < 3) continue;

    const additions = parts[0] === "-" ? 0 : Number(parts[0]);
    const deletions = parts[1] === "-" ? 0 : Number(parts[1]);
    const filePath = parts.slice(2).join("\t");

    if (
      !Number.isFinite(additions) ||
      !Number.isFinite(deletions)
    ) {
      continue;
    }

    const extension = path.extname(filePath).toLowerCase();

    if (!SOURCE_EXTENSIONS.has(extension)) continue;

    const existing = fileStats.get(filePath) || {
      filePath,
      modifications: 0,
      additions: 0,
      deletions: 0
    };

    existing.modifications += 1;
    existing.additions += additions;
    existing.deletions += deletions;

    fileStats.set(filePath, existing);
  }

  const files = [...fileStats.values()];

  if (files.length === 0) {
    return {
      status: "INSUFFICIENT_DATA",
      metrics: {
        analysisPeriodDays: days,
        filesAnalyzed: 0,
       totalCommitsAnalyzed
      },
      findings: [],
      summary: "No source-file changes were found in the selected period."
    };
  }

  const findings = [];

  for (const file of files) {
    let severity = null;

    if (file.modifications >= CHURN_RULES.highChanges) {
      severity = "HIGH";
    } else if (
      file.modifications >= CHURN_RULES.mediumChanges
    ) {
      severity = "MEDIUM";
    }

    if (severity) {
      findings.push({
        type: "HIGH_CODE_CHURN",
        severity,
        filePath: file.filePath,
        modifications: file.modifications,
        additions: file.additions,
        deletions: file.deletions,
        message:
          `${file.filePath} was modified ${file.modifications} times ` +
          `during the last ${days} days. Review for possible instability.`
      });
    }
  }

  findings.sort(
    (a, b) => b.modifications - a.modifications
  );

  return {
    status: "COMPLETED",
    metrics: {
      analysisPeriodDays: days,
      filesAnalyzed: files.length,
      totalCommitsAnalyzed,
      totalModifications: files.reduce(
        (total, file) => total + file.modifications,
        0
      )
    },
    files,
    findings,
    summary:
      findings.length === 0
        ? "No high-churn source files were detected."
        : `${findings.length} potentially high-churn source files require review.`
  };
}

module.exports = {
  analyzeCodeChurn,
  CHURN_RULES
};
