import React from "react";
import { useNavigate } from "react-router-dom";
import { usePortfolioContent } from "../api/portfolioContent";
import { defaultSkills } from "../data/skills";
import { motion } from "framer-motion";
import {
  Code2,
  Terminal,
  Wrench,
  ExternalLink,
  CheckCircle2,
  Cpu,
  Cloud,
  Database,
  Smartphone,
  Layout,
  GitBranch,
  Rocket,
  ChevronRight
} from "lucide-react";

const Skills = () => {
  const navigate = useNavigate();
  // Complete skills data
  const allSkills = defaultSkills;

  const categories = [
    {
      id: "frontend",
      name: "Frontend Development",
      icon: <Layout className="w-6 h-6" />,
      skills: ["React", "Next.js", "JavaScript", "TypeScript", "HTML", "CSS", "Tailwind CSS", "Material-UI", "React Native", "Expo Go", "Flutter", "Dart", "Vercel"],
      gradient: "from-blue-600 to-cyan-500"
    },
    {
      id: "backend",
      name: "Backend & Systems",
      icon: <Database className="w-6 h-6" />,
      skills: ["Node.js", "Express.js", "MongoDB", "Firebase", "Python", "Redis", "GitLab & Sentry", "NoSQL", "MySQL", "PHP", "SQLite", "Laravel"],
      gradient: "from-purple-600 to-indigo-500"
    },
    {
      id: "ai",
      name: "AI & Machine Learning",
      icon: <Cpu className="w-6 h-6" />,
      skills: ["Python", "LangChain", "ChromaDB", "Ollama", "Flask"],
      gradient: "from-blue-700 to-indigo-600"
    },
    {
      id: "devops",
      name: "Tools, Testing & Deployment",
      icon: <Cloud className="w-6 h-6" />,
      skills: ["GitHub Actions", "GitLab", "Sentry", "Playwright", "Jest", "Docker", "Coolify", "cPanel", "Vercel", "Netlify"],
      gradient: "from-emerald-600 to-teal-500"
    }
  ];
  const managedSkills = usePortfolioContent("skills", allSkills);
  const visibleCategories = categories.map((category) => ({
    ...category,
    skills: managedSkills.filter((skill) => (
      skill.category === category.id || category.skills.includes(skill.name)
    )),
  }));
  const categorizedSkillNames = new Set(visibleCategories.flatMap((category) => (
    category.skills.map((skill) => skill.name)
  )));
  const uncategorizedSkills = managedSkills.filter((skill) => !categorizedSkillNames.has(skill.name));
  const skillStats = usePortfolioContent("skills-stats", [
    { label: "Technologies", value: "25+", icon: <Cpu className="w-5 h-5 text-blue-600" />, color: "blue" },
    { label: "Expert Level", value: "22+", icon: <CheckCircle2 className="w-5 h-5 text-emerald-600" />, color: "emerald" },
    { label: "Projects Built", value: "20+", icon: <Rocket className="w-5 h-5 text-purple-600" />, color: "purple" },
    { label: "Focus Areas", value: "4", icon: <Layout className="w-5 h-5 text-amber-600" />, color: "amber" },
  ]);
  if (uncategorizedSkills.length > 0) {
    visibleCategories.push({
      id: "other",
      name: "Other Skills",
      icon: <Code2 className="w-6 h-6" />,
      skills: uncategorizedSkills,
      gradient: "from-slate-600 to-gray-500",
    });
  }

  const getLevelColor = (level) => {
    switch (level) {
      case "Expert": return "text-emerald-600 bg-emerald-50 border-emerald-100";
      case "Advanced": return "text-blue-600 bg-blue-50 border-blue-100";
      case "Intermediate": return "text-amber-600 bg-amber-50 border-amber-100";
      default: return "text-gray-600 bg-gray-50 border-gray-100";
    }
  };

  return (
    <div className="min-h-screen bg-[#fcfcfd] py-16 sm:py-20 lg:py-28">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Section */}
        <div className="text-center mb-12 sm:mb-16 lg:mb-20">
          <div className="inline-block">
            <span className="text-blue-600 font-bold text-sm uppercase tracking-[0.2em] mb-3 block">Technical Arsenal</span>
            <h1 className="text-4xl sm:text-5xl lg:text-7xl font-black text-gray-900 mb-6 tracking-tight">
              Mastered <span className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 bg-clip-text text-transparent">Tech Stack</span>
            </h1>
            <div className="h-1.5 w-32 bg-gradient-to-r from-blue-600 to-purple-600 mx-auto rounded-full"></div>
          </div>
          <p className="text-gray-600 text-xl max-w-2xl mx-auto mt-8 font-semibold leading-relaxed">
            A comprehensive landscape of my technical capabilities, ranging from high-performance frontend engineering to robust backend architecture.
          </p>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-20 lg:mb-32">
          {skillStats.map((stat, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.1 }}
              className="bg-white p-8 rounded-[2rem] border border-gray-100 shadow-sm hover:shadow-xl transition-all duration-300 text-center group"
            >
              <div className="inline-flex p-3 bg-gray-50 rounded-2xl mb-4 group-hover:scale-110 transition-transform duration-300">
                {stat.icon}
              </div>
              <div className="text-3xl font-black text-gray-900 mb-1 tracking-tighter">{stat.value}</div>
              <div className="text-gray-500 text-xs font-bold uppercase tracking-widest">{stat.label}</div>
            </motion.div>
          ))}
        </div>

        {/* Categorized Skills */}
        <div className="space-y-24 lg:space-y-32">
          {visibleCategories.map((category) => (
            <motion.div
              key={category.id}
              initial={{ opacity: 0, y: 50 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
              className="relative"
            >
              <div className="flex items-center gap-6 mb-12">
                <div className={`p-4 rounded-2xl bg-gradient-to-br ${category.gradient} text-white shadow-lg shadow-blue-500/10`}>
                  {category.icon}
                </div>
                <div>
                  <h2 className="text-3xl font-black text-gray-900 tracking-tight">{category.name}</h2>
                  <p className="text-gray-500 font-semibold">{category.skills.length} Advanced Tools</p>
                </div>
                <div className="h-px bg-gray-100 flex-1 hidden md:block"></div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {category.skills
                  .map((skill, index) => (
                    <motion.div
                      key={skill.name}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: index * 0.1 }}
                      className="group relative bg-white rounded-[2.5rem] p-8 border border-gray-100 shadow-sm hover:shadow-2xl transition-all duration-500 hover:-translate-y-2 overflow-hidden"
                    >
                      <div className="absolute top-0 right-0 -m-4 w-24 h-24 bg-gray-50 rounded-full opacity-50 transition-all duration-500 group-hover:scale-150 group-hover:bg-blue-50"></div>

                      <div className="relative flex items-center justify-between mb-8">
                        <div className="flex items-center gap-4">
                          <div className="w-14 h-14 bg-white rounded-2xl shadow-inner border border-gray-50 flex items-center justify-center p-3 group-hover:shadow-blue-500/20 transition-all duration-300">
                            <img src={skill.icon} alt={skill.name} width="56" height="56" className="w-full h-full object-contain" />
                          </div>
                          <div>
                            <h3 className="text-xl font-bold text-gray-900 group-hover:text-blue-600 transition-colors duration-300">{skill.name}</h3>
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border mt-1 ${getLevelColor(skill.level)}`}>
                              {skill.level}
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="relative text-gray-500 text-sm font-semibold leading-relaxed mb-8 min-h-[40px]">
                        {skill.description}
                      </p>

                      <div className="relative space-y-4 pt-6 border-t border-gray-50">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-gray-400 font-bold uppercase tracking-widest">Experience</span>
                          <span className="text-gray-900 font-black">{skill.experience}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {skill.projects.map((proj, i) => (
                            <span key={i} className="text-[10px] bg-gray-50 text-gray-500 px-2.5 py-1 rounded-lg font-bold">
                              {proj}
                            </span>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  ))}
              </div>
            </motion.div>
          ))}
        </div>

        {/* Dynamic CTA */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
          className="mt-24 lg:mt-32 relative group"
        >
          <div className="absolute -inset-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 rounded-[3rem] blur opacity-10 group-hover:opacity-20 transition duration-1000"></div>
          <div className="relative bg-gray-900 rounded-[3rem] p-12 lg:p-20 text-white overflow-hidden text-center">
            <div className="absolute top-0 left-0 -m-20 w-80 h-80 bg-blue-600 rounded-full blur-[120px] opacity-20"></div>
            <div className="absolute bottom-0 right-0 -m-20 w-80 h-80 bg-purple-600 rounded-full blur-[120px] opacity-20"></div>

            <h2 className="relative text-3xl sm:text-4xl lg:text-5xl font-black mb-6 tracking-tight">Need a Customized Solution?</h2>
            <p className="relative text-gray-400 text-lg sm:text-xl max-w-2xl mx-auto mb-12 font-semibold">
              Leveraging this stack to bring high-performance applications to life. Your vision, my expertise, extraordinary results.
            </p>

            <div className="relative flex flex-col sm:flex-row gap-6 justify-center">
              <button
                onClick={() => navigate("/projects")}
                className="group relative inline-flex items-center justify-center gap-3 px-10 py-5 bg-white text-gray-900 rounded-2xl font-black transition-all duration-300 hover:scale-[1.05] active:scale-95 shadow-xl whitespace-nowrap"
              >
                <span>View My Portfolio</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
              <button
                onClick={() => navigate("/contact")}
                className="group relative inline-flex items-center justify-center gap-3 px-10 py-5 bg-white/10 text-white rounded-2xl font-black border border-white/20 transition-all duration-300 hover:bg-white/20 active:scale-95 whitespace-nowrap"
              >
                <span>Consultation</span>
                <Terminal className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default Skills;