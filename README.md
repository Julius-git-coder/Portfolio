
 
-working Project section
add eWorld live / store links when ready

## Portfolio assistant

The chatbot uses retrieval from the portfolio knowledge base and a server-side Groq
completion for general questions and follow-ups. Set `GROQ_API_KEY` in your local
`.env` file for Vite development and as a server environment variable in Vercel.
Do not use a `VITE_`-prefixed key; Vite exposes those variables to browser code.

The `/api/chat` endpoint validates request size, history, method, and origin before
forwarding a request to Groq. Chatbot knowledge is maintained in
`src/Component/ChatModal.jsx`; project descriptions, links, images, and technologies
are sourced from `src/data/projects.js`. Run `npm test` to check retrieval for key
projects, contact details, and unrelated general questions.