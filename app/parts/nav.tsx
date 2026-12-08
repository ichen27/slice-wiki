// Moving between the wiki's screens. A page's address carries which page it is after the "?",
// which Slice OS's kit does not watch, so links here say when they have moved and screens
// read the address through useQuery.
import { useMemo, useSyncExternalStore } from "react";
import type { MouseEvent, ReactNode } from "react";
import { go } from "@slice/kit";

const MOVED = "wiki:moved";
// "slice:moved" is the kit's own word for the same thing, for a link the kit drew.
const HEARD = ["popstate", "slice:moved", MOVED];

/** Shows another of the wiki's screens, by its address, without loading the page again. */
export function open(address: string) {
  go(address);
  window.dispatchEvent(new Event(MOVED));
  if (!address.includes("#")) window.scrollTo(0, 0);
}

const watch = (changed: () => void) => {
  for (const name of HEARD) window.addEventListener(name, changed);
  return () => {
    for (const name of HEARD) window.removeEventListener(name, changed);
  };
};

/** What follows the "?" in the address, kept up to date as the person moves. */
export function useQuery(): URLSearchParams {
  const search = useSyncExternalStore(
    watch,
    () => window.location.search,
    () => "",
  );
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** A link to another of the wiki's screens. A click with a key held opens a tab as usual. */
export function To({ to, className, title, children }: { to: string; className?: string; title?: string; children?: ReactNode }) {
  const click = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    open(to);
  };
  return (
    <a className={className ?? "kit-link"} href={to} title={title} onClick={click}>
      {children}
    </a>
  );
}
