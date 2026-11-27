export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (/^(content|file):\/\//i.test(path)) return '/backup?file=' + encodeURIComponent(path);
  return path;
}
