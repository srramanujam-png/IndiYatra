// Hash routes:  #/  ·  #/join?code=…  ·  #/play  ·  #/host  ·  #/launch/<quiz>?mode=friends|admin
//               #/present/<session>  ·  #/remote/<session>  ·  #/signin
import { useEffect, useState } from "react";

export function parseHash(hash = window.location.hash) {
  const raw = hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || "", id: parts[1] || null, query: Object.fromEntries(new URLSearchParams(query)) };
}

export function go(path) { window.location.hash = path.startsWith("#") ? path : `#${path}`; }

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash());
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

/** The join link for a game: opens the join screen with the code filled in. */
export function joinLink(code) {
  return `${window.location.origin}/#/join?code=${code}`;
}
