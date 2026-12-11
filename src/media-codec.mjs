/**
 * Media codec simulation helpers for synthetic media generation in tests.
 *
 * Provides utilities to:
 * - Generate synthetic H.264/H.265 frame headers
 * - Simulate codec state (keyframe intervals, bitrate)
 * - Create valid RIFF/WAV audio test data
 * - Validate media payloads for test fixtures
 */

/**
 * H.264 NAL unit types (simplified).
 * Full spec: ITU-T H.264
 */
export const H264_NAL_TYPES = {
  SLICE_NON_IDR: 1,
  SLICE_IDR: 5,
  SEI: 6,
  SPS: 7,
  PPS: 8,
  ACCESS_UNIT_DELIM: 9,
};

/**
 * Generate a minimal valid H.264 SPS (Sequence Parameter Set) NAL unit.
 * This is a simplified SPS for test fixtures, not production use.
 *
 * @param {object} opts
 * @param {number} [opts.width=1920]
 * @param {number} [opts.height=1080]
 * @param {number} [opts.level=30] - Level * 10 (30 = level 3.0)
 * @returns {Uint8Array} SPS NAL unit payload (without start code)
 */
export function generateH264SPS({
  width = 1920,
  height = 1080,
  level = 30,
} = {}) {
  // Simplified SPS structure (this is not a full implementation)
  const sps = new Uint8Array(16);
  sps[0] = 0x42; // Profile IDC (Baseline = 0x42)
  sps[1] = 0x80; // Constraint flags
  sps[2] = level & 0xff; // Level IDC
  // Note: Real SPS would include RBSP encoding, VUI parameters, etc.
  return sps;
}

/**
 * Generate a minimal H.264 IDR frame (keyframe) NAL unit.
 * For testing purposes; simplified structure.
 *
 * @param {number} [frameSize=1024] - Approximate payload size in bytes
 * @returns {Uint8Array} IDR slice NAL payload
 */
export function generateH264IDRFrame(frameSize = 1024) {
  const frame = new Uint8Array(frameSize);
  frame[0] = 0x65; // NAL ref IDC + type (IDR)
  // Fill with some pseudo-random data for testing
  for (let i = 1; i < frameSize; i++) {
    frame[i] = (i * 7) & 0xff; // Deterministic pseudo-random
  }
  return frame;
}

/**
 * Generate a minimal H.264 non-IDR frame (P/B frame) NAL unit.
 *
 * @param {number} [frameSize=256] - Approximate payload size in bytes
 * @returns {Uint8Array} Non-IDR slice NAL payload
 */
export function generateH264NonIDRFrame(frameSize = 256) {
  const frame = new Uint8Array(frameSize);
  frame[0] = 0x41; // NAL type 1 (non-IDR slice)
  for (let i = 1; i < frameSize; i++) {
    frame[i] = (i * 11) & 0xff;
  }
  return frame;
}

/**
 * Simulate H.264 frame sequence: IDR + N non-IDR frames.
 * Models typical codec output with keyframe intervals.
 *
 * @param {object} opts
 * @param {number} [opts.keyframeInterval=30] - Frames between keyframes
 * @param {number} [opts.gopSize=30] - Total frames in GOP
 * @param {number} [opts.idrSize=1024] - IDR frame size in bytes
 * @param {number} [opts.pframeSize=256] - P-frame size in bytes
 * @returns {Uint8Array[]} Array of NAL unit payloads
 */
export function generateH264GOP({
  keyframeInterval = 30,
  gopSize = 30,
  idrSize = 1024,
  pframeSize = 256,
} = {}) {
  const frames = [];
  frames.push(generateH264IDRFrame(idrSize));
  for (let i = 1; i < gopSize; i++) {
    frames.push(generateH264NonIDRFrame(pframeSize));
  }
  return frames;
}

/**
 * Generate minimal RIFF/WAV audio test data.
 * Creates a valid PCM WAV file with sine-wave-like data.
 *
 * @param {object} opts
 * @param {number} [opts.sampleRate=48000] - Hz
 * @param {number} [opts.channels=2] - Mono/stereo
 * @param {number} [opts.duration=1] - Seconds
 * @param {number} [opts.frequency=1000] - Test tone frequency in Hz
 * @returns {Uint8Array} Complete RIFF/WAV file
 */
