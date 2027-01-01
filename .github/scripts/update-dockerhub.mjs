#!/usr/bin/env node
// Render the Docker Hub overview template and update the repository metadata.
//
// Usage: node update-dockerhub.mjs <image> <template> <description-file> <version> <source-sha> <updated-at>
// Environment: DOCKERHUB_USERNAME (default lqyiwwx),
//              DOCKERHUB_METADATA_TOKEN (preferred) or DOCKERHUB_TOKEN (required).
//
// NOTE: Docker Hub only lets a PAT with the "Read, Write & Delete" (admin-like)
// scope PATCH repository metadata. A "Read & Write" PAT can push images but
// receives HTTP 403 {"message":"access denied: insufficient scope"} here.
import { readFileSync } from "node:fs";

const [image, templatePath, descriptionPath, version, sourceSha, updatedAt] = process.argv.slice(2);
if (!image || !templatePath || !descriptionPath || !version || !sourceSha || !updatedAt) {
  console.error("Usage: node update-dockerhub.mjs <image> <template> <description-file> <version> <source-sha> <updated-at>");
  process.exit(1);
}

const username = (process.env.DOCKERHUB_USERNAME || "lqyiwwx").trim();
const token = (process.env.DOCKERHUB_METADATA_TOKEN || process.env.DOCKERHUB_TOKEN || "").trim();
if (!token) {
  console.error("DOCKERHUB_TOKEN is not set; cannot update the Docker Hub repository description.");
  process.exit(1);
}

const template = readFileSync(templatePath, "utf8");
const rendered = template
  .replaceAll("{{IMAGE}}", `${username}/${image}`)
  .replaceAll("{{IMAGE_NAME}}", image)
  .replaceAll("{{VERSION}}", version)
  .replaceAll("{{SOURCE_SHA}}", sourceSha)
  .replaceAll("{{UPDATED_AT}}", updatedAt)
  .replaceAll("{{ARCHS}}", "linux/amd64, linux/arm64");

const leftover = rendered.match(/\{\{[A-Z0-9_]+\}\}/);
if (leftover) {
  console.error(`Unrendered template placeholder: ${leftover[0]}`);
  process.exit(1);
}

const short = readFileSync(descriptionPath, "utf8").replace(/\s+/g, " ").trim();
if (!short) {
  console.error("Short description file is empty.");
  process.exit(1);
}
const shortLength = [...short].length;
if (shortLength > 100) {
  console.error(`Short description is ${shortLength} characters; Docker Hub allows at most 100.`);
  process.exit(1);
}

const apiBase = `https://hub.docker.com/v2/repositories/${encodeURIComponent(username)}/${encodeURIComponent(image)}/`;

async function patch(headers) {
  return fetch(apiBase, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify({ description: short, full_description: rendered }),
  });
}

let response = null;
let authMode = "none";
try {
  const login = await fetch("https://hub.docker.com/v2/users/login/", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username, password: token }),
  });
  if (login.ok) {
    const data = await login.json();
    if (data && data.token) {
      response = await patch({ Authorization: `JWT ${data.token}` });
      authMode = "JWT";
    }
  } else {
    console.log(`Docker Hub login endpoint returned HTTP ${login.status}; trying HTTP Basic auth.`);
  }
} catch (error) {
  console.log(`Docker Hub login request failed (${error.message}); trying HTTP Basic auth.`);
}

if (!response || !response.ok) {
  const previous = response ? `JWT PATCH HTTP ${response.status}` : "no JWT";
  const basic = Buffer.from(`${username}:${token}`, "utf8").toString("base64");
  const fallback = await patch({ Authorization: `Basic ${basic}` });
  if (fallback.ok || !response) {
    response = fallback;
    authMode = "Basic";
  } else {
    const fallbackText = await fallback.text().catch(() => "");
    console.log(`${previous}; Basic PATCH HTTP ${fallback.status} ${fallbackText.slice(0, 300)}`);
  }
}

const bodyText = await response.text();
if (!response.ok) {
  console.error(`Docker Hub PATCH failed: HTTP ${response.status} ${bodyText.slice(0, 500)}`);
  if (response.status === 403 && /insufficient scope/i.test(bodyText)) {
    console.error(
      "Hint: the token can authenticate but is not allowed to edit repository metadata. " +
        "Create a Docker Hub Personal Access Token with the 'Read, Write & Delete' scope " +
        "(or use the account password) and store it as the DOCKERHUB_METADATA_TOKEN secret; " +
        "a 'Read & Write' token is sufficient for pushing images only.",
    );
  }
  process.exit(1);
}

console.log(`Docker Hub metadata updated for ${username}/${image} (auth=${authMode}, HTTP ${response.status})`);
console.log(`  version: ${version}`);
console.log(`  source: ${sourceSha}`);
console.log(`  short description: ${shortLength} chars`);
console.log(`  full description: ${rendered.length} chars`);

const verify = await fetch(`${apiBase}?_=${Date.now()}`, {
  headers: { Accept: "application/json", "Cache-Control": "no-cache" },
});
if (verify.ok) {
  const repo = await verify.json();
  const descriptionOk = repo.description === short;
  const fullOk = repo.full_description === rendered;
  console.log(`  readback: description=${descriptionOk} full_description=${fullOk}`);
  if (!descriptionOk || !fullOk) {
    console.log(`  readback description: ${JSON.stringify(repo.description)}`);
    console.log(`  readback full_description length: ${(repo.full_description || "").length}`);
    process.exit(1);
  }
} else {
  console.log(`  readback skipped: HTTP ${verify.status}`);
}
