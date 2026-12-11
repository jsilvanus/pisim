/**
 * Media Stream Routing System
 *
 * Manages video and audio stream routing through venue infrastructure,
 * matrix switching, and stream destination management.
 */

/**
 * Media Route (Stream Path)
 * @typedef {Object} MediaRoute
 * @property {string} id - Route ID
 * @property {string} source - Source device (camera/microphone ID)
 * @property {string} destination - Destination service
 * @property {string} mediaType - 'video' or 'audio'
 * @property {number} bandwidth - Bandwidth requirement in Mbps
 * @property {string} codec - Video: h264, h265, vp9; Audio: aac, opus, pcm
 * @property {boolean} active - Is route active
 * @property {number} [bitrate] - Bitrate in kbps
 * @property {number} [latency] - Expected latency in ms
 */

/**
 * Matrix Switch (Router)
 * @typedef {Object} MatrixSwitch
 * @property {string} id - Switch ID
 * @property {string} name - Display name
 * @property {number} inputCount - Number of input ports
 * @property {number} outputCount - Number of output ports
 * @property {Array<MediaRoute>} routes - Current active routes
 * @property {Object} [state] - Switch state tracking
 */

/**
 * Stream Configuration
 * @typedef {Object} StreamConfig
 * @property {string} format - Container format (mts, mp4, mov, etc)
 * @property {string} codec - Video codec
 * @property {number} bitrate - Bitrate in kbps
 * @property {number} width - Video width
 * @property {number} height - Video height
 * @property {number} frameRate - Frames per second
 * @property {string} [audioCodec] - Audio codec if present
 * @property {number} [audioBitrate] - Audio bitrate in kbps
 * @property {number} [sampleRate] - Audio sample rate in Hz
 */

/**
 * Create a media routing matrix switch
 * @param {string} id - Unique switch ID
 * @param {string} name - Display name
 * @param {number} inputCount - Number of inputs
 * @param {number} outputCount - Number of outputs
 * @returns {MatrixSwitch}
 */
export function createMatrixSwitch(id, name, inputCount, outputCount) {
  if (!id || !name || inputCount < 1 || outputCount < 1) {
    throw new Error('Invalid matrix switch parameters');
  }

  return {
    id,
    name,
    inputCount,
    outputCount,
    routes: [],
    state: {
      createdAt: Date.now(),
      routeCount: 0,
      activeRoutes: 0,
      totalBandwidth: 0,
    },
  };
}

/**
 * Create a media route
 * @param {string} source - Source device ID
 * @param {string} destination - Destination service
 * @param {string} mediaType - 'video' or 'audio'
 * @param {Object} [options={}] - Configuration options
 * @returns {MediaRoute}
 */
export function createMediaRoute(
  source,
  destination,
  mediaType,
  options = {}
) {
  if (!source || !destination || !mediaType) {
    throw new Error('Missing required route parameters');
  }

  if (!['video', 'audio'].includes(mediaType)) {
    throw new Error('Media type must be "video" or "audio"');
  }

  const id = `route-${source}-${destination}-${Date.now()}`;

  return {
    id,
    source,
    destination,
    mediaType,
    codec: options.codec || (mediaType === 'video' ? 'h264' : 'aac'),
    bandwidth: options.bandwidth || (mediaType === 'video' ? 5 : 0.128),
    active: options.active !== false,
    bitrate: options.bitrate || (mediaType === 'video' ? 5000 : 128),
    latency: options.latency || (mediaType === 'video' ? 50 : 20),
  };
}

/**
 * Add a route to a matrix switch
 * @param {MatrixSwitch} matrixSwitch - Target switch
 * @param {MediaRoute} route - Route to add
 * @returns {{success: boolean, error?: string}}
 */
