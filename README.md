# Kanban Board - Real-Time Collaborative Task Management

A real-time collaborative Kanban board with WebSocket synchronization, conflict resolution, and offline support.

## Features

- **Three-column Kanban board**: To Do, In Progress, Done
- **Real-time sync**: Changes propagate to all connected clients within 200ms
- **Drag-and-drop**: Move and reorder tasks with smooth interactions
- **Conflict resolution**: Handles concurrent edits without data loss
- **Offline support**: Queue operations and replay on reconnection
- **Multi-user presence**: See who's online and what they're editing
- **Optimistic UI**: Instant feedback with server reconciliation

## Tech Stack

### Backend
- Node.js + Express + TypeScript
- WebSocket (ws library) for real-time communication
- **Supabase PostgreSQL** for persistence
- Fractional indexing for O(1) ordering

### Frontend
- React 18 + TypeScript + Vite
- Tailwind CSS
- @dnd-kit for drag-and-drop
- Zustand for state management

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- Node.js 18+ installed
- A Supabase account (free tier works fine)

### Step 1: Set Up Supabase Database

1. Go to [https://supabase.com](https://supabase.com) and create a new project
2. Once created, go to **Dashboard → Settings → Database**
3. Copy the **Connection String** (it looks like):
   ```
   postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:5432/postgres
   ```
4. Go to **SQL Editor** and run the schema (copy from `backend/src/db/schema.sql`)

### Step 2: Start the Backend

```bash
cd backend

# Install dependencies
npm install

# Create .env file
cp .env.example .env

# Edit .env and add your Supabase connection string:
# DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:5432/postgres

# Start the server
npm run dev
```

Backend will start on `http://localhost:3001`

### Step 3: Start the Frontend

```bash
cd frontend

# Install dependencies
npm install

# Create .env file
cp .env.example .env

# The default VITE_WS_URL should work for local development

# Start the dev server
npm run dev
```

Frontend will start on `http://localhost:5173`

### Step 4: Open the App

Open `http://localhost:5173` in your browser. Open multiple tabs to test real-time sync!

---

## 📁 Project Structure

```
kanban-board-v2/
├── backend/
│   ├── src/
│   │   ├── db/
│   │   │   ├── config.ts          # Supabase connection
│   │   │   ├── schema.sql         # Database schema
│   │   │   └── tasks.ts           # Database operations
│   │   ├── handlers/
│   │   │   └── messageHandlers.ts # WebSocket message handling
│   │   ├── types/
│   │   │   └── index.ts           # TypeScript types
│   │   ├── utils/
│   │   │   ├── conflictResolution.ts  # Conflict resolution logic
│   │   │   └── fractionalIndexing.ts  # O(1) ordering
│   │   └── index.ts               # Server entry point
│   ├── .env.example               # Environment variables template
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── components/            # React components
│   │   ├── hooks/                 # Custom hooks (useWebSocket)
│   │   ├── store/                 # Zustand state management
│   │   ├── types/                 # TypeScript types
│   │   └── utils/                 # Utilities
│   ├── .env.example               # Environment variables template
│   ├── package.json
│   └── vite.config.ts
└── README.md
```

---

## ⚙️ Configuration

### Backend Environment Variables

Create `backend/.env`:

```env
# Supabase PostgreSQL (recommended)
DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:5432/postgres

# Server
PORT=3001
NODE_ENV=development

# CORS (allow frontend to connect)
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

### Frontend Environment Variables

Create `frontend/.env`:

```env
# Local development
VITE_WS_URL=ws://localhost:3001/ws

# For production (after deployment)
# VITE_WS_URL=wss://your-backend-domain.com/ws
```

---

## 🧪 Testing Locally

### Test 1: Basic CRUD
1. Create tasks in any column
2. Edit task titles and descriptions
3. Delete tasks

### Test 2: Drag and Drop
1. Drag tasks between columns
2. Reorder tasks within a column
3. Check that order persists after refresh

### Test 3: Real-Time Sync
1. Open `http://localhost:5173` in two browser tabs
2. Make changes in one tab
3. See changes appear in the other tab within 200ms

### Test 4: Conflict Resolution
1. Open two tabs
2. Edit the same task in both tabs simultaneously
3. See conflict notification in the losing tab

### Test 5: Offline Support
1. Open the app
2. Disconnect WiFi/disable network
3. Make some changes (they'll be queued)
4. Reconnect
5. See queued changes sync automatically

---

## 🚀 Deployment

### Deploy Backend (Railway/Render)

1. Push code to GitHub
2. Create new project on Railway or Render
3. Add environment variable: `DATABASE_URL=your_supabase_connection_string`
4. Deploy!

### Deploy Frontend (Vercel/Netlify)

1. Push frontend code to GitHub
2. Import to Vercel or Netlify
3. Set environment variable: `VITE_WS_URL=wss://your-backend-domain.com/ws`
4. Deploy!

---

## 🏗️ Architecture

### 1. Clear User Communication When Changes Lose

```typescript
interface ConflictNotification {
  type: 'conflict';
  operation: 'move' | 'edit' | 'move-edit' | 'reorder' | 'delete';
  reason: string;              // "Another user's move was applied (earlier timestamp)"
  serverState: Partial<Task>;  // What the server has
  yourChange?: Partial<Task>;  // What you tried to do
  conflictingFields?: string[]; // ["title", "description"]
}
```

### 2. Per-Field Versioning

```sql
CREATE TABLE tasks (
    version INTEGER NOT NULL DEFAULT 1,           -- Global version
    title_version INTEGER NOT NULL DEFAULT 1,     -- Per-field versions
    description_version INTEGER NOT NULL DEFAULT 1,
    status_version INTEGER NOT NULL DEFAULT 1,
    order_version INTEGER NOT NULL DEFAULT 1
);
```

### 3. Deterministic Tie-Breaking

```typescript
function deterministicTieBreaker(localTs, remoteTs, localId, remoteId): boolean {
  // Primary: Earlier timestamp wins
  if (localTs !== remoteTs) return localTs < remoteTs;
  
  // Secondary: Lexicographically smaller userId wins
  return localUserId < remoteUserId;
}
```

### 4. Offline Queue with Original Timestamps

```typescript
interface PendingOperation {
  id: string;
  message: WebSocketMessage;
  timestamp: number;
  originalTimestamp: number;  // Preserved for tie-breaking on replay
}
```

---

## 📝 Available Scripts

### Backend
```bash
cd backend
npm run dev      # Start development server with hot reload
npm run build    # Build for production
npm start        # Start production server
```

### Frontend
```bash
cd frontend
npm run dev      # Start development server (Vite)
npm run build    # Build for production
npm run preview  # Preview production build locally
```

---

## 🔧 Troubleshooting

### Database Connection Failed
```
❌ Database connection failed
```
**Solution**: Check your `DATABASE_URL` in `backend/.env`. Make sure it includes the correct password.

### WebSocket Connection Failed
```
WebSocket connection failed
```
**Solution**: 
- Make sure backend is running on port 3001
- Check `VITE_WS_URL` in `frontend/.env` matches your backend URL
- Check CORS settings in backend

### Changes Not Syncing
**Solution**: 
- Check browser console for errors
- Verify WebSocket connection is established (look for "WebSocket connected" in console)
- Check that both tabs are using the same backend URL

---

## 📄 License

MIT
