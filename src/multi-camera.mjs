/**
 * Multi-Camera Coordination System
 *
 * Manages PTZ synchronization, coordinated movements, and tracking
 * across multiple cameras in a venue.
 */

/**
 * PTZ Move Command
 * @typedef {Object} PTZMove
 * @property {number} pan - Pan value in degrees [-180, 180]
 * @property {number} tilt - Tilt value in degrees (varies by camera)
 * @property {number} zoom - Zoom value [0, 100]
 * @property {number} speed - Movement speed [0, 100]
 * @property {number} [duration] - Duration in milliseconds (optional)
 */

/**
 * Synchronization Command
 * @typedef {Object} SyncCommand
 * @property {string[]} cameraIds - Camera IDs to sync
 * @property {string} syncType - 'pan', 'tilt', 'zoom', or 'full'
 * @property {Object} target - Target PTZ values
 * @property {number} speed - Movement speed
 */

/**
 * Camera Group for Coordination
 * @typedef {Object} CameraGroup
 * @property {string} id - Group ID
 * @property {string} name - Group name
 * @property {string[]} cameraIds - Member camera IDs
 * @property {Object} syncSettings - Synchronization parameters
 * @property {boolean} syncSettings.lockPan - Keep pan in sync
 * @property {boolean} syncSettings.lockTilt - Keep tilt in sync
 * @property {boolean} syncSettings.lockZoom - Keep zoom in sync
 * @property {number} syncSettings.toleranceDegrees - Deviation tolerance
 * @property {Object} [state] - Current group state
 */

/**
 * Create a new camera group for coordination
 * @param {string} id - Unique group ID
 * @param {string} name - Display name
 * @param {string[]} cameraIds - Camera IDs in group
 * @param {Object} [syncSettings={}] - Synchronization settings
 * @returns {CameraGroup}
 */
export function createCameraGroup(id, name, cameraIds, syncSettings = {}) {
  if (!id || !name || !Array.isArray(cameraIds) || cameraIds.length === 0) {
    throw new Error('Invalid camera group parameters');
  }

  return {
    id,
    name,
    cameraIds,
    syncSettings: {
      lockPan: syncSettings.lockPan !== false,
      lockTilt: syncSettings.lockTilt !== false,
      lockZoom: syncSettings.lockZoom !== false,
      toleranceDegrees: syncSettings.toleranceDegrees || 2,
    },
    state: {
      averagePan: 0,
      averageTilt: 0,
      averageZoom: 50,
      isSynced: true,
      lastSync: Date.now(),
    },
  };
}

/**
 * Calculate average PTZ from multiple camera states
 * @param {Array<{pan: number, tilt: number, zoom: number}>} cameraStates - Current PTZ values
 * @returns {{pan: number, tilt: number, zoom: number}}
 */
export function calculateAveragePTZ(cameraStates) {
  if (!Array.isArray(cameraStates) || cameraStates.length === 0) {
    throw new Error('Invalid camera states array');
  }

  const sumPan = cameraStates.reduce((sum, s) => sum + s.pan, 0);
  const sumTilt = cameraStates.reduce((sum, s) => sum + s.tilt, 0);
  const sumZoom = cameraStates.reduce((sum, s) => sum + s.zoom, 0);

  return {
    pan: sumPan / cameraStates.length,
    tilt: sumTilt / cameraStates.length,
    zoom: sumZoom / cameraStates.length,
  };
}

/**
 * Check if cameras are synchronized within tolerance
 * @param {Array<{pan: number, tilt: number, zoom: number}>} cameraStates
 * @param {CameraGroup} group
 * @returns {Object} Sync status with details
 */
