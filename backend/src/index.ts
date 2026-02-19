import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import * as dotenv from 'dotenv';

import { testConnection } from './db/config';
import { handleMessage, addClient, removeClient, getClients } from './handlers/messageHandlers';
import { ClientConnection, User, WebSocketMessage } from './types';

dotenv.config();

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const PORT = process.env.PORT || 3001;

// CORS configuration
const corsOrigins = process.env.CORS_ORIGINS?.split(',') || ['http://localhost:5173', 'http://127.0.0.1:5173'];
app.use(cors({
  origin: corsOrigins,
  credentials: true
}));

app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    connections: getClients().size,
    uptime: process.uptime()
  });
});

// Get all tasks (REST API fallback)
app.get('/api/tasks', async (req, res) => {
  try {
    const { getAllTasks } = await import('./db/tasks');
    const tasks = await getAllTasks();
    res.json(tasks);
  } catch (error) {
    console.error('Error fetching tasks:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// Parse query string
import { URL } from 'url';

// WebSocket connection handler
wss.on('connection', (ws: WebSocket, req) => {
  const url = new URL(req.url || '', `http://${req.headers.host}`);
  const queryUserId = url.searchParams.get('userId');
  const queryName = url.searchParams.get('name');
  const queryColor = url.searchParams.get('color');

  // Use provided user info or fallback (though frontend should provide it)
  const userId = queryUserId || uuidv4();
  const name = queryName || `User ${userId.substring(0, 4)}`;
  const color = queryColor || '#3B82F6';

  const user: User = {
    id: userId,
    name,
    color,
    cursor: null,
    editingTaskId: null
  };

  const connectionId = uuidv4(); // Unique ID for this specific connection

  const client: ClientConnection = {
    id: connectionId,
    ws,
    userId,
    user,
    isAlive: true,
    lastPing: Date.now()
  };

  console.log(`👤 User connected: ${user.name} (${userId}) - Connection: ${connectionId}`);
  addClient(client);

  // Send user info to client (ack connection)
  ws.send(JSON.stringify({
    type: 'user:join',
    id: uuidv4(),
    timestamp: Date.now(),
    userId,
    payload: { user }
  }));

  ws.on('message', async (data: Buffer) => {
    try {
      const message: WebSocketMessage = JSON.parse(data.toString());
      client.lastPing = Date.now();
      await handleMessage(message, client);
    } catch (error) {
      console.error('Error parsing message:', error);
      ws.send(JSON.stringify({
        type: 'error',
        id: uuidv4(),
        timestamp: Date.now(),
        userId,
        payload: { code: 'PARSE_ERROR', message: 'Failed to parse message' }
      }));
    }
  });

  ws.on('pong', () => {
    client.isAlive = true;
    client.lastPing = Date.now();
  });

  ws.on('close', () => {
    console.log(`👋 Connection closed for: ${user.name} (${userId}) - Connection: ${connectionId}`);
    removeClient(connectionId);
  });

  ws.on('error', (error) => {
    console.error(`WebSocket error for connection ${connectionId}:`, error);
  });
});

// Keepalive ping interval
const PING_INTERVAL = 30000;
const pingInterval = setInterval(() => {
  getClients().forEach((client, connectionId) => {
    if (!client.isAlive) {
      console.log(`Terminating inactive connection: ${connectionId}`);
      client.ws.terminate();
      removeClient(connectionId);
      return;
    }

    client.isAlive = false;
    try {
      client.ws.ping();
    } catch (error) {
      console.error(`Error pinging client ${connectionId}:`, error);
      client.ws.terminate();
      removeClient(connectionId);
    }
  });
}, PING_INTERVAL);

wss.on('close', () => {
  clearInterval(pingInterval);
});

// Start server
async function startServer() {
  console.log('🔌 Testing database connection...');
  const dbConnected = await testConnection();

  if (!dbConnected) {
    console.error('\n❌ Failed to connect to database.');
    console.log('\n📋 To set up Supabase:');
    console.log('   1. Go to https://supabase.com and create a project');
    console.log('   2. In Dashboard → Settings → Database, copy the connection string');
    console.log('   3. Create backend/.env file with: DATABASE_URL=your_connection_string');
    console.log('\n🛑 Server not starting due to database connection failure.\n');
    process.exit(1);
  }

  server.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📡 WebSocket endpoint: ws://localhost:${PORT}/ws`);
    console.log(`🏥 Health check: http://localhost:${PORT}/health\n`);
  });
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  clearInterval(pingInterval);
  wss.close(() => {
    console.log('WebSocket server closed');
    server.close(() => {
      console.log('HTTP server closed');
      process.exit(0);
    });
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  clearInterval(pingInterval);
  wss.close(() => {
    console.log('WebSocket server closed');
    server.close(() => {
      console.log('HTTP server closed');
      process.exit(0);
    });
  });
});

startServer().catch(console.error);
