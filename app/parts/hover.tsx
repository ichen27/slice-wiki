// Resting on a link to a page shows the start of that page, as Obsidian's page preview does.
import { useEffect, useRef, useState } from "react";
import { readPage } from "./api.js";
import { Formatted } from "./render.tsx";

type Shown = { key: string; left: number; top: number | null; bottom: number | null; read: any };

export function HoverPreview() {
  const [shown, setShown] = useState<Shown | null>(null);
  const timers = useRef<{ show?: ReturnType<typeof setTimeout>; hide?: ReturnType<typeof setTimeout> }>({});
  useEffect(() => {
    const over = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a[data-page]");
      if (!link || link.closest(".wk-hover")) return;
      const key = link.getAttribute("data-page") ?? "";
      clearTimeout(timers.current.hide);
      clearTimeout(timers.current.show);
      timers.current.show = setTimeout(() => {
        const cut = key.indexOf("/");
        readPage(key.slice(0, cut), key.slice(cut + 1)).then(
          (read: any) => {
            if (!link.isConnected) return;
            const box = link.getBoundingClientRect();
            const below = window.innerHeight - box.bottom > 300;
            setShown({ key, left: Math.max(8, Math.min(box.left, window.innerWidth - 408)), top: below ? box.bottom + 6 : null, bottom: below ? null : window.innerHeight - box.top + 6, read });
          },
          () => null,
        );
      }, 450);
    };
    const out = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.("a[data-page], .wk-hover")) return;
      clearTimeout(timers.current.show);
      timers.current.hide = setTimeout(() => setShown(null), 220);
    };
    const gone = () => {
      clearTimeout(timers.current.show);
      setShown(null);
    };
    document.addEventListener("mouseover", over);
    document.addEventListener("mouseout", out);
    document.addEventListener("mousedown", gone);
    window.addEventListener("wiki:moved", gone);
    return () => {
      document.removeEventListener("mouseover", over);
      document.removeEventListener("mouseout", out);
      document.removeEventListener("mousedown", gone);
      window.removeEventListener("wiki:moved", gone);
    };
  }, []);
  if (!shown) return null;
  const { page, links } = shown.read;
  return (
    <div
      className="wk-hover"
      role="tooltip"
      style={{ left: shown.left, top: shown.top ?? undefined, bottom: shown.bottom ?? undefined }}
      onMouseEnter={() => clearTimeout(timers.current.hide)}
      onMouseLeave={() => setShown(null)}
    >
      <p className="wk-hover-title">{page.title}</p>
      <Formatted source={page.body.slice(0, 1500)} branch={page.branch} links={links} depth={2} />
    </div>
  );
}
