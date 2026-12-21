
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const {
  analyzeCodeChurn
} = require("./src/services/gitChurn.service");

function runGit(repoPath, args) {
  execFileSync("git", args, {
    cwd: repoPath,
    stdio: "ignore"
  });
}

function runTests() {
  const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "repopulse-churn-")
  );

  try {
    // Test 1: Invalid repository path
    let invalidPassed = false;

    try {
      analyzeCodeChurn("");
    } catch (error) {
      invalidPassed = true;
    }

    if (!invalidPassed) {
      throw new Error("Invalid path test failed");
    }

    console.log("Test 1 passed: Invalid repository path");

    // Test 2: Non-Git directory
    const nonGitResult = analyzeCodeChurn(tempDirectory);

    if (nonGitResult.status !== "INSUFFICIENT_DATA") {
      throw new Error("Non-Git repository test failed");
    }

    console.log("Test 2 passed: Non-Git repository");

    // Test 3: Create a temporary Git repository
    const repoPath = path.join(tempDirectory, "test-repo");

    fs.mkdirSync(repoPath);

    runGit(repoPath, ["init"]);
    runGit(repoPath, ["config", "user.name", "RepoPulse Test"]);
    runGit(repoPath, ["config", "user.email", "test@example.com"]);

    const sourceFile = path.join(repoPath, "app.js");

    // Create six separate commits modifying the same file.
    for (let i = 1; i <= 6; i++) {
      fs.writeFileSync(
        sourceFile,
        `// Modification ${i}\nconsole.log(${i});\n`
      );

      runGit(repoPath, ["add", "app.js"]);

      runGit(repoPath, [
        "commit",
        "-m",
        `Update app ${i}`
      ]);
    }

    const result = analyzeCodeChurn(repoPath, 3650);

    if (result.status !== "COMPLETED") {
      throw new Error("Git churn analysis failed");
    }

    if (result.metrics.filesAnalyzed !== 1) {
      throw new Error("Expected one changed source file");
    }

    console.log("Test 3 passed: Normal Git history");

    // Test 4: High-churn detection
    const highChurn = result.findings.find(
      finding => finding.filePath === "app.js"
    );

    if (!highChurn || highChurn.severity !== "MEDIUM") {
      throw new Error("High-churn threshold detection failed");
    }

    console.log("Test 4 passed: Medium-churn detection");

    console.log("\nAll Git Churn tests passed!");

  } finally {
    fs.rmSync(tempDirectory, {
      recursive: true,
      force: true
    });
  }
}

runTests();
