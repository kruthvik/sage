// `import x from "./file.md" with { type: "text" }` gives the file's text (Bun embeds it in bundles and compiled exes).
declare module "*.md" {
  const text: string;
  export default text;
}
