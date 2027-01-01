#!/usr/bin/env node
// Decide the next Docker image version.
//
// Usage: node next-image-version.mjs <upstream-package-version> <current-image-version>
//
// Rules:
//   - If the upstream package version (major.minor.patch) is strictly greater than
//     the current image version, adopt the upstream version.
//   - Otherwise bump the patch component of the current image version.
// Pre-release / build suffixes on the upstream version are kept only when adopted.
const parse = (value) => {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(value ?? "").trim());
  return match ? match.slice(1).map(Number) : null;
};

const [baseRaw, currentRaw] = process.argv.slice(2);
const base = parse(baseRaw);
const current = parse(currentRaw);

if (!current) {
  console.error(`Invalid current image version: ${currentRaw}`);
  process.exit(1);
}

let next;
if (
  base &&
  (base[0] > current[0] ||
    (base[0] === current[0] &&
      (base[1] > current[1] || (base[1] === current[1] && base[2] > current[2]))))
) {
  next = String(baseRaw).trim().replace(/^v/, "");
} else {
  next = `${current[0]}.${current[1]}.${current[2] + 1}`;
}

process.stdout.write(`${next}\n`);
