const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "could", "do", "does",
  "for", "from", "get", "give", "has", "have", "he", "her", "him", "his", "how", "i",
  "in", "into", "is", "it", "its", "me", "my", "of", "on", "or", "please", "tell",
  "that", "the", "their", "them", "there", "they", "this", "to", "was", "what", "when",
  "where", "which", "who", "why", "will", "with", "would", "you", "your",
  "app", "application", "site", "web", "website",
]);

const PHRASE_ALIASES = [
  ["quick top up gh", "quicktopupgh"],
  ["quick top ups", "quicktopupgh"],
  ["quick top up", "quicktopupgh"],
  ["difiab global", "difiab"],
  ["everything book", "difiab"],
  ["ai website auditor", "auditor"],
  ["website auditor", "auditor"],
  ["rag langchain", "auditor"],
  ["react native", "reactnative"],
  ["next js", "nextjs"],
  ["node js", "nodejs"],
  ["e world", "eworld"],
  ["e wash", "eworld"],
  ["full stack", "fullstack"],
  ["data bundle", "databundle"],
  ["data bundles", "databundle"],
];

const SYNONYM_GROUPS = [
  ["react", "reactjs"],
  ["nextjs", "next"],
  ["nodejs", "node"],
  ["typescript", "ts"],
  ["postgresql", "postgres"],
  ["mongodb", "mongo"],
  ["reactnative", "rn"],
  ["eworld", "ewash"],
  ["auditor", "raglangchain"],
  ["difiab", "difiabglobal"],
  ["quicktopupgh", "quicktopup"],
  ["databundle", "airtime"],
  ["cv", "resume"],
  ["github", "repo", "repository"],
  ["email", "contact"],
  ["paystack", "payment"],
];

const synonymGroupByTerm = new Map(
  SYNONYM_GROUPS.flatMap((group) => group.map((term) => [term, group])),
);

export function normalizeText(text) {
  let normalized = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [phrase, alias] of PHRASE_ALIASES) {
    normalized = normalized.replaceAll(phrase, alias);
  }
  return normalized;
}

export function createProjectKnowledge(projects) {
  const projectChunks = projects.map((project, index) => ({
    id: `portfolio-project-${index}`,
    title: project.title,
    text: [
      `${project.title} — ${project.description}`,
      `Type: ${project.type}.`,
      `Technologies: ${project.tech.join(", ")}.`,
      project.link && project.link !== "#" ? `Live site: ${project.link}` : "",
      project.gitLink ? `Source repository: ${project.gitLink}` : "",
      `![${project.title}](${project.image})`,
    ].filter(Boolean).join("\n\n"),
    tags: [project.title, project.type, ...project.tech],
    category: "project",
  }));

  const projectList = projects
    .map(({ title, type }) => `- **${title}** — ${type}`)
    .join("\n");

  return [
    ...projectChunks,
    {
      id: "portfolio-project-index",
      title: "Julius Dagana project portfolio",
      text: `Projects listed in Julius Dagana's portfolio:\n\n${projectList}\n\nAsk about a project by name for its description and technology details.`,
      tags: ["Julius Dagana", "projects", "project list", "portfolio projects"],
      category: "project",
    },
  ];
}

export function tokenizeQuery(text) {
  return new Set(
    normalizeText(text)
      .split(" ")
      .filter((token) => token.length > 1 && !STOP_WORDS.has(token)),
  );
}

function termsFor(token) {
  return synonymGroupByTerm.get(token) || [token];
}

export function buildIndex(corpus) {
  const postings = new Map();
  const identityTerms = new Map();
  const documentFrequency = new Map();

  for (const chunk of corpus) {
    const identity = tokenizeQuery(`${chunk.title || ""} ${(chunk.tags || []).join(" ")}`);
    const allTerms = tokenizeQuery(
      `${chunk.title || ""} ${chunk.text} ${(chunk.tags || []).join(" ")} ${chunk.category || ""}`,
    );
    identityTerms.set(chunk.id, identity);

    for (const term of allTerms) {
      if (!postings.has(term)) postings.set(term, new Set());
      postings.get(term).add(chunk.id);
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    }
  }

  return { postings, identityTerms, documentFrequency, documentCount: corpus.length };
}

export function searchQuery(query, index, corpus, topN = 5) {
  const queryTerms = [...tokenizeQuery(query)];
  if (queryTerms.length === 0) return [];

  const candidates = new Map();
  const corpusById = new Map(corpus.map((chunk) => [chunk.id, chunk]));

  for (const queryTerm of queryTerms) {
    const alternatives = termsFor(queryTerm);
    const matchingIds = new Set();
    for (const alternative of alternatives) {
      for (const chunkId of index.postings.get(alternative) || []) {
        matchingIds.add(chunkId);
      }
    }

    const queryFrequency = Math.max(
      0,
      ...alternatives.map((term) => index.documentFrequency.get(term) || 0),
    );
    const inverseDocumentFrequency = Math.log(
      (index.documentCount + 1) / (queryFrequency + 1),
    ) + 1;

    for (const chunkId of matchingIds) {
      const candidate = candidates.get(chunkId) || {
        matchedTerms: 0,
        score: 0,
        exactMatch: false,
        specificMatch: false,
      };
      candidate.matchedTerms += 1;
      candidate.score += inverseDocumentFrequency;
      if (alternatives.some((term) => index.identityTerms.get(chunkId)?.has(term))) {
        candidate.exactMatch = true;
        candidate.score += 1.5;
        candidate.specificMatch ||= queryFrequency <= Math.max(2, index.documentCount * 0.35);
      }
      candidates.set(chunkId, candidate);
    }
  }

  return [...candidates.entries()]
    .map(([chunkId, candidate]) => ({
      chunk: corpusById.get(chunkId),
      ...candidate,
      coverage: candidate.matchedTerms / queryTerms.length,
    }))
    .filter(({ chunk, matchedTerms, specificMatch }) => {
      if (!chunk) return false;
      if (matchedTerms >= Math.min(2, queryTerms.length)) return true;
      return specificMatch && matchedTerms === 1;
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);
}
