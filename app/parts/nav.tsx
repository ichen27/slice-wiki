// Moving between the wiki's screens. A page's address carries which page it is after the "?",
// which Slice OS's kit does not watch, so links here say when they have moved and screens
// read the address through useQuery.
import { useMemo, useSyncExternalStore } from "react";
import type { MouseEvent, ReactNode } from "react";
import { go } from "@slice/kit";
import { inNewTab } from "./store.js";

const MOVED = "wiki:moved";
// "slice:moved" is the kit's own word for the same thing, for a link the kit drew.
const HEARD = ["popstate", "slice:moved", MOVED];

/** Shows another of the wiki's screens, by its address, without loading the page again. */
export function open(address: string) {
  go(address);
  window.dispatchEvent(new Event(MOVED));
  const part = address.split("#")[1];
  // A heading on the page is brought into view once the page has drawn.
  if (part) setTimeout(() => document.getElementById(decodeURIComponent(part))?.scrollIntoView(), 60);
}

/** Puts another address in place of this one, as when a page turns out to have a new name. */
export function swap(address: string) {
  window.history.replaceState(null, "", address);
  window.dispatchEvent(new Event(MOVED));
}

/** Asks whichever screen is open to do something, by name: "edit", "history", "reload" and so on. */
export const tell = (what: string) => window.dispatchEvent(new CustomEvent("wiki:do", { detail: what }));
/** Does something when a screen is asked to. */
export function onTold(does: (what: string) => void) {
  const heard = (event: Event) => does((event as CustomEvent).detail);
  window.addEventListener("wiki:do", heard);
  return () => window.removeEventListener("wiki:do", heard);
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

/** The whole address the person is at, kept up to date as they move: "/page?b=ops&p=plan". */
export function useAddress(): string {
  return useSyncExternalStore(
    watch,
    () => window.location.pathname + window.location.search,
    () => "/",
  );
}

/** Opens an address in a tab of its own in the workspace, as Obsidian does for a click with Ctrl or Cmd held. */
export function openBeside(address: string) {
  inNewTab();
  open(address);
}

/**
 * A link to another of the wiki's screens. With Ctrl or Cmd held it opens in a new tab of the
 * workspace; with Shift or Alt, or the middle button, the browser does as it usually does.
 * `page` names the page it leads to, so that resting on it shows the page.
 */
export function To({
  to,
  className,
  title,
  page,
  children,
  ...rest
}: {
  to: string;
  className?: string;
  title?: string;
  page?: string;
  children?: ReactNode;
  [more: string]: unknown;
}) {
  const click = (event: MouseEvent) => {
    if (event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (event.metaKey || event.ctrlKey) openBeside(to);
    else open(to);
  };
  return (
    <a className={className ?? "kit-link"} href={to} title={title} data-page={page} onClick={click} {...rest}>
      {children}
    </a>
  );
}
