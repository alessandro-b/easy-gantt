# Easy Gantt

A small, fast project-planning app with Gantt charts, built with React, TypeScript, Vite and Firebase.

## Features

- **Gantt chart** with WBS hierarchy, dependencies (FS/SS/FF/SF with lag), auto-scheduling, milestones and progress tracking
- **Kanban and task list views** alongside the timeline
- **Multi-tenant organizations** with role-based access (owner / editor / viewer) and email invites
- **Clients, projects and people** management with per-person weekly capacity and off-days
- **Reports** and PDF export
- **AI assistant** (Gemini via Firebase AI Logic) that can create and modify projects, tasks and dependencies from natural language
- **Offline-friendly**: Firestore persistent local cache, pending writes survive page reloads
- Timemator CSV import

## Getting started

Requirements: Node.js 20+.

```bash
npm install
npm run dev
```

Without Firebase configured the app runs in local-only mode (data stays in your browser). To enable auth, sync and the AI assistant, create a Firebase project and configure it:

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com) and add a **Web app**.
2. Enable **Authentication** (Email/Password and/or Google), **Cloud Firestore**, and optionally **Firebase AI Logic** for the AI assistant.
3. Copy `.env.example` to `.env` and fill in the `VITE_FIREBASE_*` values from your web app's config.
4. Deploy the Firestore security rules:

   ```bash
   firebase deploy --only firestore:rules
   ```

> Note: the `VITE_FIREBASE_*` values are Firebase **web app config**, not secrets — they end up in the client bundle by design. Access control is enforced by [firestore.rules](firestore.rules).

## Scripts

| Command           | Description                       |
| ----------------- | --------------------------------- |
| `npm run dev`     | Start the Vite dev server         |
| `npm run build`   | Type-check and build for production |
| `npm run preview` | Preview the production build      |
| `npm run lint`    | Run ESLint                        |

## Deploying

The app is a static SPA. To deploy on Firebase Hosting:

```bash
npm run build
firebase deploy
```

## License

[MIT](LICENSE)
