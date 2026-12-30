export const indexName = ".trail-log-created.json";
export async function readCreated(getIndex) {
  try {
    const file = await getIndex();
    if (!file || file.size > 16 * 1024 * 1024) return {};
    const index = JSON.parse(await file.text());
    if (index.format === "trail-log-created-v1" && index.created)
      return index.created;
  } catch {
    // The optional local index may be missing or being refreshed.
  }
  return {};
}

// Browser File objects omit the filesystem creation time. Prefer the local
// Windows index, then a capture timestamp in the name, then the modification time.
export function screenshotTime(file, created) {
  const time = created[file.name];
  if (Number.isSafeInteger(time) && time > 0) return time;
  const parts = file.name.match(
    /(?:^|\D)(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)[_ T-]?(\d\d)[._-]?(\d\d)[._-]?(\d\d)(?:\D|$)/,
  );
  if (parts) {
    const [y, m, d, h, min, s] = parts.slice(1).map(Number);
    const date = new Date(y, m - 1, d, h, min, s);
    if (
      date.getFullYear() === y &&
      date.getMonth() === m - 1 &&
      date.getDate() === d &&
      date.getHours() === h &&
      date.getMinutes() === min &&
      date.getSeconds() === s
    )
      return date.getTime();
  }
  return file.lastModified;
}
