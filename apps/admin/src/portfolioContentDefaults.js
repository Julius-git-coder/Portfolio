import { projects } from "../../userview/src/data/projects.js";
import { eWorldExperience } from "../../userview/src/data/eWorld.js";
import { sonturkExperience } from "../../userview/src/data/sonturk.js";
import { geeksflowExperience } from "../../userview/src/data/geeksflow.js";
import { ggtPrintExperience } from "../../userview/src/data/ggt-print.js";
import { churchExperience } from "../../userview/src/data/church.js";
import { rorepExperience } from "../../userview/src/data/rorep.js";
import { ragLangchainExperience } from "../../userview/src/data/rag-langchain.js";
import { defaultSkills } from "../../userview/src/data/skills.js";

const slugify = (text) => text
  .toLowerCase()
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const experienceItems = [
  {
    year: "May 2026 - Present",
    title: "Full stack Software Engineer",
    company: "GEEKS Global Tech Solutions, Accra, Ghana",
    description: "Architecting scalable full-stack web and mobile solutions across healthcare, e-commerce, and fintech. Designing issue reporting and project review modules, building team and project management platforms, and improving operational efficiency by 80%. Troubleshoot technical issues across the stack and deliver production-ready work through agile collaboration and GitHub Actions CI/CD.",
    gradient: "from-sky-600 to-cyan-600",
    skills: ["React Native", "Flutter", "Next.js", "Laravel", "Node.js", "AWS", "PostgreSQL", "Postgres", "MySQL", "SQL", "JavaScript", "Firebase", "React", "TypeScript", "Tailwind", "CI/CD", "System Architecture", "REST API Design", "Coolify", "cPanel", "PHP"],
  },
  {
    year: "September 2024 - November 2026",
    title: "Software Engineer (Full Stack)",
    company: "Codetrain Africa, Accra, Ghana",
    description: "Training and building production-focused web and mobile applications using the MERN stack, React, React Native, Next.js, Laravel, Python, and AI/ML technologies. Developing scalable solutions through Firebase, secure backend architecture, testing, CI/CD, and practical project delivery.",
    gradient: "from-purple-600 to-pink-600",
    skills: ["MERN Stack", "Firebase", "Tailwind CSS", "GitLab", "Sentry", "Scalable Solutions", "Collaboration", "Python", "LangChain", "ChromaDB", "Ollama", "Flask", "RAG", "LLM", "AI", "Machine Learning"],
  },
  {
    year: "September 2025 - September 2026",
    title: "Junior Web Developer",
    company: "Jnard IT Consultancy, Accra, Ghana",
    description: "Building responsive front-end interfaces with React and Tailwind CSS, focusing on user experience and performance optimization. Contributing to backend APIs using Node.js and deploying projects on Netlify. Using Git, GitLab, and Sentry alongside the team where projects require them.",
    gradient: "from-blue-600 to-indigo-600",
    skills: ["React", "JavaScript", "Tailwind CSS", "Node.js", "Express.js", "MongoDB", "Firebase", "Git", "GitLab", "Sentry", "Netlify", "UI/UX"],
  },
  eWorldExperience,
  sonturkExperience,
  churchExperience,
  rorepExperience,
  geeksflowExperience,
  ggtPrintExperience,
  ragLangchainExperience,
].map((item) => {
  const content = { ...item };
  delete content.icon;
  return content;
});

const skillCategoryNames = {
  frontend: ["React", "Next.js", "JavaScript", "TypeScript", "HTML", "CSS", "Tailwind CSS", "Material-UI", "React Native", "Expo Go", "Flutter", "Dart", "Vercel"],
  backend: ["Node.js", "Express.js", "MongoDB", "Firebase", "Redis", "GitLab & Sentry", "NoSQL", "MySQL", "PHP", "SQLite", "Laravel"],
  ai: ["Python", "LangChain", "ChromaDB", "Ollama", "Flask"],
};

