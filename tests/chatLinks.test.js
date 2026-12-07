import assert from "node:assert/strict";
import test from "node:test";
import { ensureClickableLinks } from "../src/Component/chatLinks.js";

test("turns protocol, www, and bare-domain URLs into clickable links", () => {
  const result = ensureClickableLinks(
    "Visit https://example.com/docs, www.example.org/help and example.net/contact.",
  );

  assert.equal(
    result,
    "Visit [https://example.com/docs](https://example.com/docs), [www.example.org/help](https://www.example.org/help) and [example.net/contact](https://example.net/contact).",
  );
});

test("preserves existing Markdown links and normalizes bare link destinations", () => {
  const result = ensureClickableLinks(
    "[Existing](https://example.com) [Bare](example.org/path \"title\")",
  );

  assert.equal(
    result,
    "[Existing](https://example.com) [Bare](https://example.org/path \"title\")",
  );
});

test("does not rewrite URLs inside code or image Markdown", () => {
  const result = ensureClickableLinks(
    "`https://example.com` ![Preview](https://example.org/image.webp)",
  );

  assert.equal(
    result,
    "`https://example.com` ![Preview](https://example.org/image.webp)",
  );
});
