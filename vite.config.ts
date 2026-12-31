import { defineConfig, type Plugin } from "vite";

/** Pack the script and styles into index.html, so the game is one file that opens with a double-click. */
const singleFile: Plugin = {
  name: "single-file",
  enforce: "post",
  generateBundle(_, bundle) {
    const page = bundle["index.html"];
    if (page?.type !== "asset") return;
    let html = String(page.source);
    for (const [name, file] of Object.entries(bundle)) {
      const tag = new RegExp(`<(script|link)[^>]*(src|href)="\\./${name.replace(/[.]/g, "\\.")}"[^>]*>(</script>)?`);
      if (!tag.test(html)) continue;
      const text = file.type === "chunk" ? file.code.replace(/<\/script/g, "<\\/script") : String(file.source);
      html = html.replace(tag, () => (file.type === "chunk" ? `<script type="module">${text}</script>` : `<style>${text}</style>`));
      delete bundle[name];
    }
    page.source = html;
    const left = Object.keys(bundle).filter((name) => name !== "index.html");
    if (left.length) this.error(`not packed into index.html: ${left.join(", ")}`);
  },
};

export default defineConfig({
  base: "./", // works from any folder on any host
  server: { hmr: false }, // editing a file must not reload the page in the middle of a game; refresh to see changes
  build: { assetsInlineLimit: 1e8 }, // pictures go inside the file too
  plugins: [singleFile],
});