const defaultContentBySection = {
  projects: projects.map(({ title, ...content }) => ({ title, ...content })),
  experience: experienceItems,
  skills: defaultSkills.map((skill) => ({
    ...skill,
    category: Object.entries(skillCategoryNames).find(([, names]) => names.includes(skill.name))?.[0] || "devops",
  })),
  "about-profile": [
    { label: "Name", value: "Julius Dagana" },
    { label: "Location", value: "Accra, Ghana" },
    { label: "Experience", value: "2+ Years" },
    { label: "Specialization", value: "Full-Stack & AI Engineering" },
    { label: "Education", value: "Software Engineering/AI" },
    { label: "Institute", value: "Codetrain Africa" },
    { label: "Languages", value: "English, Local Languages" },
  ],
  "about-journey": [
    { year: "2025", title: "AI and Cybersecurity Growth", description: "Earned the AICE artificial intelligence certification from ALX Africa and continued focused study in cybersecurity, secure application architecture, and responsible AI." },
    { year: "2025", title: "AI Engineering RAG & LLM Systems", description: "Built an offline AI Website Auditor with LangChain RAG pipelines, ChromaDB vector store (12K+ vectors), Ollama local LLM inference, and Flask backend combining rule-based analysis with retrieval-augmented intelligence." },
    { year: "2024", title: "Full-Stack Software Engineer Journey", description: "Started focusing on full-stack development, mastering React, Node.js, and modern web technologies—including GitLab workflows and Sentry for monitoring shipped features." },
    { year: "2024", title: "Web Development Foundation", description: "Built a solid foundation in HTML, CSS, JavaScript, and began exploring frontend frameworks." },
    { year: "2023", title: "Programming Discovery", description: "Discovered a passion for programming and started learning the fundamentals of software engineering." },
  ],
  "about-values": [
    { title: "Innovation", description: "Always seeking creative solutions and pushing boundaries in web development", gradient: "from-amber-500 to-orange-500" },
    { title: "Quality", description: "Committed to writing clean, maintainable code and delivering excellence", gradient: "from-blue-500 to-indigo-500" },
    { title: "Collaboration", description: "Believing in the power of teamwork and effective communication", gradient: "from-purple-500 to-pink-500" },
    { title: "Growth", description: "Embracing continuous learning and personal development", gradient: "from-emerald-500 to-teal-500" },
  ],
  "about-interests": [
    { title: "Coding", description: "Building innovative web applications and exploring new technologies", color: "blue" },
    { title: "Design", description: "Creating beautiful and intuitive user interfaces", color: "purple" },
    { title: "Learning", description: "Continuously expanding knowledge in tech and beyond", color: "emerald" },
    { title: "Technology", description: "Following latest trends in web development and AI", color: "indigo" },
    { title: "Music", description: "Enjoying various genres and discovering new artists", color: "pink" },
    { title: "Fitness", description: "Keeping fit and maintaining a healthy lifestyle", color: "orange" },
  ],
  "contact-info": [
    { title: "Email", value: "daganajulius5@gmail.com", link: "mailto:daganajulius5@gmail.com", color: "blue" },
    { title: "Phone", value: "+233 55 328 0522", link: "tel:+233553280522", color: "emerald" },
    { title: "Location", value: "Accra, Ghana", link: "", color: "purple" },
  ],
  "social-links": [
    { name: "LinkedIn", url: "https://www.linkedin.com/in/dagana-julius-7b2685364", gradient: "from-blue-600 to-blue-400" },
    { name: "GitHub", url: "https://github.com/Julius-git-coder", gradient: "from-gray-900 to-gray-700" },
    { name: "WhatsApp", url: "https://wa.me/+233553280522", gradient: "from-green-600 to-green-400" },
  ],
  home: [{
    eyebrow: "Available for Projects",
    name: "Julius Dagana",
    title: "an Architect of Code.",
    description: "Architecting full-stack platforms and production-grade RAG pipelines with locally-hosted, fine-tuned LLMs.",
    primaryAction: "Capture Full-Stack CV",
    secondaryAction: "Initiate Connection",
  }],
  "home-stats": [
    { value: "10+", label: "Satisfied Clients", gradient: "from-blue-600 to-blue-400" },
    { value: "20+", label: "Projects Completed", gradient: "from-purple-600 to-purple-400" },
    { value: "200k+", label: "Lines of Code", gradient: "from-emerald-600 to-emerald-400" },
    { value: "2+", label: "Year Experience", gradient: "from-amber-600 to-amber-400" },
  ],
  "about-stats": [
    { value: "7+", label: "Strong Projects Launched", color: "text-blue-400" },
    { value: "20+", label: "Mastered Technologies", color: "text-purple-400" },
    { value: "24/7", label: "Agile Learning", color: "text-amber-400" },
    { value: "∞", label: "Cups of Passion", color: "text-pink-400" },
  ],
  "skills-stats": [
    { label: "Technologies", value: "25+", color: "blue" },
    { label: "Expert Level", value: "22+", color: "emerald" },
    { label: "Projects Built", value: "20+", color: "purple" },
    { label: "Focus Areas", value: "4", color: "amber" },
  ],
  "experience-stats": [
    { label: "Code Commits", value: "3,649+", color: "text-blue-400" },
    { label: "Projects Completed", value: "20+", color: "text-purple-400" },
    { label: "Hours of Coding", value: "18000+", color: "text-emerald-400" },
  ],
};

export function getDefaultPortfolioItems(section) {
  return (defaultContentBySection[section] || []).map((content, index) => {
    const identity = content.title || content.name || content.label || `${content.company || ""} ${content.year || ""}`;
    const slug = section === "experience"
      ? slugify(`${content.company} ${content.title} ${content.year}`)
      : section === "home" ? "home-hero" : slugify(identity);

    return { slug, content, sort_order: index * 10 };
  });
}
