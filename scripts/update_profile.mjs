import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const username = "sannkz15";
const readme = fileURLToPath(new URL("../README.md", import.meta.url));
const start = "<!-- projects:start -->";
const end = "<!-- projects:end -->";

async function fetchPublic(path, params) {
  const url = new URL("https://api.github.com" + path);
  url.search = new URLSearchParams(params).toString();
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "profile-readme-updater" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("GitHub API returned " + response.status + " for " + path);
  return response.json();
}

const repos = await fetchPublic("/users/" + username + "/repos", {
  type: "owner", sort: "pushed", per_page: "100"
});
const prs = await fetchPublic("/search/issues", {
  q: "author:" + username + " is:pr is:public", sort: "updated", order: "desc", per_page: "100"
});
const owned = repos.filter(repo => !repo.fork && repo.name.toLowerCase() !== username).slice(0, 5);
const lines = ["**✦ Recent public repositories**", ""];
if (owned.length) {
  for (const repo of owned) lines.push("- [" + repo.name + "](" + repo.html_url + ")");
} else {
  lines.push("No additional public repositories found.");
}

lines.push("", "**⌗ Public pull requests**", "");
const seen = new Set();
for (const pr of prs.items) {
  const fullName = pr.repository_url.split("/repos/")[1];
  const owner = fullName.split("/")[0];
  if (owner.toLowerCase() === username || seen.has(fullName.toLowerCase())) continue;
  seen.add(fullName.toLowerCase());
  lines.push("- [" + fullName + "](https://github.com/" + fullName + ") · [PR #" + pr.number + "](" + pr.html_url + ")");
  if (seen.size === 5) break;
}
if (!seen.size) lines.push("No external public pull requests found in the latest search.");
const commits = await fetchPublic("/search/commits", {
  q: "author:" + username, sort: "committer-date", order: "desc", per_page: "100"
});
const commitRepos = new Map();
for (const item of commits.items) {
  const repo = item.repository;
  const owner = repo.full_name.split("/")[0];
  const key = repo.full_name.toLowerCase();
  if (repo.private || owner.toLowerCase() === username || seen.has(key)) continue;
  if (!commitRepos.has(key)) commitRepos.set(key, repo);
}
if (commitRepos.size) {
  lines.push("", "**◇ Other repositories with public commits**", "");
  for (const repo of [...commitRepos.values()].slice(0, 5)) {
    lines.push("- [" + repo.full_name + "](" + repo.html_url + ")");
  }
}


lines.push("", "[All repositories](https://github.com/" + username + "?tab=repositories)");

const text = (await readFile(readme, "utf8")).replace(/\r\n/g, "\n");
if (text.split(start).length !== 2 || text.split(end).length !== 2) {
  throw new Error("Expected one projects marker pair in README.md");
}
const startIndex = text.indexOf(start) + start.length;
const endIndex = text.indexOf(end);
if (endIndex < startIndex) throw new Error("Project markers are out of order");
const updated = text.slice(0, startIndex) + "\n\n" + lines.join("\n") + "\n\n" + text.slice(endIndex);
if (updated !== text) await writeFile(readme, updated, "utf8");
