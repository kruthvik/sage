import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { customIds, removeEndpoint, saveEndpoint } from "./accounts.ts";

test("custom endpoints go in models.json beside what is there, keys stay literal, and only they can be removed", () => {
  const file = join(mkdtempSync(join(tmpdir(), "sage-models-")), "models.json");
  writeFileSync(file, JSON.stringify({ providers: { anthropic: { baseUrl: "https://proxy.example/v1" } } }));
  const id = saveEndpoint({ name: "My Ollama", baseUrl: "http://localhost:11434/v1/", api: "openai-completions", models: ["qwen3:8b", " qwen3:8b ", ""] }, file);
  expect(id).toBe("custom-my-ollama");
  saveEndpoint({ name: "Proxy", baseUrl: "https://p.example/v1", api: "anthropic-messages", apiKey: "!rm -rf $HOME", models: ["m"] }, file);
  const data = JSON.parse(readFileSync(file, "utf8"));
  expect(data.providers.anthropic).toEqual({ baseUrl: "https://proxy.example/v1" }); // left alone
  expect(data.providers[id]).toMatchObject({ baseUrl: "http://localhost:11434/v1", apiKey: "none", models: [{ id: "qwen3:8b" }] });
  expect(data.providers["custom-proxy"].apiKey).toBe("$!rm -rf $$HOME"); // never run as a command or expanded
  expect([...customIds(file)].sort()).toEqual(["custom-my-ollama", "custom-proxy"]);
  expect(() => removeEndpoint("anthropic", file)).toThrow("not a custom endpoint");
  removeEndpoint(id, file);
  expect([...customIds(file)]).toEqual(["custom-proxy"]);
  expect(() => saveEndpoint({ name: "x", baseUrl: "file:///etc", api: "openai-completions", models: ["m"] }, file)).toThrow("http");
  expect(() => saveEndpoint({ name: "x", baseUrl: "http://a", api: "nope", models: ["m"] }, file)).toThrow("Unknown API");
  expect(() => saveEndpoint({ name: "x", baseUrl: "http://a", api: "openai-completions", models: [] }, file)).toThrow("model IDs");
  writeFileSync(file, "{ broken");
  expect(() => saveEndpoint({ name: "x", baseUrl: "http://a", api: "openai-completions", models: ["m"] }, file)).toThrow("not valid JSON");
  expect(readFileSync(file, "utf8")).toBe("{ broken"); // a hand-edited file is never overwritten
});
