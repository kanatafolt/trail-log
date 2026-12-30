import twitter from "twitter-text";

// Keep displayed text, destinations and character accounting on the same spans.
const explicit =
  /https?:\/\/(?:(?![,;]https?:\/\/)[^\s<>"`\\「」『』【】〈〉《》（）、。！？…])+/giu;

function trimEnd(value) {
  let end = value.length;
  const pairs = { ")": "(", "]": "[", "}": "{" };
  const balance = {};
  for (const c of value) {
    if ("()[]{}".includes(c)) balance[c] = (balance[c] || 0) + 1;
  }
  while (end) {
    const c = value[end - 1];
    if (pairs[c] && balance[c] > (balance[pairs[c]] || 0)) balance[c]--;
    else if (!".,;:!?'".includes(c)) break;
    end--;
  }
  return value.slice(0, end);
}

function link(text, href) {
  try {
    const url = new URL(href);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return { text };
    return { text, url };
  } catch {
    return { text };
  }
}

function* plain(text) {
  if (!text) return;
  let cursor = 0;
  // twitter-text also recognizes bare public domains, excluding email addresses.
  for (const {
    url,
    indices: [start, end],
  } of twitter.extractUrlsWithIndices(text)) {
    if (start > cursor) yield { text: text.slice(cursor, start) };
    yield link(url, "https://" + url);
    cursor = end;
  }
  if (cursor < text.length) yield { text: text.slice(cursor) };
}

export function* linkParts(text) {
  let cursor = 0;
  for (const match of text.matchAll(explicit)) {
    yield* plain(text.slice(cursor, match.index));
    let raw = trimEnd(match[0]);
    // Japanese text can immediately follow an ASCII video ID without a space.
    const suffix = raw.search(/[ぁ-んァ-ヶ一-龠]/u);
    if (suffix > 0) {
      const prefix = raw.slice(0, suffix);
      const candidate = link(prefix, prefix);
      if (candidate.url && youtubeId(candidate.url)) raw = prefix;
    }
    yield link(raw, raw);
    cursor = match.index + raw.length;
  }
  yield* plain(text.slice(cursor));
}

export function youtubeId(url) {
  const host = url.hostname.replace(/^(?:www\.|m\.|music\.)/, "");
  const [, type, id] = url.pathname.split("/");
  let value;
  if (host === "youtu.be") value = type;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (type === "watch") value = url.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(type)) value = id;
  }
  return /^[\w-]{11}$/.test(value || "") ? value : null;
}
export function shortUrl(text) {
  const chars = Array.from(text);
  return chars.length > 48 ? chars.slice(0, 47).join("") + "…" : text;
}
