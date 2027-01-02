import { CoverImage } from "./cover-image";
import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { EyeOff } from "lucide-react";
import { games } from "./shared";

export function Banner({ images, game }) {
  const [current, setCurrent] = useState(
    () => images[Math.floor(Math.random() * images.length)],
  );
  const [incoming, setIncoming] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const rotate = useEffectEvent(() => {
    if (incoming) return;
    const options = images.filter((src) => src !== current);
    setIncoming(options[Math.floor(Math.random() * options.length)]);
  });
  useEffect(() => {
    if (images.length < 2) return;
    const timer = setInterval(rotate, 60000);
    return () => clearInterval(timer);
  }, [images]);
  return (
    <div className="banner key-art">
      {[current, incoming].filter(Boolean).map((src) => {
        const next = src === incoming;
        return (
          <span
            key={src}
            className={
              next ? (loaded ? "incoming loaded" : "incoming") : undefined
            }
            onAnimationEnd={
              next
                ? () => {
                    setCurrent(src);
                    setIncoming(null);
                    setLoaded(false);
                  }
                : undefined
            }
          >
            <CoverImage
              src={src}
              positionY={0.38}
              loading="eager"
              referrerPolicy="no-referrer"
              alt={next ? "" : (game || "すべての投稿") + " キービジュアル"}
              onLoad={next ? () => setLoaded(true) : undefined}
              onError={next ? () => setIncoming(null) : undefined}
            />
          </span>
        );
      })}
    </div>
  );
}

export function GrowingInput(props) {
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current;
    function fit() {
      el.style.height = "auto";
      el.style.height =
        el.scrollHeight + el.offsetHeight - el.clientHeight + "px";
    }
    fit();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        fit();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [props.value]);
  return <textarea {...props} rows={1} ref={ref} />;
}

const key = "trail-log-visible-sections";
export function useSpoilers() {
  const [visible, set] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(stored)) return stored.filter(Number.isSafeInteger);
    } catch {}
    return [];
  });
  function toggle(id, checked) {
    const next = checked ? [...visible, id] : visible.filter((n) => n !== id);
    set(next);
    localStorage.setItem(key, JSON.stringify(next));
  }
  return [visible, toggle];
}

export function Preferences({ sections, visible, toggle }) {
  return (
    <>
      <p>
        チェックしたセクションの投稿と画像をこのブラウザで表示します。セクション未設定の投稿は常に表示されます。
      </p>
      {games.concat("").map((game) => {
        const list = sections.filter((s) => s.game === game);
        return (
          list.length > 0 && (
            <section className="preferences" key={game}>
              <strong>{game || "ゲームなし"}</strong>
              {list.map((s) => (
                <label key={s.id}>
                  <input
                    type="checkbox"
                    checked={visible.includes(s.id)}
                    onChange={(e) => toggle(s.id, e.target.checked)}
                  />
                  {s.name}
                </label>
              ))}
            </section>
          )
        );
      })}
    </>
  );
}

export function Spoiler({ post, name, reveal }) {
  return (
    <article className="spoiler" id={"entry-" + post.id}>
      <div>
        <small>
          <EyeOff size={16} />
          ネタバレ防止のため非表示
        </small>
        <strong>
          {post.game && post.game + " · "}
          {name || "セクション"}
        </strong>
      </div>
      <button className="primary" onClick={reveal}>
        このセクションを表示
      </button>
    </article>
  );
}
