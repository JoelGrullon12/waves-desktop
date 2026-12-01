// electron-vite copies a file imported with `?asset` next to the bundle and
// gives its path at run time (only the declaration electron-vite/node has; that
// whole file would also retype process.env).
declare module "*?asset" {
  const assetPath: string;
  export default assetPath;
}

declare module "*?asset&asarUnpack" {
  const assetPath: string;
  export default assetPath;
}
