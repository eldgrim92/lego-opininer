import fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyMultipart from '@fastify/multipart';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import QRCode from 'qrcode';

import { RoundStateManager } from './state.js';
import { SSEManager } from './sse.js';
import { GeminiEvaluator } from './gemini.js';
import { roundRoutes } from './routes/round.js';
import { submissionRoutes } from './routes/submissions.js';

dotenv.config();

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const uploadsDir = path.resolve(process.cwd(), 'uploads');
const publicDir = path.resolve(process.cwd(), 'public');

// Auto-create uploads directory
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

export function detectLanIp(): string {
  if (process.env.HOST_IP && process.env.HOST_IP.trim() !== '') {
    return process.env.HOST_IP.trim();
  }

  const interfaces = os.networkInterfaces();
  const candidates: Array<{ name: string; ip: string; isWifi: boolean }> = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    const lower = name.toLowerCase();

    // Skip loopback and virtual/container adapters
    if (
      lower.startsWith('lo') ||
      lower.startsWith('docker') ||
      lower.startsWith('veth') ||
      lower.startsWith('tailscale') ||
      lower.startsWith('utun') ||
      lower.startsWith('vmnet')
    ) {
      continue;
    }

    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const isWifi =
          lower.startsWith('en') ||
          lower.startsWith('wl') ||
          lower.includes('wi-fi') ||
          lower.includes('wlan');
        candidates.push({ name, ip: addr.address, isWifi });
      }
    }
  }

  // Prioritize active Wi-Fi adapters
  const wifiCandidate = candidates.find(c => c.isWifi);
  if (wifiCandidate) {
    return wifiCandidate.ip;
  }

  // Fallback to first non-internal IPv4
  if (candidates.length > 0) {
    return candidates[0].ip;
  }

  return '127.0.0.1';
}

export async function createServer() {
  const server = fastify({
    logger: {
      level: process.env.LOG_LEVEL || 'info'
    }
  });

  const lanIp = detectLanIp();
  const joinUrl = `http://${lanIp}:${port}/join`;

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(joinUrl, {
      margin: 2,
      width: 320,
      color: {
        dark: '#1e293b',
        light: '#ffffff'
      }
    });
  } catch (err) {
    server.log.error(err, 'Failed to generate initial QR data URL');
  }

  const stateManager = new RoundStateManager(uploadsDir);
  const sseManager = new SSEManager();
  const geminiEvaluator = new GeminiEvaluator();

  // Register Multipart support
  await server.register(fastifyMultipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB per file max
      files: 2
    }
  });

  // Serve static assets from /public
  await server.register(fastifyStatic, {
    root: publicDir,
    prefix: '/'
  });

  // Serve uploaded images from /uploads
  await server.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/uploads/',
    decorateReply: false
  });

  // SSE stream endpoint
  server.get('/api/events', async (req, reply) => {
    sseManager.addClient(reply, req);
  });

  // Register API routes
  await server.register(roundRoutes, {
    stateManager,
    sseManager,
    geminiEvaluator,
    getJoinUrl: () => joinUrl,
    getQrDataUrl: () => qrDataUrl
  });

  await server.register(submissionRoutes, {
    stateManager,
    sseManager,
    uploadsDir
  });

  // Helper redirects for root and join
  server.get('/', async (_req, reply) => {
    return reply.redirect('/host');
  });

  server.get('/host', async (_req, reply) => {
    return reply.sendFile('host/index.html');
  });

  server.get('/join', async (_req, reply) => {
    return reply.sendFile('join/index.html');
  });

  return { server, lanIp, joinUrl, stateManager, sseManager };
}

// Start standalone server when run directly
if (process.env.NODE_ENV !== 'test') {
  const { server, lanIp, joinUrl } = await createServer();
  try {
    await server.listen({ port, host });
    console.log(`\n======================================================`);
    console.log(`🚀 Lego-Opininer Host Server running!`);
    console.log(`📺 Host Screen Display : http://localhost:${port}/host`);
    console.log(`📺 LAN Host Display    : http://${lanIp}:${port}/host`);
    console.log(`📱 Mobile Players Link : ${joinUrl}`);
    console.log(`======================================================\n`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}