export function generateWAVData({
  sampleRate = 48000,
  channels = 2,
  duration = 1,
  frequency = 1000,
} = {}) {
  const numSamples = sampleRate * duration;
  const bytesPerSample = 2; // 16-bit signed int
  const dataSize = numSamples * channels * bytesPerSample;
  const fileSize = 36 + dataSize;

  const wav = new Uint8Array(44 + dataSize);
  const dv = new DataView(wav.buffer);

  // RIFF header
  wav.set([0x52, 0x49, 0x46, 0x46], 0); // 'RIFF'
  dv.setUint32(4, fileSize, true); // File size - 8
  wav.set([0x57, 0x41, 0x56, 0x45], 8); // 'WAVE'

  // fmt chunk
  wav.set([0x66, 0x6d, 0x74, 0x20], 12); // 'fmt '
  dv.setUint32(16, 16, true); // Chunk size (16 for PCM)
  dv.setUint16(20, 1, true); // Audio format (1 = PCM)
  dv.setUint16(22, channels, true); // Number of channels
  dv.setUint32(24, sampleRate, true); // Sample rate
  dv.setUint32(28, sampleRate * channels * bytesPerSample, true); // Byte rate
  dv.setUint16(32, channels * bytesPerSample, true); // Block align
  dv.setUint16(34, 16, true); // Bits per sample

  // data chunk
  wav.set([0x64, 0x61, 0x74, 0x61], 36); // 'data'
  dv.setUint32(40, dataSize, true); // Data size

  // Generate simple test data (pseudo sine wave)
  const dataView = new Int16Array(wav.buffer, 44);
  const amplitude = 32767 * 0.3; // 30% amplitude
  const phase = (2 * Math.PI * frequency) / sampleRate;
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(amplitude * Math.sin(i * phase));
    for (let ch = 0; ch < channels; ch++) {
      dataView[i * channels + ch] = sample;
    }
  }

  return wav;
}

/**
 * Validate that a buffer contains a valid RIFF/WAV header.
 *
 * @param {Uint8Array|Buffer} data
 * @returns {object|null} Parsed WAV info or null if invalid
 */
export function parseWAVHeader(data) {
  if (data.length < 44) return null;

  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // Check RIFF signature
  if (data[0] !== 0x52 || data[1] !== 0x49 || data[2] !== 0x46 || data[3] !== 0x46) {
    return null;
  }

  // Check WAVE signature
  if (data[8] !== 0x57 || data[9] !== 0x41 || data[10] !== 0x56 || data[11] !== 0x45) {
    return null;
  }

  // Parse fmt chunk (simplified)
  let fmtOffset = 12;
  while (fmtOffset < data.length) {
    if (data[fmtOffset] === 0x66 && data[fmtOffset + 1] === 0x6d) {
      break; // Found 'fm'
    }
    fmtOffset++;
  }

  if (fmtOffset + 24 > data.length) return null;

  const format = dv.getUint16(fmtOffset + 8, true);
  const channels = dv.getUint16(fmtOffset + 10, true);
  const sampleRate = dv.getUint32(fmtOffset + 12, true);
  const byteRate = dv.getUint32(fmtOffset + 16, true);
  const bitsPerSample = dv.getUint16(fmtOffset + 22, true);

  return { format, channels, sampleRate, byteRate, bitsPerSample };
}

/**
 * Simulate a continuous video stream of GOPs (Groups of Pictures).
 * Models realistic codec output: keyframe every N frames.
 *
 * @param {object} opts
 * @param {number} [opts.gopCount=5] - Number of GOPs
 * @param {number} [opts.gopSize=30] - Frames per GOP
 * @param {number} [opts.fps=30] - Frames per second
 * @returns {object[]} Array of frame packets: { timestamp, nalType, size, isKeyframe }
 */
export function simulateVideoStream({
  gopCount = 5,
  gopSize = 30,
  fps = 30,
} = {}) {
  const frames = [];
  const frameIntervalMs = 1000 / fps;

  for (let gop = 0; gop < gopCount; gop++) {
    for (let i = 0; i < gopSize; i++) {
      const isKeyframe = i === 0;
      const size = isKeyframe ? 1024 : 256;
      const nalType = isKeyframe
        ? H264_NAL_TYPES.SLICE_IDR
        : H264_NAL_TYPES.SLICE_NON_IDR;

      frames.push({
        timestamp: (gop * gopSize + i) * frameIntervalMs,
        nalType,
        size,
        isKeyframe,
        frameNumber: gop * gopSize + i,
      });
    }
  }

  return frames;
}

/**
 * Simulate audio stream samples.
 *
 * @param {object} opts
 * @param {number} [opts.sampleRate=48000]
 * @param {number} [opts.channels=2]
 * @param {number} [opts.duration=1] - Seconds
 * @returns {object[]} Array of audio packets: { timestamp, samples, channels }
 */
export function simulateAudioStream({
  sampleRate = 48000,
  channels = 2,
  duration = 1,
} = {}) {
  const packets = [];
  const samplesPerPacket = 960; // Common: 20ms @ 48kHz
  const packetIntervalMs = (samplesPerPacket / sampleRate) * 1000;
  const totalPackets = Math.ceil((duration * sampleRate) / samplesPerPacket);

  for (let i = 0; i < totalPackets; i++) {
    packets.push({
      timestamp: i * packetIntervalMs,
      samples: samplesPerPacket,
      channels,
      byteLength: samplesPerPacket * channels * 2, // 16-bit samples
    });
  }

  return packets;
}
