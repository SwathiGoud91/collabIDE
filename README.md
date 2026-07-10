# CollabIDE - Real-Time Collaborative Workspace

CollabIDE is a full-stack, real-time collaborative canvas and workspace designed for modern development teams. It features fluid multi-user synchronization, a secure authentication layer, an intelligent AI copilot, and a highly resilient, self-healing database architecture.

🚀 **Live Demo:** [https://collabide-d2z6.onrender.com](https://collabide-d2z6.onrender.com)

---

## 🌟 Key Features

* **Real-Time Collaboration:** Powered by WebSockets to ensure instantaneous state synchronization across all connected clients (drawings, elements, code blocks, and canvas adjustments).
* **Intelligent AI Copilot:** Native integration with the Gemini API providing real-time code explanations, inline refactoring, and contextual optimizations directly within the canvas layout.
* **Secure Authentication:** Integrated with Firebase Authentication supporting Google OAuth popups with customized, secure domain whitelisting.
* **Self-Healing Database Engine:** Highly resilient architecture that features a transparent, in-memory SQL emulator. If the cloud database is disconnected, the server seamlessly falls back to the emulator to ensure 100% application uptime without service interruptions.

---

## 🛠️ Tech Stack & Tools Used

### Frontend
* **Vite + React:** Fast, optimized frontend build system and modern component architecture.
* **TypeScript:** Type-safe application development ensuring runtime stability.
* **Tailwind CSS:** Responsive, utility-first styling for a polished user workspace interface.

### Backend & Real-Time Layer
* **Node.js & Express:** Lightweight, high-performance full-stack server setup.
* **WebSockets (`socket.io`):** Low-latency, bidirectional communication framework handling state sync.

### Database & ORM
* **Neon PostgreSQL:** Serverless, scalable cloud-hosted relational database.
* **Drizzle ORM:** Modern, type-safe Object Relational Mapper utilized for schema definitions and efficient queries.

### Cloud APIs & Hosting
* **Google AI Studio (Gemini API):** Orchestrates the AI Copilot backend logic for processing code queries.
* **Firebase SDK:** Secure client-side and server-side authentication flows.
* **Render:** Automated cloud infrastructure hosting the live production application.

---

## ⚙️ Environment Variables Configuration

To run this project locally or configure a new deployment pipeline, set up the following environment variables in your environment block or `.env` file:
```env
# Server Configuration
PORT=10000
NODE_ENV=production
JWT_SECRET=your_jwt_signing_key

# Database Connection (Leave blank to use the In-Memory Fallback Emulator)
DATABASE_URL=postgresql://neondb_owner:...

# AI Copilot Integration
GEMINI_API_KEY=AIzaSy...
```
---

## 🚀 Local Development Setup

1. **Clone the repository:**
```bash
git clone [https://github.com/SwathiGoud91/CollabIDE.git](https://github.com/SwathiGoud91/CollabIDE.git)
cd CollabIDE
```
2.Install dependencies:
```Bash
npm install
```
3.Deploy the Database Schema (Drizzle Push):
```Bash
npx drizzle-kit push
```
4.Start the development server:
```Bash
npm run dev
```
🛡️ Architecture & Resilience

CollabIDE is engineered for high availability. The backend system features a state-monitoring database router that automatically intercepts data layers:

Cloud Mode: If a valid DATABASE_URL is detected, Drizzle ORM writes all workspaces, users, and objects permanently to the serverless Neon PostgreSQL cloud.

Fallback Mode: If the cloud link is missing or timed out, the built-in SQL emulator handles transaction arrays completely inside safe server-side memory buffers, rendering zero application crashes.


