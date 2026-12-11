/**
 * Scenario Recorder - Capture live broadcasts as replayable scenarios
 *
 * Records simulation events, camera movements, and audio events
 * into JSONL scenario format for later playback and analysis.
 */

/**
 * Recorded event in scenario
 * @typedef {Object} RecordedEvent
 * @property {number} at - Time in ms from recording start
 * @property {string} type - Event type
 * @property {string} label - Human-readable description
 * @property {Object} data - Event-specific data
 */

/**
 * Scenario Recorder
 *
 * Records simulation state changes into JSONL scenario files.
 * Captures camera movements, audio events, and transitions.
 */
export class ScenarioRecorder {
  constructor(config = {}) {
    this.isRecording = false;
    this.startTime = 0;
    this.events = [];
    this.venueName = config.venueName || 'Unknown Venue';
    this.scenarioName = config.scenarioName || 'Recorded Scenario';
    this.metadata = {
      recordedAt: null,
      duration: 0,
      venueName: this.venueName,
      scenarioName: this.scenarioName,
      eventCount: 0,
      cameraCount: 0,
      microphoneCount: 0,
    };
  }

  /**
   * Start recording
   */
  start() {
    if (this.isRecording) return;

    this.isRecording = true;
    this.startTime = Date.now();
    this.events = [];
    this.metadata.recordedAt = new Date().toISOString();
  }

  /**
   * Stop recording
   * @returns {RecordedEvent[]}
   */
  stop() {
    if (!this.isRecording) return [];

    this.isRecording = false;
    const duration = Date.now() - this.startTime;
    this.metadata.duration = duration;
    this.metadata.eventCount = this.events.length;

    return this.events;
  }

  /**
   * Record camera movement
   * @param {string} cameraId - Camera identifier
   * @param {Object} position - Pan, tilt, zoom, focus
   * @param {string} label - Optional event label
   */
  recordCameraMove(cameraId, position, label = null) {
    if (!this.isRecording) return;

    const elapsed = Date.now() - this.startTime;

    this.events.push({
      at: elapsed,
      type: 'camera_move',
      label: label || `Camera ${cameraId} move`,
      data: {
        cameraId,
        pan: position.pan || 0,
        tilt: position.tilt || 0,
        zoom: position.zoom || 1,
        focus: position.focus || 0,
      },
    });
  }

  /**
   * Record audio event
   * @param {string} microphoneId - Microphone identifier
   * @param {string} action - 'mute', 'unmute', 'switch'
   * @param {string} label - Optional event label
   */
  recordAudioEvent(microphoneId, action, label = null) {
    if (!this.isRecording) return;

    const elapsed = Date.now() - this.startTime;

    this.events.push({
      at: elapsed,
      type: 'audio_switch',
      label: label || `Audio ${action}`,
      data: {
        microphoneId,
        action,
      },
    });
  }

  /**
   * Record transition
   * @param {string} transitionType - 'cut', 'fade', 'wipe', etc
   * @param {number} duration - Transition duration in ms
   * @param {string} label - Optional event label
   */
  recordTransition(transitionType, duration, label = null) {
    if (!this.isRecording) return;

    const elapsed = Date.now() - this.startTime;

    this.events.push({
      at: elapsed,
      type: 'transition',
      label: label || `${transitionType} transition`,
      data: {
        transitionType,
        duration,
      },
    });
  }

  /**
   * Record generic event
   * @param {string} type - Event type
   * @param {Object} data - Event data
   * @param {string} label - Event label
   */
  recordEvent(type, data, label = '') {
    if (!this.isRecording) return;

    const elapsed = Date.now() - this.startTime;

    this.events.push({
      at: elapsed,
      type,
      label,
      data,
    });
  }

  /**
   * Export recording as JSONL string
   * @returns {string}
   */
  exportAsJsonL() {
    return this.events.map((e) => JSON.stringify(e)).join('\n');
  }

  /**
   * Export recording with metadata
   * @returns {Object}
   */
  exportWithMetadata() {
    return {
      metadata: this.metadata,
      events: this.events,
    };
  }

  /**
   * Get recording status
   * @returns {Object}
   */
  getStatus() {
    const elapsed = this.isRecording ? Date.now() - this.startTime : this.metadata.duration;

    return {
      isRecording: this.isRecording,
      elapsedTime: elapsed,
      eventCount: this.events.length,
      venueName: this.venueName,
      scenarioName: this.scenarioName,
    };
  }

  /**
   * Clear recording
   */
  clear() {
    this.events = [];
    this.isRecording = false;
    this.startTime = 0;
  }

  /**
   * Pause recording (maintain timer)
   */
  pause() {
    // Note: pausing in real recording would need to track pause time
    // For now, we just stop capturing events
    this.isRecording = false;
  }

