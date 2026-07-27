<div align="center">

# ⏱️ Minutes

### The AI-Powered, Browser-Based Cloud IDE for Web & Android

Build, edit, and run full-stack Web and Android applications — entirely from your browser.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Convex](https://img.shields.io/badge/Convex-Realtime%20DB-orange)](https://www.convex.dev/)
[![Inngest](https://img.shields.io/badge/Inngest-Agent%20Orchestration-purple)](https://www.inngest.com/)
[![Docker](https://img.shields.io/badge/Docker-Android%20Runtime-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](#-license)

</div>

---

## 📖 Overview

**Minutes** is a next-generation cloud IDE that brings the full software development lifecycle — writing code, running builds, testing on emulators, and debugging real devices — into a single browser tab. Powered by AI agents, in-browser runtimes, and a dedicated Android build service, Minutes lets developers go from idea to running app without ever touching a local toolchain.

- 💻 **Web apps** run instantly via an in-browser Node.js runtime
- 📱 **Android apps** build and run on remote, streamed emulators — or real hardware over WebUSB
- 🤖 **AI agents** scaffold code, fix build errors, and pull in live web context
- ⚡ **Real-time sync** keeps files, conversations, and build/device state always up to date

---

## 🏗️ Architecture & Tech Stack

### 1. Frontend & Editor
| Component | Technology |
|---|---|
| Framework | **Next.js 16** (App Router), **React 19**, **Tailwind CSS v4** |
| Code Editor | **CodeMirror 6** — syntax highlighting for HTML, JS, JSON, Python, Java, Markdown, plus a custom minimap & indentation toolkit |
| UI & Components | **Radix UI / Base UI**, **Motion**, **Lucide** icons, **Xterm.js** (terminal emulation), **Allotment / React Resizable Panels** |
| Auth | **Clerk** (`@clerk/nextjs`) |

### 2. Backend & Data Layer
| Component | Technology |
|---|---|
| Database & Realtime | **Convex** — real-time sync for projects, files, conversations, AI messages, builds, emulators, and device logs |
| Background Processing & Agents | **Inngest** + `@inngest/agent-kit` — orchestrates long-running tasks and AI agent execution workflows |

### 3. AI Capabilities
| Component | Technology |
|---|---|
| AI Providers | **Vercel AI SDK** (`@ai-sdk/google`, `@ai-sdk/groq`) |
| Web Scraping / Context | **Firecrawl** (`@mendable/firecrawl-js`) — ingests live web content into conversations |
| Build Diagnostics | Automated Android build-error analysis with AI-suggested fixes |

### 4. Execution & Runtimes
| Component | Technology |
|---|---|
| Web Runtime | `@webcontainer/api` — runs Node.js & browser environments directly in-browser |
| Android Service | `services/android-runtime` — Dockerized microservice for remote emulator sessions, streamed over WebSockets, handling APK/AAB build pipelines |
| Physical Device Access | `@yume-chan/adb` — WebUSB/WebADB support to connect and inspect real Android hardware from the web app |

---

## 📂 Directory Structure

```
minutes/
├── convex/                   # Backend schemas, queries, mutations, and actions
├── services/
│   └── android-runtime/      # Dockerized service for Android build runner & emulator backend
├── src/
│   ├── app/                  # Next.js App Router pages and layout
│   ├── components/           # Reusable UI components
│   ├── features/             # Feature modules (auth, conversations, editor, preview, projects)
│   ├── hooks/                # React hooks
│   ├── inngest/              # Inngest background functions and AI agent handlers
│   └── lib/                  # Shared utility functions and client configs
└── public/                   # Static assets
```

---

## ✨ Highlights

- 🧠 **Agentic AI workflows** — long-running code generation, refactors, and error-fixing handled by orchestrated agents rather than single-shot prompts
- 🔄 **Real-time everything** — file edits, chat messages, build logs, and emulator/device state sync live across the stack via Convex
- 🌐 **Zero local setup** — no Node, no Android Studio, no emulator install; everything runs remotely or in-browser
- 🔍 **Context-aware AI** — Firecrawl lets the AI pull in relevant documentation or web pages mid-conversation
- 📲 **Real device debugging** — plug in an Android phone over USB and inspect it directly from the browser

---

## 🚀 Getting Started

```bash
# Clone the repository
git clone https://github.com/<your-org>/minutes.git
cd minutes

# Install dependencies
npm install

# Configure environment variables
cp .env.example .env.local

# Start the Convex backend
npx convex dev

# Start the development server
npm run dev
```

The app will be available at **http://localhost:3000**.

> For Android builds, make sure the `services/android-runtime` Docker service is running — see its own README for setup instructions.

---

## 🛠️ Tech Stack at a Glance

`Next.js` · `React` · `TypeScript` · `Tailwind CSS` · `CodeMirror 6` · `Convex` · `Inngest` · `Clerk` · `Vercel AI SDK` · `Firecrawl` · `WebContainers` · `Docker` · `WebADB`

---



---

<div align="center">
Built with ⏱️ by <strong>Chetan Sonawane</strong>
</div>
