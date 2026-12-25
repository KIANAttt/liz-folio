export interface ExperienceItem {
  id: string;
  kind?: 'work' | 'education';
  period: string;
  role: string;
  org: string;
  location: string;
  impact: string;
  summary: string;
  highlights: string[];
  stack: string[];
  current?: boolean;
}

export interface ProfileData {
  name: string;
  handle: string;
  role: string;
  location: string;
  oneLiner: string;
  bio: string;
  metrics: { label: string; value: string }[];
  stackGroups: { label: string; items: string[] }[];
  experience: ExperienceItem[];
}

export const PROFILE: ProfileData = {
  name: 'Liz',
  handle: '@KIANAttt',
  role: 'Software Engineer · AI & Data',
  location: 'UTC+8',
  oneLiner: '聚焦 AI 应用工程化、数据分析与风控建模以及轻量效率工具开发。',
  bio: '主要使用 Python、TypeScript 与 PySpark 构建端到端原型与数据系统，关注多模态检索、机器学习可解释性（SHAP）、MCP 工具链开发，以及克制的精密工业风格 Web 界面。',
  metrics: [
    { label: 'GITHUB', value: '@KIANAttt' },
    { label: 'FOCUS', value: 'AI / DATA / UI' },
    { label: 'STACK', value: 'PY · TS · SPARK' },
    { label: 'STATUS', value: 'BUILDING' },
  ],
  stackGroups: [
    { label: 'AI & DATA', items: ['Python', 'PySpark', 'XGBoost / LightGBM', 'SHAP', 'Multimodal'] },
    { label: 'APP & TOOLING', items: ['TypeScript', 'FastAPI', 'MCP App', 'Astro 5'] },
    { label: 'WORKFLOW', items: ['Jupyter', 'Git', 'Tailwind v4', 'WebAudio'] },
  ],
  experience: [
    {
      id: 'exp-01',
      kind: 'work',
      period: '2026 — PRESENT',
      role: '软件开发工程师',
      org: 'Software Engineering',
      location: 'UTC+8',
      current: true,
      impact: '围绕业务系统开发、数据工程与 AI 工具链实践，负责模块设计与端到端交付。',
      summary: '围绕业务系统开发、数据工程与 AI 工具链实践，负责模块设计与端到端交付，注重显式状态机、可解释性与长期可维护性。',
      highlights: [
        '参与业务后端服务与数据链路研发，使用 Python / TypeScript 与 SQL / SQLite 落地可靠的数据处理、接口编排与严格类型/构建门禁实践。',
        '结合多模态视觉理解与 MCP App 协议，持续打磨面向开发效率与知识捕获的工程原型（AI Image Cloud Search、Bilibili MindPin）。',
        '主导维护个人数字档案与精密工业风格技术站点（Liz Folio），沉淀系统架构、风控建模与低延迟 Web 交互实践。',
      ],
      stack: ['Python', 'TypeScript', 'FastAPI', 'SQL / SQLite', 'MCP App', 'Astro 5'],
    },
    {
      id: 'exp-02',
      kind: 'education',
      period: '2022 — 2026',
      role: '计算机科学与技术',
      org: 'Computer Science (B.Eng.)',
      location: 'UTC+8',
      impact: '完成计算机专业核心课程训练，并落地数据风控评分卡与 AI 应用原型。',
      summary: '系统修读数据结构与算法、操作系统、计算机网络、数据库原理及机器学习课程，通过数据风控与 AI 应用原型完成端到端工程训练。',
      highlights: [
        '完成「个人信贷违约预警与信用评分卡 C/S 系统」：基于 15 万条信贷数据，以 PySpark 3.5+、SMOTE、XGBoost / LightGBM 构建 PDO 300–900 评分卡，结合 SHAP 归因与 FastAPI + 双 Tkinter 客户端实现完整闭环。',
        '完成客户流失分析预测流水线（EDA、特征工程与多模型评估），并系统整理 LLM 本地推理、Python 解释器执行模型与 Agent 上下文工程等底层技术笔记。',
        '建立从开源复现到独立工程落地的研发习惯，涵盖 Git 工作流、自动化静态检查与端到端实测验证。',
      ],
      stack: ['Computer Science', 'PySpark', 'XGBoost / LightGBM', 'SHAP', 'Python', 'Jupyter'],
    },
  ],
};
