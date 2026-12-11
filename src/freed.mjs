/**
 * FreeD PTZ (Pan-Tilt-Zoom) tracking data replay.
 *
 * Sends simulated camera tracking packets via UDP in FreeD D1 format.
 * FreeD is the standard for IP-based camera tracking data in live production.
 *
 * FreeD D1 Format: 29-byte packets with:
 * - Pan angle (degrees, -180 to 180)
 * - Tilt angle (degrees, -180 to 180)
 * - Roll angle (degrees)
 * - X, Y, Z position (mm)
 * - Zoom position (0-16777215)
 * - Focus position (0-16777215)
 */
import dgram from 'node:dgram';
import fs from 'node:fs/promises';

export const FREED_MESSAGE_TYPE_D1 = 0xd1;
export const FREED_PACKET_LENGTH = 29;

/**
 * Calculate 24-bit signed integer (big-endian).
 */
function writeInt24BE(value) {
  const v = Math.round(value) & 0xffffff;
  return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
}

/**
 * Calculate 24-bit unsigned integer (big-endian).
 */
function writeUInt24BE(value) {
  const v = Math.max(0, Math.round(value)) & 0xffffff;
  return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
}

/**
 * Encode a FreeD D1 29-byte packet.
 *
 * @param {object} data
 * @param {number} data.camId       Camera ID (0-255)
 * @param {number} [data.panDeg]    Pan angle in degrees (-180 to 180)
 * @param {number} [data.tiltDeg]   Tilt angle in degrees (-180 to 180)
 * @param {number} [data.rollDeg]   Roll angle in degrees
 * @param {number} [data.xMm]       X coordinate in mm
 * @param {number} [data.yMm]       Y coordinate in mm
 * @param {number} [data.zMm]       Z coordinate in mm
 * @param {number} [data.zoom]      Optical zoom (0-16777215)
 * @param {number} [data.focus]     Focus position (0-16777215)
 * @returns {Buffer} 29-byte FreeD D1 packet with valid checksum
 */
export function encodeFreedPacket(data) {
  const buf = Buffer.alloc(FREED_PACKET_LENGTH);
  buf[0] = FREED_MESSAGE_TYPE_D1;
  buf[1] = data.camId & 0xff;

  // Pan (offset 2-4, int24)
  const pan = writeInt24BE(data.panDeg ?? 0);
  buf[2] = pan[0];
  buf[3] = pan[1];
  buf[4] = pan[2];

  // Tilt (offset 5-7, int24)
  const tilt = writeInt24BE(data.tiltDeg ?? 0);
  buf[5] = tilt[0];
  buf[6] = tilt[1];
  buf[7] = tilt[2];

  // Roll (offset 8-10, int24)
  const roll = writeInt24BE(data.rollDeg ?? 0);
  buf[8] = roll[0];
  buf[9] = roll[1];
  buf[10] = roll[2];

  // X coordinate (offset 11-13, int24)
  const x = writeInt24BE(data.xMm ?? 0);
  buf[11] = x[0];
  buf[12] = x[1];
  buf[13] = x[2];

  // Y coordinate (offset 14-16, int24)
  const y = writeInt24BE(data.yMm ?? 0);
  buf[14] = y[0];
  buf[15] = y[1];
  buf[16] = y[2];

  // Z coordinate (offset 17-19, int24)
  const z = writeInt24BE(data.zMm ?? 0);
  buf[17] = z[0];
  buf[18] = z[1];
  buf[19] = z[2];

  // Zoom (offset 20-22, uint24)
  const zoom = writeUInt24BE(data.zoom ?? 0);
  buf[20] = zoom[0];
  buf[21] = zoom[1];
  buf[22] = zoom[2];

  // Focus (offset 23-25, uint24)
  const focus = writeUInt24BE(data.focus ?? 0);
  buf[23] = focus[0];
  buf[24] = focus[1];
  buf[25] = focus[2];

  // Reserved bytes (26-27)
  buf[26] = 0;
  buf[27] = 0;

  // Calculate checksum: sum(buf[0..27]) + buf[28] == 0x40 (mod 256)
  let sum = 0;
  for (let i = 0; i < 28; i++) {
    sum = (sum + buf[i]) & 0xff;
  }
  buf[28] = (0x40 - sum) & 0xff;

  return buf;
}

/**
 * Load FreeD tracking data from a JSONL fixture file.
 * Each line: { ts, camId, pan, tilt, roll, x, y, z, zoom, focus }
 */
export async function loadFreedFixture(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return raw.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * Send a single FreeD packet via UDP.
 *
 * @param {object} data - FreeD data (camId, pan, tilt, etc.)
 * @param {object} target - { host, port }
 * @returns {Promise<void>}
 */
export function sendFreedPacket(data, { host = '127.0.0.1', port = 40000 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    const buf = encodeFreedPacket(data);
    sock.send(buf, 0, buf.length, port, host, (err) => {
      sock.close();
      if (err) reject(err);
      else resolve();
    });
  });
}

/**
 * Replay a sequence of FreeD tracking packets at their original timing.
 *
 * @param {object[]} packets - Array of { ts, camId, pan, tilt, roll, x, y, z, zoom, focus }
 * @param {object} opts
 * @param {string} opts.host
 * @param {number} opts.port
 * @param {number} [opts.speed=1] - Playback speed multiplier
 * @param {boolean} [opts.loop=false]
 * @param {Function} [opts.log]
 */
export async function replayFreeD(packets, {
  host = '127.0.0.1',
  port = 40000,
  speed = 1,
  loop = false,
  log = () => {},
} = {}) {
  const run = async () => {
    const start = Date.now();
    for (const pkt of packets) {
      const targetTime = pkt.ts / speed;
      const elapsed = Date.now() - start;
      const wait = targetTime - elapsed;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));

      const { ts, ...data } = pkt;
      await sendFreedPacket(data, { host, port });
      log(`[freed] t=${pkt.ts}ms cam${pkt.camId} pan=${pkt.panDeg ?? 0}° tilt=${pkt.tiltDeg ?? 0}°`);
    }
  };

  do {
    await run();
  } while (loop);
}

/**
 * Generate synthetic FreeD tracking for a camera following a path.
 * Useful for testing without recorded fixtures.
 *
 * @param {object} opts
 * @param {number} opts.camId - Camera ID
 * @param {number} opts.duration - Duration in milliseconds
 * @param {number} [opts.panStart=0] - Initial pan (degrees)
 * @param {number} [opts.panEnd=0] - Final pan (degrees)
 * @param {number} [opts.tiltStart=0] - Initial tilt (degrees)
 * @param {number} [opts.tiltEnd=0] - Final tilt (degrees)
 * @param {number} [opts.interval=100] - Milliseconds between packets
 * @returns {object[]} Array of FreeD packets
 */
export function generateFreedSequence({
  camId = 0,
  duration = 5000,
  panStart = 0,
  panEnd = 0,
  tiltStart = 0,
  tiltEnd = 0,
  interval = 100,
} = {}) {
  const packets = [];
  const count = Math.ceil(duration / interval);
  for (let i = 0; i < count; i++) {
    const ratio = i / Math.max(1, count - 1);
    const pan = panStart + (panEnd - panStart) * ratio;
    const tilt = tiltStart + (tiltEnd - tiltStart) * ratio;
    packets.push({
      ts: i * interval,
      camId,
      panDeg: pan,
      tiltDeg: tilt,
      rollDeg: 0,
      xMm: 0,
      yMm: 0,
      zMm: 0,
      zoom: 0,
      focus: 0,
    });
  }
  return packets;
}
