/** A small file as a `data:` address: a CSS mask cannot load a file:// one, nor `insertCSS` a file. */
declare module '*?inline' {
  const url: string
  export default url
}
