// Production client bundle: Bun's bundler plus the Tailwind plugin.
// HTML is the entrypoint, so the script, styles and photograph assets are
// hashed and rewritten together.

import tailwind from "bun-plugin-tailwind";

const result = await Bun.build({
  entrypoints: ["./client/index.html"],
  outdir: "./client/dist",
  target: "browser",
  minify: true,
  sourcemap: "none",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
for (const output of result.outputs) {
  console.log(`${output.path}  ${(output.size / 1024).toFixed(0)} KB`);
}
