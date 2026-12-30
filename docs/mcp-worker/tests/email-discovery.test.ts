import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { parseLlmsTxt } from "../src/llms.ts";
import { searchDocs } from "../src/search.ts";

const entries = parseLlmsTxt(readFileSync(new URL("../../.well-known/llms.txt", import.meta.url), "utf8"));

describe("email configuration discovery in the generated index", () => {
  for (const query of [
    "email configuration",
    "email verification code sender name",
    "sign-in email sender name",
    "email Reply-To",
    "email templates",
    "registration confirmation email",
    "change from name",
  ]) {
    it(`finds the general guide for ${query}`, () => {
      const hits = searchDocs(entries, { query, limit: 5 });
      expect(hits.some(hit => hit.url.endsWith("/API/v3/email.md"))).toBe(true);
    });
  }

  it("finds the email sign-in API", () => {
    const hits = searchDocs(entries, { query: "sendSignInEmail", limit: 5 });
    expect(hits.some(hit => hit.url.endsWith("/API/v3/auth.md"))).toBe(true);
  });

  it("finds authentication settings for session idle timeout", () => {
    const hits = searchDocs(entries, { query: "session idle timeout", limit: 5 });
    expect(hits.some(hit => hit.url.endsWith("/API/v3/auth.md"))).toBe(true);
  });
});