  /**
   * Resume recording
   */
  resume() {
    if (this.events.length === 0) {
      // Fresh recording
      this.startTime = Date.now();
    }
    // Resume capturing events
    this.isRecording = true;
  }
}

/**
 * Recording Manager
 *
 * Manages multiple recordings, persistence, and replay integration.
 */
export class RecordingManager {
  constructor(config = {}) {
    this.recordingsDir = config.recordingsDir || './recordings';
    this.recordings = new Map(); // { name: ScenarioRecorder }
    this.maxRecordings = config.maxRecordings || 100;
  }

  /**
   * Create new recording
   * @param {string} name - Recording name
   * @param {Object} config - Recorder configuration
   * @returns {ScenarioRecorder}
   */
  createRecording(name, config = {}) {
    if (this.recordings.size >= this.maxRecordings) {
      throw new Error(`Max recordings (${this.maxRecordings}) reached`);
    }

    const recorder = new ScenarioRecorder({
      scenarioName: name,
      ...config,
    });

    this.recordings.set(name, recorder);
    return recorder;
  }

  /**
   * Get recording by name
   * @param {string} name - Recording name
   * @returns {ScenarioRecorder|null}
   */
  getRecording(name) {
    return this.recordings.get(name) || null;
  }

  /**
   * List all recordings
   * @returns {Object[]}
   */
  listRecordings() {
    return Array.from(this.recordings.entries()).map(([name, recorder]) => ({
      name,
      ...recorder.getStatus(),
    }));
  }

  /**
   * Delete recording
   * @param {string} name - Recording name
   * @returns {boolean}
   */
  deleteRecording(name) {
    return this.recordings.delete(name);
  }

  /**
   * Export recording as JSONL
   * @param {string} name - Recording name
   * @returns {string|null}
   */
  exportRecording(name) {
    const recorder = this.recordings.get(name);
    return recorder ? recorder.exportAsJsonL() : null;
  }

  /**
   * Export all recordings
   * @returns {Object}
   */
  exportAll() {
    const result = {};
    for (const [name, recorder] of this.recordings) {
      result[name] = recorder.exportWithMetadata();
    }
    return result;
  }

  /**
   * Import recording from JSONL
   * @param {string} name - Recording name
   * @param {string} jsonlData - JSONL data
   * @returns {ScenarioRecorder}
   */
  importRecording(name, jsonlData) {
    const recorder = this.createRecording(name);

    // Parse JSONL
    const lines = jsonlData.split('\n').filter((l) => l.trim());
    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        recorder.events.push(event);
      } catch (e) {
        // Skip invalid JSON
      }
    }

    recorder.metadata.eventCount = recorder.events.length;
    if (recorder.events.length > 0) {
      recorder.metadata.duration = recorder.events[recorder.events.length - 1].at;
    }

    return recorder;
  }

  /**
   * Merge multiple recordings
   * @param {string[]} names - Recording names to merge
   * @param {string} resultName - Name for merged recording
   * @returns {ScenarioRecorder|null}
   */
  mergeRecordings(names, resultName) {
    const recordings = names.map((n) => this.recordings.get(n)).filter((r) => r);

    if (recordings.length === 0) return null;

    const merged = this.createRecording(resultName);
    let timeOffset = 0;

    for (const rec of recordings) {
      for (const event of rec.events) {
        merged.events.push({
          ...event,
          at: event.at + timeOffset,
        });
      }
      timeOffset += rec.metadata.duration;
    }

    merged.metadata.duration = timeOffset;
    merged.metadata.eventCount = merged.events.length;

    return merged;
  }

  /**
   * Clone recording
   * @param {string} sourceName - Source recording name
   * @param {string} destName - Destination recording name
   * @returns {ScenarioRecorder|null}
   */
  cloneRecording(sourceName, destName) {
    const source = this.recordings.get(sourceName);
    if (!source) return null;

    const dest = this.createRecording(destName);
    dest.events = JSON.parse(JSON.stringify(source.events));
    dest.metadata = JSON.parse(JSON.stringify(source.metadata));

    return dest;
  }

  /**
   * Get recording statistics
   * @param {string} name - Recording name
   * @returns {Object|null}
   */
  getRecordingStats(name) {
    const recorder = this.recordings.get(name);
    if (!recorder) return null;

    const events = recorder.events;
    const eventTypes = {};
    let totalTime = 0;

    for (const event of events) {
      eventTypes[event.type] = (eventTypes[event.type] || 0) + 1;
      totalTime = Math.max(totalTime, event.at);
    }

    return {
      name,
      duration: totalTime,
      eventCount: events.length,
      eventTypes,
      averageEventInterval: events.length > 0 ? totalTime / events.length : 0,
    };
  }

  /**
   * Clear all recordings
   */
  clearAll() {
    this.recordings.clear();
  }
}
