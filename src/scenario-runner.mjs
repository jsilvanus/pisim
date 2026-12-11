/**
 * Event Sequence Scenarios & Scenario Runner
 *
 * Manages complex multi-service event sequences for different venue scenarios:
 * talk shows, concerts, conferences, etc.
 */

/**
 * Scenario Event
 * @typedef {Object} ScenarioEvent
 * @property {number} timestamp - Milliseconds from scenario start
 * @property {string} type - 'camera_move', 'audio_switch', 'recording', 'transition', etc.
 * @property {Object} [params] - Event-specific parameters
 * @property {string} [description] - Human-readable description
 */

/**
 * Venue Scenario
 * @typedef {Object} VenueScenario
 * @property {string} id - Scenario ID
 * @property {string} name - Display name
 * @property {string} description - Detailed description
 * @property {number} duration - Total duration in milliseconds
 * @property {string[]} cameras - Involved camera IDs
 * @property {string[]} microphones - Involved microphone IDs
 * @property {ScenarioEvent[]} events - Sequence of events
 * @property {Object} [state] - Runtime state
 */

/**
 * Create a new venue scenario
 * @param {string} id - Unique scenario ID
 * @param {string} name - Display name
 * @param {string} description - Detailed description
 * @param {number} duration - Duration in ms
 * @param {string[]} cameras - Camera IDs
 * @param {string[]} microphones - Microphone IDs
 * @returns {VenueScenario}
 */
export function createScenario(
  id,
  name,
  description,
  duration,
  cameras,
  microphones
) {
  if (!id || !name || duration < 1000) {
    throw new Error('Invalid scenario parameters');
  }

  return {
    id,
    name,
    description,
    duration,
    cameras: cameras || [],
    microphones: microphones || [],
    events: [],
    state: {
      createdAt: Date.now(),
      eventCount: 0,
      isValidated: false,
    },
  };
}

/**
 * Add an event to a scenario
 * @param {VenueScenario} scenario - Target scenario
 * @param {number} timestamp - Time from start in ms
 * @param {string} type - Event type
 * @param {Object} [params={}] - Event parameters
 * @param {string} [description=''] - Event description
 * @returns {{success: boolean, error?: string}}
 */
export function addScenarioEvent(
  scenario,
  timestamp,
  type,
  params = {},
  description = ''
) {
  if (!scenario) {
    throw new Error('Invalid scenario');
  }

  if (timestamp < 0 || timestamp > scenario.duration) {
    return {
      success: false,
      error: `Timestamp must be between 0 and ${scenario.duration}ms`,
    };
  }

  const event = {
    timestamp,
    type,
    params,
    description,
  };

  scenario.events.push(event);
  scenario.events.sort((a, b) => a.timestamp - b.timestamp);
  scenario.state.eventCount = scenario.events.length;
  scenario.state.isValidated = false;

  return { success: true };
}

/**
 * Remove an event from scenario
 * @param {VenueScenario} scenario
 * @param {number} timestamp - Event timestamp
 * @param {string} type - Event type
 * @returns {{success: boolean}}
 */
export function removeScenarioEvent(scenario, timestamp, type) {
  const index = scenario.events.findIndex(
    (e) => e.timestamp === timestamp && e.type === type
  );

  if (index === -1) {
    return { success: false };
  }

  scenario.events.splice(index, 1);
  scenario.state.eventCount = scenario.events.length;
  scenario.state.isValidated = false;

  return { success: true };
}

/**
 * Get events at or near a specific timestamp
 * @param {VenueScenario} scenario
 * @param {number} timestamp - Query timestamp
 * @param {number} [tolerance=50] - Tolerance window in ms
 * @returns {ScenarioEvent[]}
 */
export function getEventsByTime(scenario, timestamp, tolerance = 50) {
  return scenario.events.filter(
    (e) => Math.abs(e.timestamp - timestamp) <= tolerance
  );
}

