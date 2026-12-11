/**
 * Web Dashboard Server for Simulation Control
 *
 * Provides HTTP server with WebSocket support for real-time
 * simulation monitoring, venue visualization, and scenario control.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Dashboard Server Configuration
 * @typedef {Object} DashboardConfig
 * @property {number} port - HTTP server port (default 3200)
 * @property {string} host - Bind address (default 'localhost')
 * @property {string} assetsDir - Static assets directory
 * @property {boolean} enableWebSocket - Enable WebSocket (default true)
 */

/**
 * Web Dashboard Server
 */
export class DashboardServer {
  constructor(config = {}) {
    this.port = config.port || 3200;
    this.host = config.host || 'localhost';
    this.assetsDir = config.assetsDir || path.join(__dirname, '../fixtures/web');
    this.enableWebSocket = config.enableWebSocket !== false;

    this.server = null;
    this.clients = new Set();
    this.simulationState = {
      status: 'idle', // idle, running, paused, stopped
      currentVenue: null,
      currentScenario: null,
      progress: 0, // 0-100
      events: [],
      timestamp: 0,
      cameras: [],
      microphones: [],
    };
  }

  /**
   * Start the dashboard server
   * @returns {Promise<void>}
   */
  async start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this._handleRequest(req, res);
      });

      // Upgrade connection for WebSocket
      this.server.on('upgrade', (req, socket, head) => {
        if (req.url === '/ws') {
          this._handleWebSocket(req, socket, head);
        } else {
          socket.destroy();
        }
      });

      this.server.on('error', reject);
      this.server.listen(this.port, this.host, () => {
        resolve();
      });
    });
  }

  /**
   * Stop the dashboard server
   * @returns {Promise<void>}
   */
  async stop() {
    return new Promise((resolve, reject) => {
      if (!this.server) {
        resolve();
        return;
      }

      // Close all client connections
      for (const client of this.clients) {
        client.close();
      }
      this.clients.clear();

      this.server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  /**
   * Handle HTTP requests
   * @private
   */
  _handleRequest(req, res) {
    // Health check endpoint
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', timestamp: Date.now() }));
      return;
    }

    // API endpoints
    if (req.url === '/api/state') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(this.simulationState));
      return;
    }

    if (req.url.startsWith('/api/') && req.method === 'POST') {
      this._handleAPIPost(req, res);
      return;
    }

    // Serve static files
    this._serveStatic(req, res);
  }

  /**
   * Handle API POST requests
   * @private
   */
  _handleAPIPost(req, res) {
    let body = '';

    req.on('data', (chunk) => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const url = req.url;

        if (url === '/api/scenario/play') {
          this.simulationState.status = 'running';
          this.simulationState.timestamp = Date.now();
          this._broadcastState();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } else if (url === '/api/scenario/pause') {
          this.simulationState.status = 'paused';
          this._broadcastState();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } else if (url === '/api/scenario/stop') {
          this.simulationState.status = 'idle';
          this.simulationState.progress = 0;
          this._broadcastState();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } else if (url === '/api/scenario/load') {
          this.simulationState.currentScenario = data.scenario;
          this.simulationState.currentVenue = data.venue;
          this.simulationState.cameras = data.cameras || [];
          this.simulationState.microphones = data.microphones || [];
          this._broadcastState();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Endpoint not found' }));
        }
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
  }

  /**
   * Serve static files
   * @private
   */
  _serveStatic(req, res) {
    let filePath = path.join(this.assetsDir, req.url === '/' ? 'index.html' : req.url);

    // Prevent directory traversal
    if (!filePath.startsWith(this.assetsDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(filePath);
      const contentType = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
      }[ext] || 'application/octet-stream';

      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    });
  }

  /**
   * Handle WebSocket upgrade
   * @private
   */
  _handleWebSocket(req, socket, head) {
    // Simple WebSocket handshake (not using external library)
    const key = req.headers['sec-websocket-key'];
    const crypto = require('crypto');
    const hash = crypto
      .createHash('sha1')
      .update(key + '258EAFA5-E8-47-D5-9C-4F-D9-5A-7E-5D-C9-C0-7E-5D-9C-4F')
      .digest('base64');

    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${hash}`,
      '',
      '',
    ].join('\r\n');

    socket.write(headers);

    const client = { socket, isAlive: true };
    this.clients.add(client);

    socket.on('message', (data) => {
      this._handleWebSocketMessage(client, data);
    });

    socket.on('close', () => {
      this.clients.delete(client);
    });

    socket.on('error', (err) => {
      console.error('WebSocket error:', err);
      this.clients.delete(client);
    });

    // Send initial state
    this._sendToClient(client, {
      type: 'state',
      data: this.simulationState,
    });
  }

  /**
   * Handle WebSocket message
   * @private
   */
  _handleWebSocketMessage(client, data) {
    try {
      const frame = this._parseWebSocketFrame(data);
      if (!frame) return;

      const message = JSON.parse(frame.payload.toString());
      // Process message types as needed
      if (message.type === 'ping') {
        this._sendToClient(client, { type: 'pong' });
      }
    } catch (err) {
      console.error('WebSocket message error:', err);
    }
  }

  /**
   * Parse WebSocket frame
   * @private
   */
  _parseWebSocketFrame(data) {
    if (data.length < 2) return null;

    const firstByte = data[0];
    const secondByte = data[1];

    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    let payloadLength = secondByte & 0x7f;

    let offset = 2;

    if (payloadLength === 126) {
      payloadLength = data.readUInt16BE(offset);
      offset += 2;
    } else if (payloadLength === 127) {
      payloadLength = Number(data.readBigUInt64BE(offset));
      offset += 8;
    }

    let maskingKey = null;
    if (masked) {
      maskingKey = data.slice(offset, offset + 4);
      offset += 4;
    }

    const payload = data.slice(offset, offset + payloadLength);

    if (masked && maskingKey) {
      for (let i = 0; i < payload.length; i++) {
        payload[i] ^= maskingKey[i % 4];
      }
    }

    return { fin, opcode, payload };
  }

  /**
   * Send message to WebSocket client
   * @private
   */
  _sendToClient(client, message) {
    const payload = JSON.stringify(message);
    const payloadBuffer = Buffer.from(payload);

    const frame = Buffer.alloc(payload.length + 10);
    frame[0] = 0x81; // FIN + Text opcode
    frame[1] = payloadBuffer.length; // No masking (server->client)

    payloadBuffer.copy(frame, 2);

    try {
      client.socket.write(frame.slice(0, 2 + payloadBuffer.length));
    } catch (err) {
      console.error('Failed to send to client:', err);
    }
  }

  /**
   * Broadcast state to all connected clients
   * @private
   */
  _broadcastState() {
    const message = {
      type: 'state',
      data: this.simulationState,
    };

    for (const client of this.clients) {
      this._sendToClient(client, message);
    }
  }

  /**
   * Update simulation state
   */
  updateState(updates) {
    Object.assign(this.simulationState, updates);
    this._broadcastState();
  }

  /**
   * Add event to simulation
   */
  addEvent(event) {
    this.simulationState.events.push(event);
    this._broadcastState();
  }

  /**
   * Update progress
   */
  setProgress(percent) {
    this.simulationState.progress = Math.min(100, Math.max(0, percent));
    this._broadcastState();
  }

  /**
   * Get current state
   */
  getState() {
    return { ...this.simulationState };
  }
}

export default DashboardServer;
