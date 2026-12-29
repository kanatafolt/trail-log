import { games } from "./shared";
import themes from "./themes.json";
export const themeFor = (game) => themes[games.indexOf(game)];
export function readRoute() {
  const p = new URLSearchParams(location.search);
  const game = games[themes.findIndex((t) => t.slug === p.get("game"))] || "";
  const section = p.get("section") || "";
  return { game, section: /^[1-9]\d{0,15}$/.test(section) ? section : "" };
}
export function route(f) {
  const params = new URLSearchParams();
  if (f.game) params.set("game", themeFor(f.game).slug);
  if (f.section) params.set("section", f.section);
  return location.pathname + (params.size ? "?" + params : "");
}
export function dateLabel(created, now, full = false) {
  const date = new Date(created);
  const age = Math.max(0, now - created);
  if (full)
    return date.toLocaleString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  if (age < 60000) return "たった今";
  if (age < 3600000) return Math.floor(age / 60000) + "分前";
  if (age < 86400000) return Math.floor(age / 3600000) + "時間前";
  return (
    (date.getFullYear() === new Date(now).getFullYear()
      ? ""
      : date.getFullYear() + "年") +
    (date.getMonth() + 1) +
    "月" +
    date.getDate() +
    "日"
  );
}