export function checkSyncStatus(cameraStates, group) {
  if (cameraStates.length === 0) {
    throw new Error('No camera states to check');
  }

  const avg = calculateAveragePTZ(cameraStates);
  const tolerance = group.syncSettings.toleranceDegrees;

  const syncStatus = {
    pan: true,
    tilt: true,
    zoom: true,
    deviations: [],
    isFullySynced: true,
  };

  for (let i = 0; i < cameraStates.length; i++) {
    const state = cameraStates[i];

    if (group.syncSettings.lockPan) {
      const panDev = Math.abs(state.pan - avg.pan);
      if (panDev > tolerance) {
        syncStatus.pan = false;
        syncStatus.deviations.push({
          camera: i,
          type: 'pan',
          deviation: panDev,
          current: state.pan,
          target: avg.pan,
        });
      }
    }

    if (group.syncSettings.lockTilt) {
      const tiltDev = Math.abs(state.tilt - avg.tilt);
      if (tiltDev > tolerance) {
        syncStatus.tilt = false;
        syncStatus.deviations.push({
          camera: i,
          type: 'tilt',
          deviation: tiltDev,
          current: state.tilt,
          target: avg.tilt,
        });
      }
    }

    if (group.syncSettings.lockZoom) {
      const zoomDev = Math.abs(state.zoom - avg.zoom);
      if (zoomDev > tolerance) {
        syncStatus.zoom = false;
        syncStatus.deviations.push({
          camera: i,
          type: 'zoom',
          deviation: zoomDev,
          current: state.zoom,
          target: avg.zoom,
        });
      }
    }
  }

  syncStatus.isFullySynced = syncStatus.pan && syncStatus.tilt && syncStatus.zoom;

  return syncStatus;
}

/**
 * Generate sync commands to bring cameras into alignment
 * @param {CameraGroup} group - Camera group
 * @param {Array<{pan: number, tilt: number, zoom: number}>} currentStates - Current PTZ values
 * @param {number} speed - Movement speed [0, 100]
 * @returns {Array<SyncCommand>}
 */
export function generateSyncCommands(group, currentStates, speed = 50) {
  const avg = calculateAveragePTZ(currentStates);
  const commands = [];

  if (group.syncSettings.lockPan) {
    commands.push({
      cameraIds: group.cameraIds,
      syncType: 'pan',
      target: { pan: avg.pan },
      speed,
    });
  }

  if (group.syncSettings.lockTilt) {
    commands.push({
      cameraIds: group.cameraIds,
      syncType: 'tilt',
      target: { tilt: avg.tilt },
      speed,
    });
  }

  if (group.syncSettings.lockZoom) {
    commands.push({
      cameraIds: group.cameraIds,
      syncType: 'zoom',
      target: { zoom: avg.zoom },
      speed,
    });
  }

  return commands;
}

/**
 * Plan a coordinated movement for all cameras in a group
 * @param {CameraGroup} group - Camera group
 * @param {Object} targetPTZ - Target pan/tilt/zoom values
 * @param {number} speed - Movement speed
 * @param {Array<{pan: number, tilt: number, zoom: number}>} [currentStates] - Current states
 * @returns {Object} Movement plan with timing and verification
 */
export function planCoordinatedMove(group, targetPTZ, speed, currentStates = []) {
  if (!targetPTZ || typeof targetPTZ.pan !== 'number') {
    throw new Error('Invalid target PTZ');
  }

  // Calculate time needed for each camera based on distance
  let maxDuration = 0;

  if (currentStates.length > 0) {
    for (const state of currentStates) {
      const panDistance = Math.abs(state.pan - targetPTZ.pan);
      const tiltDistance = Math.abs(state.tilt - targetPTZ.tilt);
      const zoomDistance = Math.abs(state.zoom - targetPTZ.zoom);

      // Rough estimate: 180 degrees pan takes ~3 seconds at speed 50
      const panTime = (panDistance / 180) * 3000 * (100 / speed);
      const tiltTime = (tiltDistance / 180) * 3000 * (100 / speed);
      const zoomTime = (zoomDistance / 100) * 2000 * (100 / speed);

      const duration = Math.max(panTime, tiltTime, zoomTime);
      maxDuration = Math.max(maxDuration, duration);
    }
  }

  return {
    groupId: group.id,
    target: targetPTZ,
    speed,
    estimatedDuration: Math.ceil(maxDuration),
    moveStartTime: Date.now(),
    moveEndTime: Date.now() + Math.ceil(maxDuration),
    verifySync: true,
    maxDeviation: group.syncSettings.toleranceDegrees * 1.5,
  };
}

