const { execFileSync } = require("child_process");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  analyzeTechnicalDebt
} = require("./src/services/technicalDebt.service");

const tempRoot = fs.mkdtempSync(
  path.join(os.tmpdir(), "repopulse-debt-")
);

function createRepository(name, files) {
  const repoPath = path.join(tempRoot, name);
  fs.mkdirSync(repoPath, { recursive: true });

  for (const [file, content] of Object.entries(files)) {
    const fullPath = path.join(repoPath, file);

    fs.mkdirSync(path.dirname(fullPath), {
      recursive: true
    });

    fs.writeFileSync(fullPath, content);
  }

  return repoPath;
}

try {
  // Test 1: Normal repository with tests.
  const normalRepo = createRepository("normal", {
    "src/app.js": "console.log('Hello');\n",
    "src/helper.js": "function help() {}\n",
    "tests/app.test.js": "console.log('test');\n"
  });

  const normalResult = analyzeTechnicalDebt(normalRepo);

  assert.equal(normalResult.status, "COMPLETED");
  assert.equal(normalResult.score, 100);
  assert.equal(normalResult.risk, "LOW");

  console.log("Test 1 passed: Normal repository");

  // Test 2: Large file and missing test files.
  const largeRepo = createRepository("large", {
    "src/large.js": "const value = 1;\n".repeat(1200)
  });

  const largeResult = analyzeTechnicalDebt(largeRepo);

  assert.ok(largeResult.score < 100);
  assert.equal(largeResult.risk, "HIGH");

  assert.ok(
    largeResult.factors.some(
      factor => factor.type === "VERY_LARGE_FILE"
    )
  );

  console.log("Test 2 passed: Large file detection");

  // Test 3: Repository without supported source files.
  const emptyRepo = createRepository("empty", {
    "README.md": "# Sample repository"
  });

  const emptyResult = analyzeTechnicalDebt(emptyRepo);

  assert.equal(emptyResult.status, "INSUFFICIENT_DATA");
  assert.equal(emptyResult.score, null);
  assert.equal(emptyResult.risk, "UNKNOWN");

  console.log("Test 3 passed: Insufficient source data");

  // Test 4: Invalid repository path.
  assert.throws(
    () => analyzeTechnicalDebt(""),
    /valid repository path/
  );

  console.log("Test 4 passed: Invalid repository path");

  console.log("\nAll technical debt tests passed!");

} finally {
  fs.rmSync(tempRoot, {
    recursive: true,
    force: true
  });
}
