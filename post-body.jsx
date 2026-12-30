import React, { memo, useEffect, useRef, useState } from "react";
import { ExternalLink, Globe, Video } from "lucide-react";
import { linkParts, shortUrl, youtubeId } from "./links";

const external = { target: "_blank", rel: "noopener noreferrer" };

function readablePath(url) {
  try {
    return decodeURI(url.pathname);
  } catch {
    return url.pathname;
  }
}

async function loadVideo(base, id, signal) {
  try {
    const res = await fetch(base + "/youtube/" + id, { signal });
    if (res.ok) {
      const data = await res.json();
      if (data.title) return data;
    }
  } catch {
    // The cached Worker result may not be available.
  }
  if (signal.aborted) return {};
  // YouTube sometimes limits requests from shared server addresses.
  try {
    const endpoint = new URL("https://www.youtube.com/oembed");
    endpoint.searchParams.set("url", "https://www.youtube.com/watch?v=" + id);
    endpoint.searchParams.set("format", "json");
    const res = await fetch(endpoint, {
      signal,
      referrerPolicy: "no-referrer",
      credentials: "omit",
    });
    if (res.ok) {
      const { title, author_name } = await res.json();
      return { title, author: author_name };
    }
  } catch {
    // Keep the thumbnail and destination if metadata isn't accessible.
  }
  return {};
}

function LinkCard({ url, base }) {
  const id = youtubeId(url);
  const ref = useRef(null);
  const [video, setVideo] = useState({});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        loadVideo(base, id, controller.signal).then((data) => {
          if (!controller.signal.aborted) setVideo(data);
        });
      },
      { rootMargin: "200px" },
    );
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [id, base]);

  const host = url.host;
  const path = readablePath(url);
  const title = id
    ? video.title || "YouTube で動画を見る"
    : path === "/"
      ? host
      : path;
  return (
    <a
      ref={ref}
      className={"link-card" + (id ? " youtube" : "")}
      href={url.href}
      {...external}
    >
      <span className="link-art" aria-hidden="true">
        {id ? (
          failed ? (
            <Video />
          ) : (
            <img
              src={"https://i.ytimg.com/vi/" + id + "/hqdefault.jpg"}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
            />
          )
        ) : (
          <Globe />
        )}
      </span>
      <span className="link-info">
        <small>
          {id
            ? "YouTube"
            : path === "/"
              ? url.protocol.slice(0, -1).toUpperCase()
              : host}
        </small>
        <strong>{title}</strong>
        {video.author && <span>{video.author}</span>}
      </span>
      <ExternalLink size={16} aria-hidden="true" />
    </a>
  );
}

export const PostBody = memo(function PostBody({ body, base }) {
  const [expanded, setExpanded] = useState(false);
  const parts = [...linkParts(body)];
  const cards = new Map();
  for (const { url } of parts) {
    if (url) cards.set(url.href, url);
  }
  return (
    <>
      <p>
        {parts.map(({ url, text }, index) =>
          url ? (
            <a
              key={index}
              className="inline-url"
              href={url.href}
              title={text}
              {...external}
            >
              {shortUrl(text)}
            </a>
          ) : (
            text
          ),
        )}
      </p>
      {[...cards.values()].slice(0, expanded ? cards.size : 3).map((url) => (
        <LinkCard key={url.href} url={url} base={base} />
      ))}
      {cards.size > 3 && (
        <button
          className="more-cards"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? "リンクカードを折りたたむ"
            : "ほかのリンクカードを表示（" + (cards.size - 3) + "件）"}
        </button>
      )}
    </>
  );
});
