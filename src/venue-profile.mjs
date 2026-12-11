/**
 * Venue Profile System for simulator configuration.
 *
 * Defines venue layouts, device configurations, and service connectivity.
 * Supports realistic device constraints (pan/tilt ranges, zoom limits, etc.)
 *
 * Schema: YAML or JSON format with devices, chains, and service mappings.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Default venue schema with constraints and validation rules.
 */
export const VENUE_SCHEMA = {
  id: 'string',
  name: 'string',
  description: 'string',
  devices: {
    cameras: [
      {
        id: 'string',
        name: 'string',
        model: 'string',
        ptzRanges: {
          pan: [-180, 180],
          tilt: [-90, 90],
          zoom: [0, 100],
        },
        position: { x: 'number (mm)', y: 'number (mm)', z: 'number (mm)' },
        connected: ['array of service names'],
      },
    ],
    microphones: [
      {
        id: 'string',
        name: 'string',
        channels: 'number',
        connected: ['array of service names'],
      },
    ],
    speakers: [
      {
        id: 'string',
        name: 'string',
        channels: 'number',
        connected: ['array of service names'],
      },
    ],
  },
  chains: [
    {
      id: 'string',
      name: 'string',
      type: 'video|audio|caption',
      hops: ['array of services in order'],
    },
  ],
};

/**
 * Validate a venue profile against schema constraints.
 *
 * @param {object} venue - Venue profile to validate
 * @returns {object} { valid: boolean, errors: string[] }
 */
