import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ServerEvent } from './types.js';

export class SSEManager {
  private clients: Set<FastifyReply>;
  private pingInterval: NodeJS.Timeout | null;

  constructor() {
    this.clients = new Set();
    this.pingInterval = setInterval(() => {
      this.sendKeepAlive();
    }, 15000);
  }

  public addClient(reply: FastifyReply, req: FastifyRequest): void {
    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache, no-transform');
    reply.raw.setHeader('Connection', 'keep-alive');
    reply.raw.setHeader('Access-Control-Allow-Origin', '*');
    reply.raw.flushHeaders();

    this.clients.add(reply);

    // Initial ping to confirm stream
    reply.raw.write(':connected\n\n');

    req.raw.on('close', () => {
      this.clients.delete(reply);
    });
  }

  public broadcast(event: ServerEvent): void {
    const payload = `event: message\ndata: ${JSON.stringify(event)}\n\n`;
    for (const client of this.clients) {
      try {
        client.raw.write(payload);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  private sendKeepAlive(): void {
    for (const client of this.clients) {
      try {
        client.raw.write(':ping\n\n');
      } catch {
        this.clients.delete(client);
      }
    }
  }

  public getConnectedCount(): number {
    return this.clients.size;
  }

  public shutdown(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    for (const client of this.clients) {
      try {
        client.raw.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }
}