export function addRouteToSwitch(matrixSwitch, route) {
  if (!matrixSwitch || !route) {
    throw new Error('Invalid switch or route');
  }

  // Check capacity
  if (matrixSwitch.routes.length >= matrixSwitch.outputCount) {
    return {
      success: false,
      error: `Switch output capacity exceeded (${matrixSwitch.outputCount} ports)`,
    };
  }

  // Check for duplicate destination
  if (matrixSwitch.routes.some((r) => r.destination === route.destination)) {
    return {
      success: false,
      error: `Destination already in use: ${route.destination}`,
    };
  }

  matrixSwitch.routes.push(route);
  matrixSwitch.state.routeCount = matrixSwitch.routes.length;
  matrixSwitch.state.activeRoutes = matrixSwitch.routes.filter((r) => r.active).length;
  matrixSwitch.state.totalBandwidth = matrixSwitch.routes.reduce(
    (sum, r) => sum + r.bandwidth,
    0
  );

  return { success: true };
}

/**
 * Remove a route from a switch
 * @param {MatrixSwitch} matrixSwitch - Target switch
 * @param {string} routeId - Route ID to remove
 * @returns {{success: boolean}}
 */
export function removeRouteFromSwitch(matrixSwitch, routeId) {
  const index = matrixSwitch.routes.findIndex((r) => r.id === routeId);

  if (index === -1) {
    return { success: false };
  }

  const removed = matrixSwitch.routes.splice(index, 1)[0];
  matrixSwitch.state.routeCount = matrixSwitch.routes.length;
  matrixSwitch.state.activeRoutes = matrixSwitch.routes.filter((r) => r.active).length;
  matrixSwitch.state.totalBandwidth -= removed.bandwidth;

  return { success: true };
}

/**
 * Find route between source and destination
 * @param {MatrixSwitch} matrixSwitch
 * @param {string} source
 * @param {string} destination
 * @returns {MediaRoute|null}
 */
export function findRoute(matrixSwitch, source, destination) {
  return (
    matrixSwitch.routes.find(
      (r) => r.source === source && r.destination === destination
    ) || null
  );
}

/**
 * Get all routes from a source
 * @param {MatrixSwitch} matrixSwitch
 * @param {string} source
 * @returns {MediaRoute[]}
 */
export function getSourceRoutes(matrixSwitch, source) {
  return matrixSwitch.routes.filter((r) => r.source === source);
}

/**
 * Get all routes to a destination
 * @param {MatrixSwitch} matrixSwitch
 * @param {string} destination
 * @returns {MediaRoute[]}
 */
export function getDestinationRoutes(matrixSwitch, destination) {
  return matrixSwitch.routes.filter((r) => r.destination === destination);
}

/**
 * Plan a stream routing chain through multiple services
 * @param {string} source - Source device
 * @param {string} finalDest - Final destination
 * @param {string[]} intermediateServices - Service chain (e.g., ['pigateway', 'piswitch', 'pitube'])
 * @returns {{chain: Array<{from: string, to: string, type: string}>, totalLatency: number}}
 */
export function planStreamChain(source, finalDest, intermediateServices) {
  if (!Array.isArray(intermediateServices) || intermediateServices.length === 0) {
    throw new Error('Intermediate services must be a non-empty array');
  }

  const chain = [];
  let currentFrom = source;
  let totalLatency = 0;

  // Build chain through intermediate services
  for (const service of intermediateServices) {
    chain.push({
      from: currentFrom,
      to: service,
      type: 'hop',
      latency: 10, // ms per hop
    });
    totalLatency += 10;
    currentFrom = service;
  }

  // Final hop to destination
  chain.push({
    from: currentFrom,
    to: finalDest,
    type: 'final',
    latency: 5,
  });
  totalLatency += 5;

  return { chain, totalLatency };
}

/**
 * Calculate bandwidth requirements for a stream configuration
 * @param {StreamConfig} config
 * @returns {number} Bandwidth in Mbps
 */
export function calculateBandwidth(config) {
  if (!config || !config.bitrate) {
    throw new Error('Invalid stream configuration');
  }

  let bw = config.bitrate / 1000; // Convert kbps to Mbps

  if (config.audioBitrate) {
    bw += config.audioBitrate / 1000;
  }

  // Add overhead for container and protocols (~10%)
  return bw * 1.1;
}

