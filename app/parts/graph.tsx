// The graph view: every page as a dot, every link as a line. The whole wiki, or the pages around
// one page. parts/force.js decides what is in it and where things settle; this draws it on a
// canvas and lets the person drag, move about and zoom.
import { useEffect, useMemo, useRef, useState } from "react";
import { graphOf, place, radius, step } from "./force.js";
import { Icon, IconButton } from "./icons.tsx";
import { open, openBeside } from "./nav.tsx";
import { prefer, setWords, useWiki } from "./store.js";
import { newAddress, pageAddress, plural } from "./wiki.js";

/** Colours for groups and branches, picked to read on both the light and the dark look. */
export const HUES = ["#d9730d", "#2f7dd1", "#3f9b5b", "#b0509e", "#c44536", "#1c9aa0", "#8a6fd1", "#a8892a"];

type Node = { id: string; label: string; kind: string; page?: any; branch?: string; slug?: string; tag?: string; links: number; group: number | null; branchAt?: number; x: number; y: number; vx: number; vy: number; held?: boolean };

function Slider({ label, value, onChange, min = 0, max = 1 }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number }) {
  return (
    <label className="wk-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={Number.isInteger(max) && max > 1 ? 1 : 0.05} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}
function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="wk-check">
      <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Graph({ centre = null, small = false }: { centre?: string | null; small?: boolean }) {
  const { index, wiki, prefs } = useWiki();
  const set = prefs.graph;
  const change = (patch: Record<string, unknown>) => prefer((now: any) => ({ graph: { ...now.graph, ...patch } }));
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [panel, setPanel] = useState(false);
  // What the drawing loop reads. Kept out of React so that a frame costs no render.
  const live = useRef({ nodes: [] as Node[], links: [] as number[][], heat: 1, view: { x: 0, y: 0, k: 1 }, over: null as Node | null, set, centre, dirty: true, own: false });

  const model = useMemo(() => (index && wiki ? graphOf(index, wiki, set, centre) : { nodes: [], links: [] }), [index, wiki, set.words, set.tags, set.orphans, set.existing, set.depth, set.groups, centre]);
  useEffect(() => {
    const now = live.current;
    const old = new Map(now.nodes.map((node) => [node.id, node]));
    now.nodes = place(model.nodes as Node[], old);
    now.links = model.links;
    now.heat = 1;
    now.dirty = true;
    // A new drawing is brought wholly into view again.
    now.own = false;
  }, [model]);
  useEffect(() => {
    Object.assign(live.current, { set, centre, dirty: true });
    live.current.heat = Math.max(live.current.heat, 0.5);
  }, [set.centre, set.repel, set.link, set.distance]);
  useEffect(() => {
    Object.assign(live.current, { set, centre, dirty: true });
  }, [set, centre, prefs.theme]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const pen = element.getContext("2d");
    if (!pen) return;
    const now = live.current;
    let frame = 0;
    let width = 0;
    let height = 0;
    const fit = () => {
      const box = element.getBoundingClientRect();
      const dots = window.devicePixelRatio || 1;
      width = box.width;
      height = box.height;
      element.width = Math.max(1, Math.round(width * dots));
      element.height = Math.max(1, Math.round(height * dots));
      pen.setTransform(dots, 0, 0, dots, 0, 0);
      now.dirty = true;
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(element);
    fit();

    const draw = () => {
      const look = getComputedStyle(element);
      const colour = (name: string) => look.getPropertyValue(name).trim();
      const { view, nodes, links, over } = now;
      const near = new Set<Node>();
      if (over) {
        near.add(over);
        for (const [a, b] of links) {
          if (nodes[a] === over) near.add(nodes[b]);
          if (nodes[b] === over) near.add(nodes[a]);
        }
      }
      pen.clearRect(0, 0, width, height);
      pen.save();
      pen.translate(width / 2 + view.x, height / 2 + view.y);
      pen.scale(view.k, view.k);
      pen.lineWidth = (0.5 + now.set.thick) / view.k;
      for (const [a, b] of links) {
        const from = nodes[a];
        const to = nodes[b];
        const lit = over && (from === over || to === over);
        pen.strokeStyle = colour(lit ? "--wk-accent" : "--wk-graph-line");
        pen.globalAlpha = over && !lit ? 0.25 : 1;
        pen.beginPath();
        pen.moveTo(from.x, from.y);
        pen.lineTo(to.x, to.y);
        pen.stroke();
        if (now.set.arrows) {
          const turn = Math.atan2(to.y - from.y, to.x - from.x);
          const tip = radius(to, now.set.size) + 1;
          const x = to.x - Math.cos(turn) * tip;
          const y = to.y - Math.sin(turn) * tip;
          const long = 5 / Math.sqrt(view.k);
          pen.beginPath();
          pen.moveTo(x, y);
          pen.lineTo(x - Math.cos(turn - 0.45) * long, y - Math.sin(turn - 0.45) * long);
          pen.lineTo(x - Math.cos(turn + 0.45) * long, y - Math.sin(turn + 0.45) * long);
          pen.closePath();
          pen.fillStyle = pen.strokeStyle;
          pen.fill();
        }
      }
      // Names show once the view is close enough to read them, and always beside what is pointed at.
      const fade = nodes.length <= 24 ? 1 : Math.min(1, Math.max(0, (view.k - (1.2 - now.set.fade)) * 3));
      pen.font = `${11 / view.k}px ${look.fontFamily}`;
      pen.textAlign = "center";
      pen.textBaseline = "top";
      for (const node of nodes) {
        const size = radius(node, now.set.size);
        const lit = !over || near.has(node);
        pen.globalAlpha = lit ? 1 : 0.2;
        pen.fillStyle =
          node.id === now.centre
            ? colour("--wk-accent")
            : node.kind === "tag"
              ? colour("--wk-graph-tag")
              : node.kind === "missing"
                ? colour("--wk-graph-missing")
                : node.group !== null && node.group >= 0
                  ? (now.set.groups[node.group]?.colour ?? HUES[0])
                  : (node.branchAt ?? -1) >= 0
                    ? HUES[(node.branchAt as number) % HUES.length]
                    : colour("--wk-graph-node");
        pen.beginPath();
        pen.arc(node.x, node.y, size, 0, Math.PI * 2);
        pen.fill();
        if (node === over) {
          pen.strokeStyle = colour("--wk-accent");
          pen.lineWidth = 2 / view.k;
          pen.stroke();
          pen.lineWidth = (0.5 + now.set.thick) / view.k;
        }
        const named = over ? near.has(node) : fade > 0 || node.id === now.centre;
        if (named) {
          pen.globalAlpha = over || node.id === now.centre ? 1 : fade;
          pen.fillStyle = colour("--wk-text");
          pen.fillText(node.label.length > 40 ? `${node.label.slice(0, 38)}…` : node.label, node.x, node.y + size + 3 / view.k);
        }
      }
      pen.restore();
      pen.globalAlpha = 1;
    };
    const tick = () => {
      if (now.heat > 0.01) {
        step(now.nodes, now.links, now.set, now.heat);
        now.heat *= 0.985;
        now.dirty = true;
        // Until the person moves or zooms the drawing themselves, it is kept wholly in view.
        if (!now.own && now.nodes.length > 0 && width > 0) {
          let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
          for (const node of now.nodes) {
            left = Math.min(left, node.x);
            right = Math.max(right, node.x);
            top = Math.min(top, node.y);
            bottom = Math.max(bottom, node.y);
          }
          const k = Math.min(1.5, Math.max(0.1, Math.min(width / (right - left + 120), height / (bottom - top + 90))));
          const ease = now.heat > 0.9 ? 1 : 0.12;
          now.view.k += (k - now.view.k) * ease;
          now.view.x += (-((left + right) / 2) * now.view.k - now.view.x) * ease;
          now.view.y += (-((top + bottom) / 2) * now.view.k - now.view.y) * ease;
        }
      }
      if (now.dirty) {
        now.dirty = false;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    // ---- pointing, dragging, moving about ----
    const where = (event: PointerEvent | WheelEvent) => {
      const box = element.getBoundingClientRect();
      return { x: (event.clientX - box.left - width / 2 - now.view.x) / now.view.k, y: (event.clientY - box.top - height / 2 - now.view.y) / now.view.k };
    };
    const under = (point: { x: number; y: number }) => {
      let best: Node | null = null;
      let far = Infinity;
      for (const node of now.nodes) {
        const reach = radius(node, now.set.size) + 5 / now.view.k;
        const away = (node.x - point.x) ** 2 + (node.y - point.y) ** 2;
        if (away < reach * reach && away < far) {
          best = node;
          far = away;
        }
      }
      return best;
    };
    let grab: { node: Node | null; x: number; y: number; moved: boolean } | null = null;
    const down = (event: PointerEvent) => {
      const node = under(where(event));
      grab = { node, x: event.clientX, y: event.clientY, moved: false };
      if (node) node.held = true;
      element.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (!grab) {
        const node = under(where(event));
        if (node !== now.over) {
          now.over = node;
          now.dirty = true;
          element.style.cursor = node ? "pointer" : "grab";
        }
        return;
      }
      const dx = event.clientX - grab.x;
      const dy = event.clientY - grab.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) grab.moved = true;
      if (!grab.moved) return;
      if (grab.node) {
        const point = where(event);
        Object.assign(grab.node, { x: point.x, y: point.y });
        now.heat = Math.max(now.heat, 0.3);
      } else {
        now.own = true;
        now.view.x += dx;
        now.view.y += dy;
        grab.x = event.clientX;
        grab.y = event.clientY;
      }
      now.dirty = true;
    };
    const up = (event: PointerEvent) => {
      const was = grab;
      grab = null;
      if (!was) return;
      if (was.node) was.node.held = false;
      if (was.moved || !was.node) return;
      const node = was.node;
      if (node.kind === "tag") {
        setWords(`tag:${node.tag}`);
        return prefer((prefs: any) => ({ left: { ...prefs.left, open: true, pane: "search" } }));
      }
      const address = node.kind === "page" ? pageAddress(node.page.branch, node.page.slug) : newAddress(node.branch, node.label);
      if (event.metaKey || event.ctrlKey) openBeside(address);
      else open(address);
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const before = where(event);
      now.own = true;
      now.view.k = Math.min(6, Math.max(0.1, now.view.k * Math.exp(-event.deltaY * 0.0015)));
      const after = where(event);
      now.view.x += (after.x - before.x) * now.view.k;
      now.view.y += (after.y - before.y) * now.view.k;
      now.dirty = true;
    };
    const leave = () => {
      if (now.over && !grab) {
        now.over = null;
        now.dirty = true;
      }
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("wheel", wheel);
    };
  }, []);

  const zoom = (by: number) => {
    live.current.own = true;
    live.current.view.k = Math.min(6, Math.max(0.1, live.current.view.k * by));
    live.current.dirty = true;
  };
  const pages = model.nodes.filter((node: any) => node.kind === "page").length;
  return (
    <div className={small ? "wk-graph wk-graph-small" : "wk-graph"}>
      <canvas ref={canvas} className="wk-graph-canvas" role="img" aria-label={`A graph of ${plural(pages, "page")} and ${plural(model.links.length, "link")}. The same links are listed in the Links pane.`} />
      {index && model.nodes.length === 0 && <p className="wk-graph-none">{centre ? "This page links to nothing yet, and nothing links to it." : "No pages to draw. Write one, or loosen the filter."}</p>}
      <div className="wk-graph-tools">
        {!small && (
          <span className="wk-graph-count">
            {plural(pages, "page")} · {plural(model.links.length, "link")}
          </span>
        )}
        <IconButton icon="plus" label="Closer" onClick={() => zoom(1.3)} size={16} />
        <button type="button" className="wk-ib" title="Further" aria-label="Further" onClick={() => zoom(1 / 1.3)}>
          <span aria-hidden="true">−</span>
        </button>
        <IconButton icon="cog" label="Graph settings" on={panel} onClick={() => setPanel(!panel)} size={16} />
      </div>
      {centre !== null && small && !panel && (
        <div className="wk-graph-depth">
          <Slider label={`Depth ${set.depth}`} value={set.depth} min={1} max={5} onChange={(depth) => change({ depth })} />
        </div>
      )}
      {panel && (
        <div className="wk-graph-panel">
          <details open>
            <summary>Filters</summary>
            {centre === null ? (
              <input className="wk-input" type="search" placeholder="Words, tag:name or branch:name" aria-label="Filter the graph" value={set.words} onChange={(event) => change({ words: event.target.value })} />
            ) : (
              <Slider label={`Depth ${set.depth}`} value={set.depth} min={1} max={5} onChange={(depth) => change({ depth })} />
            )}
            <Check label="Tags" value={set.tags} onChange={(tags) => change({ tags })} />
            <Check label="Existing pages only" value={set.existing} onChange={(existing) => change({ existing })} />
            {centre === null && <Check label="Orphans" value={set.orphans} onChange={(orphans) => change({ orphans })} />}
          </details>
          <details>
            <summary>Groups</summary>
            <p className="wk-soft wk-small">Pages are coloured by branch. A group colours the pages its words find instead.</p>
            {set.groups.map((group: any, at: number) => (
              <div className="wk-group" key={at}>
                <input
                  className="wk-input"
                  placeholder="Words, tag:name or branch:name"
                  aria-label={`Group ${at + 1}`}
                  value={group.words}
                  onChange={(event) => change({ groups: set.groups.map((one: any, index: number) => (index === at ? { ...one, words: event.target.value } : one)) })}
                />
                <input
                  type="color"
                  aria-label={`Colour of group ${at + 1}`}
                  value={group.colour}
                  onChange={(event) => change({ groups: set.groups.map((one: any, index: number) => (index === at ? { ...one, colour: event.target.value } : one)) })}
                />
                <IconButton icon="close" label="Remove this group" size={14} onClick={() => change({ groups: set.groups.filter((_: any, index: number) => index !== at) })} />
              </div>
            ))}
            {set.groups.length < 6 && (
              <button type="button" className="wk-textbutton" onClick={() => change({ groups: [...set.groups, { words: "", colour: HUES[(set.groups.length + 3) % HUES.length] }] })}>
                <Icon name="plus" size={14} /> New group
              </button>
            )}
          </details>
          <details>
            <summary>Display</summary>
            <Check label="Arrows" value={set.arrows} onChange={(arrows) => change({ arrows })} />
            <Slider label="Names shown from" value={set.fade} max={1.5} onChange={(fade) => change({ fade })} />
            <Slider label="Dot size" value={set.size} onChange={(size) => change({ size })} />
            <Slider label="Line thickness" value={set.thick} onChange={(thick) => change({ thick })} />
          </details>
          <details>
            <summary>Forces</summary>
            <Slider label="Pull to the middle" value={set.centre} onChange={(value) => change({ centre: value })} />
            <Slider label="Push apart" value={set.repel} onChange={(repel) => change({ repel })} />
            <Slider label="Link pull" value={set.link} onChange={(link) => change({ link })} />
            <Slider label="Link length" value={set.distance} onChange={(distance) => change({ distance })} />
          </details>
          <button
            type="button"
            className="wk-textbutton"
            onClick={() => change({ words: "", tags: false, orphans: true, existing: false, arrows: false, fade: 1, size: 1, thick: 1, centre: 0.5, repel: 0.5, link: 0.5, distance: 0.5, depth: 1, groups: [] })}
          >
            Restore the settings
          </button>
        </div>
      )}
    </div>
  );
}