/**
 * Get all events of a specific type
 * @param {VenueScenario} scenario
 * @param {string} type
 * @returns {ScenarioEvent[]}
 */
export function getEventsByType(scenario, type) {
  return scenario.events.filter((e) => e.type === type);
}

/**
 * Validate scenario structure
 * @param {VenueScenario} scenario
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateScenario(scenario) {
  const errors = [];

  if (!scenario) {
    errors.push('Scenario required');
    return { valid: false, errors };
  }

  if (!scenario.id || typeof scenario.id !== 'string') {
    errors.push('Scenario ID must be a non-empty string');
  }

  if (!scenario.name || typeof scenario.name !== 'string') {
    errors.push('Scenario name must be a non-empty string');
  }

  if (!scenario.duration || scenario.duration < 1000) {
    errors.push('Duration must be at least 1000ms');
  }

  if (!Array.isArray(scenario.cameras)) {
    errors.push('Cameras must be an array');
  }

  if (!Array.isArray(scenario.microphones)) {
    errors.push('Microphones must be an array');
  }

  if (!Array.isArray(scenario.events)) {
    errors.push('Events must be an array');
  } else {
    for (const event of scenario.events) {
      if (event.timestamp < 0 || event.timestamp > scenario.duration) {
        errors.push(
          `Event timestamp ${event.timestamp} outside scenario duration`
        );
      }
      if (!event.type) {
        errors.push('Event must have a type');
      }
    }
  }

  if (scenario.state) {
    scenario.state.isValidated = errors.length === 0;
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Calculate scenario statistics
 * @param {VenueScenario} scenario
 * @returns {Object} Statistics
 */
export function calculateScenarioStats(scenario) {
  if (!scenario) {
    throw new Error('Invalid scenario');
  }

  const eventTypes = {};
  let totalCameraMoves = 0;
  let totalAudioSwitches = 0;
  let camerasUsed = new Set();
  let microphonesUsed = new Set();

  for (const event of scenario.events) {
    eventTypes[event.type] = (eventTypes[event.type] || 0) + 1;

    if (event.type === 'camera_move') {
      totalCameraMoves++;
      if (event.params?.cameraId) {
        camerasUsed.add(event.params.cameraId);
      }
    }

    if (event.type === 'audio_switch') {
      totalAudioSwitches++;
      if (event.params?.microphoneId) {
        microphonesUsed.add(event.params.microphoneId);
      }
    }
  }

  return {
    totalEvents: scenario.events.length,
    eventTypes,
    totalCameraMoves,
    totalAudioSwitches,
    camerasUsed: Array.from(camerasUsed),
    microphonesUsed: Array.from(microphonesUsed),
    averageEventSpacing: scenario.events.length > 1
      ? scenario.duration / scenario.events.length
      : 0,
  };
}

/**
 * Clone a scenario (useful for creating variations)
 * @param {VenueScenario} scenario
 * @param {string} newId - New scenario ID
 * @param {string} [newName=''] - Optional new name (defaults to original)
 * @returns {VenueScenario}
 */
export function cloneScenario(scenario, newId, newName = '') {
  if (!scenario || !newId) {
    throw new Error('Invalid parameters');
  }

  return {
    id: newId,
    name: newName || scenario.name,
    description: scenario.description,
    duration: scenario.duration,
    cameras: [...scenario.cameras],
    microphones: [...scenario.microphones],
    events: scenario.events.map((e) => ({ ...e, params: { ...e.params } })),
    state: {
      createdAt: Date.now(),
      eventCount: scenario.events.length,
      isValidated: false,
    },
  };
}

/**
 * Simulate scenario execution and return event log
 * @param {VenueScenario} scenario
 * @param {number} [playbackSpeed=1] - Playback speed multiplier
 * @returns {{events: Array<{time: number, type: string, params: Object}>}}
 */
