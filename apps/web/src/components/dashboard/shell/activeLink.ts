/**
 * The one address that owns this page: the longest that matches. An address with a "?" needs
 * those same values in the page's address. The home page only matches exactly, since every
 * other page of a workspace sits under it.
 */
export function activeLinkPath(paths: string[], location: { pathname: string; search: string }, home: string): string | undefined {
  const here = new URLSearchParams(location.search);
  return paths
    .filter((path) => {
      const [pathname, query] = path.split('?');
      if (query) return pathname === location.pathname && [...new URLSearchParams(query)].every(([k, v]) => here.get(k) === v);
      if (pathname === home) return location.pathname === home && !here.get('tab');
      return location.pathname === pathname || location.pathname.startsWith(`${pathname}/`);
    })
    .sort((a, b) => b.length - a.length)[0];
}
