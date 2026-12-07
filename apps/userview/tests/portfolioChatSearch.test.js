import assert from "node:assert/strict";
import test from "node:test";
import {
  buildIndex,
  createProjectKnowledge,
  searchQuery,
} from "../src/Component/portfolioChatSearch.js";

const projectFixtures = [
  {
    title: "DIFIAB Global",
    description: "The Everything Book platform for discovering books and publishing work, built with a Next.js storefront and Laravel backend.",
    image: "/difiab-book-collage.png",
    link: "https://difiabglobal.com/",
    gitLink: null,
    tech: ["Next.js", "Laravel", "PostgreSQL"],
    type: "Book Marketplace",
  },
  {
    title: "QuickTopUpGH",
    description: "A Ghanaian airtime and data platform for MTN, Telecel, and AirtelTigo. Utilities, results, and gift cards are coming soon.",
    image: "/quicktopupgh-slide-1.webp",
    link: "https://www.quicktopupgh.com/",
    gitLink: null,
    tech: ["Next.js 16", "TypeScript", "PostgreSQL", "Supabase", "Paystack"],
    type: "Fintech Platform",
  },
];
const contactKnowledge = {
  id: "contact",
  title: "Contact",
  text: "Contact Julius at daganajulius5@gmail.com in Accra, Ghana.",
  tags: ["contact", "email", "Julius"],
  category: "contact",
};
const corpus = [...createProjectKnowledge(projectFixtures), contactKnowledge];
const index = buildIndex(corpus);

test("retrieves QuickTopUpGH from project aliases and retains its availability limits", () => {
  const [result] = searchQuery("What data bundles does Quick Top Up GH support?", index, corpus);

  assert.equal(result?.chunk.title, "QuickTopUpGH");
  assert.match(result.chunk.text, /coming soon/i);
});

test("retrieves DIFIAB by its public project name", () => {
  const [result] = searchQuery("DIFIAB Global", index, corpus);

  assert.equal(result?.chunk.title, "DIFIAB Global");
  assert.match(result.chunk.text, /Next\.js/);
});

test("finds the contact excerpt for a contact question", () => {
  const [result] = searchQuery("How can I email Julius?", index, corpus);

  assert.equal(result?.chunk.id, "contact");
  assert.match(result.chunk.text, /daganajulius5@gmail\.com/);
});

test("uses the current project catalog for portfolio-wide project questions", () => {
  const [result] = searchQuery("What projects has Julius built?", index, corpus);

  assert.equal(result?.chunk.id, "portfolio-project-index");
  assert.match(result.chunk.text, /- \*\*DIFIAB Global\*\* — Book Marketplace/);
  assert.match(result.chunk.text, /- \*\*QuickTopUpGH\*\* — Fintech Platform/);
  assert.doesNotMatch(result.chunk.text, /; /);
});

test("does not inject unrelated portfolio snippets into general questions", () => {
  assert.deepEqual(searchQuery("Why is the sky blue?", index, corpus), []);
  assert.deepEqual(searchQuery("What is the weather today?", index, corpus), []);
  assert.deepEqual(searchQuery("What is a website?", index, corpus), []);
});