export function validateVenueProfile(venue) {
  const errors = [];

  // Required fields
  if (!venue.id) errors.push('Missing required field: id');
  if (!venue.name) errors.push('Missing required field: name');
  if (!venue.devices) errors.push('Missing required field: devices');

  // Validate cameras
  if (venue.devices?.cameras) {
    if (!Array.isArray(venue.devices.cameras)) {
      errors.push('devices.cameras must be an array');
    } else {
      for (let i = 0; i < venue.devices.cameras.length; i++) {
        const cam = venue.devices.cameras[i];
        const prefix = `devices.cameras[${i}]`;

        if (!cam.id) errors.push(`${prefix}: missing id`);
        if (!cam.name) errors.push(`${prefix}: missing name`);

        // Validate pan/tilt/zoom ranges
        if (cam.ptzRanges) {
          if (cam.ptzRanges.pan) {
            const [min, max] = cam.ptzRanges.pan;
            if (Math.abs(min) > 180 || Math.abs(max) > 180) {
              errors.push(`${prefix}.ptzRanges.pan: must be within [-180, 180]`);
            }
            if (min >= max) {
              errors.push(`${prefix}.ptzRanges.pan: min must be less than max`);
            }
          }

          if (cam.ptzRanges.tilt) {
            const [min, max] = cam.ptzRanges.tilt;
            if (min < -90 || max > 90) {
              errors.push(`${prefix}.ptzRanges.tilt: must be within [-90, 90]`);
            }
            if (min >= max) {
              errors.push(`${prefix}.ptzRanges.tilt: min must be less than max`);
            }
          }

          if (cam.ptzRanges.zoom) {
            const [min, max] = cam.ptzRanges.zoom;
            if (min < 0 || max > 10000) {
              errors.push(`${prefix}.ptzRanges.zoom: typically 0-100 or 0-10000`);
            }
            if (min >= max) {
              errors.push(`${prefix}.ptzRanges.zoom: min must be less than max`);
            }
          }
        }

        // Validate position
        if (cam.position) {
          if (typeof cam.position.x !== 'number') {
            errors.push(`${prefix}.position.x must be a number`);
          }
          if (typeof cam.position.y !== 'number') {
            errors.push(`${prefix}.position.y must be a number`);
          }
          if (typeof cam.position.z !== 'number') {
            errors.push(`${prefix}.position.z must be a number`);
          }
        }

        // Validate connected services
        if (cam.connected && !Array.isArray(cam.connected)) {
          errors.push(`${prefix}.connected must be an array`);
        }
      }
    }
  }

  // Validate microphones
  if (venue.devices?.microphones) {
    if (!Array.isArray(venue.devices.microphones)) {
      errors.push('devices.microphones must be an array');
    } else {
      for (let i = 0; i < venue.devices.microphones.length; i++) {
        const mic = venue.devices.microphones[i];
        const prefix = `devices.microphones[${i}]`;

        if (!mic.id) errors.push(`${prefix}: missing id`);
        if (!mic.name) errors.push(`${prefix}: missing name`);
        if (mic.channels && typeof mic.channels !== 'number') {
          errors.push(`${prefix}.channels must be a number`);
        }
        if (mic.connected && !Array.isArray(mic.connected)) {
          errors.push(`${prefix}.connected must be an array`);
        }
      }
    }
  }

  // Validate chains
  if (venue.chains) {
    if (!Array.isArray(venue.chains)) {
      errors.push('chains must be an array');
    } else {
      for (let i = 0; i < venue.chains.length; i++) {
        const chain = venue.chains[i];
        const prefix = `chains[${i}]`;

        if (!chain.id) errors.push(`${prefix}: missing id`);
        if (!chain.name) errors.push(`${prefix}: missing name`);
        if (!chain.type) errors.push(`${prefix}: missing type`);
        if (!['video', 'audio', 'caption'].includes(chain.type)) {
          errors.push(`${prefix}.type must be video, audio, or caption`);
        }
        if (!Array.isArray(chain.hops)) {
          errors.push(`${prefix}.hops must be an array`);
        }
        if (chain.hops.length < 1) {
          errors.push(`${prefix}.hops must have at least one hop`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Load venue profile from YAML or JSON file.
 *
 * @param {string} filePath - Path to venue profile file
 * @returns {Promise<object>} Parsed venue profile
 * @throws {Error} If file not found or invalid format
 */
export async function loadVenueProfile(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  let profile;

  if (filePath.endsWith('.json')) {
    profile = JSON.parse(content);
  } else if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
    // Simple YAML parsing (key: value format)
    profile = parseSimpleYAML(content);
  } else {
    throw new Error('Unsupported file format. Use .json or .yaml');
  }

  const validation = validateVenueProfile(profile);
  if (!validation.valid) {
    throw new Error(`Invalid venue profile:\n${validation.errors.join('\n')}`);
  }

  return profile;
}

/**
 * Simple YAML parser for venue profiles (handles basic key: value format).
 * Not a full YAML parser - good enough for venue profiles.
 *
 * @param {string} content - YAML content
 * @returns {object} Parsed object
 */
function parseSimpleYAML(content) {
  const lines = content.split('\n');
  const result = {};
  const stack = [result];
  const indentStack = [-1];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const indent = line.search(/\S/);
    const trimmed = line.trim();

    // Pop stack if dedenting
    while (indent <= indentStack[indentStack.length - 1]) {
      stack.pop();
      indentStack.pop();
    }

    if (trimmed.includes(':')) {
      const [key, ...valueParts] = trimmed.split(':');
      const value = valueParts.join(':').trim();

      if (value === '' || value === 'null') {
        const obj = {};
        stack[stack.length - 1][key.trim()] = obj;
        stack.push(obj);
        indentStack.push(indent);
      } else if (value === 'true') {
        stack[stack.length - 1][key.trim()] = true;
      } else if (value === 'false') {
        stack[stack.length - 1][key.trim()] = false;
      } else if (!isNaN(value)) {
        stack[stack.length - 1][key.trim()] = parseFloat(value);
      } else if (value.startsWith('[') && value.endsWith(']')) {
        // Simple array: [1, 2, 3]
        const arrayStr = value.slice(1, -1);
        const arr = arrayStr.split(',').map((v) => {
          const trimVal = v.trim();
          return isNaN(trimVal) ? trimVal : parseFloat(trimVal);
        });
        stack[stack.length - 1][key.trim()] = arr;
      } else {
        stack[stack.length - 1][key.trim()] = value;
      }
    }
  }

  return result;
}

/**
 * Get camera by ID from venue profile.
 *
 * @param {object} venue - Venue profile
 * @param {string} cameraId - Camera ID
 * @returns {object|null} Camera object or null if not found
 */
export function getCameraById(venue, cameraId) {
  return venue.devices?.cameras?.find((c) => c.id === cameraId) || null;
}

/**
 * Get microphone by ID from venue profile.
 *
 * @param {object} venue - Venue profile
 * @param {string} micId - Microphone ID
 * @returns {object|null} Microphone object or null if not found
 */
export function getMicrophoneById(venue, micId) {
  return venue.devices?.microphones?.find((m) => m.id === micId) || null;
}

/**
 * Get chain by ID from venue profile.
 *
 * @param {object} venue - Venue profile
 * @param {string} chainId - Chain ID
 * @returns {object|null} Chain object or null if not found
 */
export function getChainById(venue, chainId) {
  return venue.chains?.find((c) => c.id === chainId) || null;
}

/**
 * Calculate 3D distance between two camera positions (in mm).
 *
 * @param {object} pos1 - { x, y, z } in millimeters
 * @param {object} pos2 - { x, y, z } in millimeters
 * @returns {number} Distance in millimeters
 */
export function distanceBetweenPositions(pos1, pos2) {
  const dx = (pos2.x || 0) - (pos1.x || 0);
  const dy = (pos2.y || 0) - (pos1.y || 0);
  const dz = (pos2.z || 0) - (pos1.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Check if angle is within camera's pan range.
 *
 * @param {object} camera - Camera from venue profile
 * @param {number} panDeg - Pan angle in degrees
 * @returns {boolean} True if within range
 */
export function isPanInRange(camera, panDeg) {
  if (!camera.ptzRanges?.pan) return true;
  const [min, max] = camera.ptzRanges.pan;
  return panDeg >= min && panDeg <= max;
}

/**
 * Check if angle is within camera's tilt range.
 *
 * @param {object} camera - Camera from venue profile
 * @param {number} tiltDeg - Tilt angle in degrees
 * @returns {boolean} True if within range
 */
export function isTiltInRange(camera, tiltDeg) {
  if (!camera.ptzRanges?.tilt) return true;
  const [min, max] = camera.ptzRanges.tilt;
  return tiltDeg >= min && tiltDeg <= max;
}

/**
 * Check if zoom is within camera's zoom range.
 *
 * @param {object} camera - Camera from venue profile
 * @param {number} zoomVal - Zoom value (0-100 or 0-10000 depending on camera)
 * @returns {boolean} True if within range
 */
export function isZoomInRange(camera, zoomVal) {
  if (!camera.ptzRanges?.zoom) return true;
  const [min, max] = camera.ptzRanges.zoom;
  return zoomVal >= min && zoomVal <= max;
}

/**
 * Clamp PTZ values to camera's valid ranges.
 *
 * @param {object} camera - Camera from venue profile
 * @param {number} pan - Pan in degrees
 * @param {number} tilt - Tilt in degrees
 * @param {number} zoom - Zoom value
 * @returns {object} { pan, tilt, zoom } clamped to ranges
 */
export function clampCameraPTZ(camera, pan, tilt, zoom) {
  let clampedPan = pan;
  let clampedTilt = tilt;
  let clampedZoom = zoom;

  if (camera.ptzRanges?.pan) {
    const [min, max] = camera.ptzRanges.pan;
    clampedPan = Math.max(min, Math.min(max, pan));
  }

  if (camera.ptzRanges?.tilt) {
    const [min, max] = camera.ptzRanges.tilt;
    clampedTilt = Math.max(min, Math.min(max, tilt));
  }

  if (camera.ptzRanges?.zoom) {
    const [min, max] = camera.ptzRanges.zoom;
    clampedZoom = Math.max(min, Math.min(max, zoom));
  }

  return { pan: clampedPan, tilt: clampedTilt, zoom: clampedZoom };
}