/**
 * Validate if a stream configuration is compatible
 * @param {StreamConfig} config
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateStreamConfig(config) {
  const errors = [];

  if (!config) {
    errors.push('Stream configuration required');
  } else {
    if (!config.format) errors.push('Format required');
    if (!config.codec) errors.push('Video codec required');
    if (!config.bitrate || config.bitrate < 100 || config.bitrate > 50000) {
      errors.push('Bitrate must be 100-50000 kbps');
    }
    if (!config.width || config.width < 320 || config.width > 7680) {
      errors.push('Width must be 320-7680 pixels');
    }
    if (!config.height || config.height < 240 || config.height > 4320) {
      errors.push('Height must be 240-4320 pixels');
    }
    if (!config.frameRate || config.frameRate < 1 || config.frameRate > 120) {
      errors.push('Frame rate must be 1-120 fps');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Calculate stream compatibility between source and destination
 * @param {Object} sourceDevice - Source device (camera/mic) with capabilities
 * @param {string} destService - Destination service name
 * @returns {{compatible: boolean, suggestedCodec: string, maxBitrate: number}}
 */
export function calculateStreamCompatibility(sourceDevice, destService) {
  if (!sourceDevice || !destService) {
    throw new Error('Invalid parameters');
  }

  // Service-specific codec preferences
  const codecPrefs = {
    pigateway: 'h264',
    piswitch: 'h264',
    pitube: 'h265',
    pirecorder: 'h264',
    pistreamer: 'vp9',
    picomposer: 'h265',
  };

  // Service-specific bitrate limits
  const bitrateLimits = {
    pigateway: 25000,
    piswitch: 20000,
    pitube: 50000,
    pirecorder: 15000,
    pistreamer: 10000,
    picomposer: 30000,
  };

  const suggestedCodec = codecPrefs[destService] || 'h264';
  const maxBitrate = bitrateLimits[destService] || 5000;

  return {
    compatible: true,
    suggestedCodec,
    maxBitrate,
  };
}

/**
 * Monitor route health and connectivity
 * @param {MediaRoute} route
 * @returns {{healthy: boolean, signal: number, jitter: number, packetLoss: number}}
 */
export function monitorRouteHealth(route) {
  if (!route) {
    throw new Error('Invalid route');
  }

  // Simulate monitoring metrics
  return {
    healthy: route.active,
    signal: route.active ? 95 + Math.random() * 5 : 0, // 95-100% when active
    jitter: 2 + Math.random() * 3, // 2-5ms jitter
    packetLoss: Math.random() * 0.5, // 0-0.5% packet loss
  };
}

/**
 * Calculate network load for all routes in a switch
 * @param {MatrixSwitch} matrixSwitch
 * @returns {{totalBandwidth: number, utilizationPercent: number, activeRoutes: number}}
 */
export function calculateNetworkLoad(matrixSwitch) {
  if (!matrixSwitch) {
    throw new Error('Invalid switch');
  }

  const totalBandwidth = matrixSwitch.routes.reduce((sum, r) => sum + r.bandwidth, 0);
  const maxCapacity = 1000; // Gbps theoretical max (high-end system)

  return {
    totalBandwidth,
    utilizationPercent: (totalBandwidth / maxCapacity) * 100,
    activeRoutes: matrixSwitch.routes.filter((r) => r.active).length,
  };
}

/**
 * Suggest optimal codec for target quality and bandwidth
 * @param {number} targetBitrate - Desired bitrate in kbps
 * @param {string} [preference='balanced'] - 'quality', 'speed', or 'balanced'
 * @returns {{codec: string, reason: string}}
 */
export function suggestOptimalCodec(targetBitrate, preference = 'balanced') {
  if (!Number.isInteger(targetBitrate) || targetBitrate < 100) {
    throw new Error('Invalid target bitrate');
  }

  if (targetBitrate > 15000) {
    return { codec: 'h265', reason: 'High bitrate, h.265 provides best quality' };
  }
  if (targetBitrate > 5000) {
    return { codec: 'h264', reason: 'Standard bitrate, h.264 widely compatible' };
  }
  if (targetBitrate > 1000) {
    return { codec: 'vp9', reason: 'Low bitrate, VP9 efficient' };
  }
  return { codec: 'vp9', reason: 'Very low bitrate, VP9 most efficient' };
}