/**
 * Calculate point-of-view intersection for two cameras
 * Useful for determining common framing regions
 * @param {Object} cam1 - Camera 1 PTZ and position
 * @param {Object} cam2 - Camera 2 PTZ and position
 * @param {Object} cam1State - Camera 1 current PTZ values
 * @param {Object} cam2State - Camera 2 current PTZ values
 * @returns {Object} Intersection analysis
 */
export function calculatePOVIntersection(cam1, cam2, cam1State, cam2State) {
  if (
    !cam1.position ||
    !cam2.position ||
    !cam1State ||
    !cam2State
  ) {
    throw new Error('Invalid camera or state parameters');
  }

  // Simple horizontal distance-based intersection
  const posDistance = Math.sqrt(
    Math.pow(cam2.position.x - cam1.position.x, 2) +
    Math.pow(cam2.position.y - cam1.position.y, 2)
  );

  const panDiff = Math.abs(cam1State.pan - cam2State.pan);
  const tiltDiff = Math.abs(cam1State.tilt - cam2State.tilt);

  // Rough heuristic: cameras see overlapping area if pan/tilt close and positions separated
  const hasOverlap = panDiff < 60 && tiltDiff < 45;

  return {
    cameraDistance: posDistance,
    panDifference: panDiff,
    tiltDifference: tiltDiff,
    hasOverlapingFOV: hasOverlap,
    estimatedOverlapArea: hasOverlap ? posDistance * 0.5 : 0,
  };
}

/**
 * Adjust camera offset to prevent overlap/duplication
 * Useful for multi-angle coverage
 * @param {CameraGroup} group
 * @param {Array<{pan: number, tilt: number, zoom: number}>} currentStates
 * @param {Object} baseTarget - Base target PTZ (usually the first camera)
 * @param {number} panSpacing - Pan offset per camera in degrees
 * @returns {Array<{cameraId: string, target: Object}>}
 */
export function spreadCamerasForCoverage(group, currentStates, baseTarget, panSpacing = 30) {
  if (!baseTarget || typeof baseTarget.pan !== 'number') {
    throw new Error('Invalid base target');
  }

  const adjustments = [];

  for (let i = 0; i < group.cameraIds.length; i++) {
    const offset = i * panSpacing;

    adjustments.push({
      cameraId: group.cameraIds[i],
      target: {
        pan: baseTarget.pan + offset,
        tilt: baseTarget.tilt || 0,
        zoom: baseTarget.zoom || 50,
      },
    });
  }

  return adjustments;
}

/**
 * Smooth transition between two PTZ positions
 * Generates intermediate steps for gradual movement
 * @param {Object} from - Starting PTZ
 * @param {Object} to - Target PTZ
 * @param {number} steps - Number of intermediate steps
 * @returns {Array<{pan: number, tilt: number, zoom: number}>}
 */
export function interpolatePTZPath(from, to, steps) {
  if (steps < 2) {
    throw new Error('Steps must be at least 2');
  }

  const path = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    path.push({
      pan: from.pan + (to.pan - from.pan) * t,
      tilt: from.tilt + (to.tilt - from.tilt) * t,
      zoom: from.zoom + (to.zoom - from.zoom) * t,
    });
  }

  return path;
}

/**
 * Validate camera group composition
 * @param {CameraGroup} group - Camera group to validate
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateCameraGroup(group) {
  const errors = [];

  if (!group.id || typeof group.id !== 'string') {
    errors.push('Group ID must be a non-empty string');
  }

  if (!group.name || typeof group.name !== 'string') {
    errors.push('Group name must be a non-empty string');
  }

  if (!Array.isArray(group.cameraIds) || group.cameraIds.length === 0) {
    errors.push('Camera group must contain at least one camera');
  }

  if (!group.syncSettings) {
    errors.push('Group must have sync settings');
  } else {
    if (typeof group.syncSettings.lockPan !== 'boolean') {
      errors.push('lockPan must be boolean');
    }
    if (typeof group.syncSettings.lockTilt !== 'boolean') {
      errors.push('lockTilt must be boolean');
    }
    if (typeof group.syncSettings.lockZoom !== 'boolean') {
      errors.push('lockZoom must be boolean');
    }
    if (typeof group.syncSettings.toleranceDegrees !== 'number' || group.syncSettings.toleranceDegrees < 0) {
      errors.push('toleranceDegrees must be a non-negative number');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
