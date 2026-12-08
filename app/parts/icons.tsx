// The workspace's small pictures, drawn here as lines on a 24 by 24 grid.
const PATHS: Record<string, string> = {
  files: "M4 5h6l2 2h8v12H4z",
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l4.5 4.5",
  graph: "M6 7a2 2 0 1 0 0-.01M18 5a2 2 0 1 0 0-.01M17 18a2.5 2.5 0 1 0 0-.01M9 13a2 2 0 1 0 0-.01M7.5 8.5l1 2.8M10.8 12l5.6-5.6M10.7 14l4.2 3",
  switch: "M4 6h16M4 12h10M4 18h7M17 13l3 3l-3 3",
  note: "M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6",
  day: "M5 5h14v15H5zM5 9h14M9 3v4M15 3v4",
  dice: "M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01",
  command: "M5 7l5 5l-5 5M12 18h7",
  sun: "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  help: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01",
  left: "M4 5h16v14H4zM9 5v14",
  right: "M4 5h16v14H4zM15 5v14",
  tag: "M4 4h8l8 8l-8 8l-8-8zM8.5 8.5h.01",
  star: "M12 3.5l2.6 5.4l5.9.8l-4.3 4.1l1 5.8L12 16.8l-5.2 2.8l1-5.8L3.5 9.7l5.9-.8z",
  back: "M15 5l-7 7l7 7",
  forward: "M9 5l7 7l-7 7",
  book: "M5 4h9a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM9 4v16",
  pencil: "M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  folder: "M4 6h6l2 2h8v10H4z",
  folderPlus: "M4 6h6l2 2h8v10H4zM12 11v4M10 13h4",
  branch: "M7 4v10a4 4 0 0 0 4 4h6M7 4a2 2 0 1 0 0 .01M19 18a2 2 0 1 0 0 .01M7 20a2 2 0 1 0 0 .01",
  down: "M6 9l6 6l6-6",
  side: "M9 6l6 6l-6 6",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  linkOut: "M9 5H5v14h14v-4M13 5h6v6M19 5l-8 8",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  cog: "M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1",
  split: "M4 5h16v14H4zM12 5v14",
  collapse: "M7 9l5-5l5 5M7 15l5 5l5-5",
  person: "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M5 20a7 7 0 0 1 14 0",
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg className="wk-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

/** A button that is only a picture, named for people who cannot see it. */
export function IconButton({
  icon,
  label,
  onClick,
  on,
  size,
  ...rest
}: {
  icon: string;
  label: string;
  onClick?: (event: any) => void;
  on?: boolean;
  size?: number;
  [more: string]: unknown;
}) {
  return (
    <button type="button" className={on ? "wk-ib wk-on" : "wk-ib"} title={label} aria-label={label} aria-pressed={on === undefined ? undefined : on} onClick={onClick} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}
