import twitter from "twitter-text";
import { linkParts } from "./links.js";
export const games = [
  "原神",
  "崩壊スターレイル",
  "ゼンレスゾーンゼロ",
  "アークナイツエンドフィールド",
  "NTE",
  "アズールプロミリア",
  "白銀の城",
];
function lengthOf(body, long) {
  let length = 0;
  for (const { text, url } of linkParts(
    body.normalize().replace(/\r\n?/g, "\n"),
  )) {
    if (url) length += Math.ceil(Array.from(text).length / 10);
    else
      length += long
        ? Array.from(text).length
        : twitter.parseTweet(text).weightedLength;
  }
  return length;
}
export function measure(text) {
  const weightedLength = lengthOf(text, false);
  return {
    weightedLength,
    valid:
      weightedLength > 0 &&
      weightedLength <= 280 &&
      !twitter.hasInvalidCharacters(text),
  };
}
export const longLength = (body) => lengthOf(body, true);

export function search(q) {
  const args = [];
  const groups = [[]];
  const add = (expr, ...values) => {
    args.push(...values);
    groups.at(-1).push(negative ? "NOT (" + expr + ")" : expr);
  };
  let negative = false;
  for (let token of q.match(/-?"[^"]+"|\S+/g) || []) {
    if (token === "OR") {
      groups.push([]);
      continue;
    }
    negative = token.startsWith("-") && token.length > 1;
    if (negative) token = token.slice(1);
    const date = token.match(/^(since|until):(\d{4}-\d\d-\d\d)$/);
    const filter = token.match(/^filter:(images|media|links|replies|threads)$/);
    if (date && Number.isFinite(Date.parse(date[2])))
      add(
        "created " + (date[1] === "since" ? ">=" : "<") + " ?",
        Date.parse(date[2] + "T00:00:00+09:00"),
      );
    else if (filter)
      add(
        {
          links:
            "instr(lower(body),'http://') OR instr(lower(body),'https://')",
          replies: "thread IS NOT NULL",
          threads:
            "thread IS NOT NULL OR id IN (SELECT thread FROM posts WHERE thread IS NOT NULL)",
        }[filter[1]] || "images!='[]'",
      );
    else if (/^(since_id|max_id):\d+$/.test(token))
      add(
        "id " + (token.startsWith("since") ? ">" : "<=") + " ?",
        Number(token.split(":")[1]),
      );
    else add("instr(body, ?) > 0", token.replace(/^"|"$/g, ""));
  }
  if (args.length > 30 || q.length > 500) throw Error("検索条件が多すぎます");
  return {
    sql:
      groups
        .filter((g) => g.length)
        .map((g) => g.join(" AND "))
        .join(" OR ") || "1",
    args,
  };
}