export function simulateScenarioExecution(scenario, playbackSpeed = 1) {
  if (!scenario || playbackSpeed <= 0) {
    throw new Error('Invalid parameters');
  }

  const validation = validateScenario(scenario);
  if (!validation.valid) {
    throw new Error(`Invalid scenario: ${validation.errors[0]}`);
  }

  const executionLog = [];

  for (const event of scenario.events) {
    const adjustedTime = Math.floor(event.timestamp / playbackSpeed);

    executionLog.push({
      time: adjustedTime,
      type: event.type,
      params: event.params,
      description: event.description,
    });
  }

  return { events: executionLog };
}

/**
 * Merge multiple scenarios into a composite scenario
 * (Useful for multi-venue or multi-stage scenarios)
 * @param {string} newId - ID for merged scenario
 * @param {string} newName - Name for merged scenario
 * @param {VenueScenario[]} scenarios - Scenarios to merge
 * @returns {VenueScenario}
 */
export function mergeScenarios(newId, newName, scenarios) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    throw new Error('Must provide at least one scenario');
  }

  const maxDuration = Math.max(...scenarios.map((s) => s.duration));
  const allCameras = Array.from(
    new Set(scenarios.flatMap((s) => s.cameras))
  );
  const allMicrophones = Array.from(
    new Set(scenarios.flatMap((s) => s.microphones))
  );
  const allEvents = scenarios.flatMap((s) => s.events);

  return {
    id: newId,
    name: newName,
    description: `Merged from ${scenarios.length} scenarios`,
    duration: maxDuration,
    cameras: allCameras,
    microphones: allMicrophones,
    events: allEvents.sort((a, b) => a.timestamp - b.timestamp),
    state: {
      createdAt: Date.now(),
      eventCount: allEvents.length,
      isValidated: false,
    },
  };
}

/**
 * Calculate time for all cameras to move to target positions
 * @param {VenueScenario} scenario
 * @param {number} timestamp - Start time
 * @returns {number} Estimated duration in ms
 */
export function calculateCameraMoveTime(scenario, timestamp) {
  if (!scenario) {
    throw new Error('Invalid scenario');
  }

  // Rough estimate: 90-degree pan takes ~2 seconds
  const moveEvents = getEventsByType(scenario, 'camera_move');
  let maxTime = 0;

  for (const event of moveEvents) {
    if (
      event.timestamp >= timestamp &&
      event.params?.pan !== undefined &&
      event.params?.tilt !== undefined
    ) {
      // Estimate time needed
      const panDistance = Math.abs(event.params.pan || 0);
      const tiltDistance = Math.abs(event.params.tilt || 0);
      const time = Math.max(panDistance, tiltDistance) * (2000 / 90); // 2s per 90 degrees
      maxTime = Math.max(maxTime, time);
    }
  }

  return maxTime || 1000; // Default 1 second if no moves
}

/**
 * Export scenario to simplified YAML string
 * @param {VenueScenario} scenario
 * @returns {string}
 */
export function scenarioToYAML(scenario) {
  if (!scenario) {
    throw new Error('Invalid scenario');
  }

  let yaml = `id: ${scenario.id}\n`;
  yaml += `name: ${scenario.name}\n`;
  yaml += `description: ${scenario.description}\n`;
  yaml += `duration: ${scenario.duration}\n`;
  yaml += `cameras:\n`;
  for (const cam of scenario.cameras) {
    yaml += `  - ${cam}\n`;
  }
  yaml += `microphones:\n`;
  for (const mic of scenario.microphones) {
    yaml += `  - ${mic}\n`;
  }
  yaml += `events:\n`;
  for (const event of scenario.events) {
    yaml += `  - timestamp: ${event.timestamp}\n`;
    yaml += `    type: ${event.type}\n`;
    if (event.description) {
      yaml += `    description: ${event.description}\n`;
    }
    if (Object.keys(event.params).length > 0) {
      yaml += `    params:\n`;
      for (const [key, value] of Object.entries(event.params)) {
        yaml += `      ${key}: ${value}\n`;
      }
    }
  }

  return yaml;
}
