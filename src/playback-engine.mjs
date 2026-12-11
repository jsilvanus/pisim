/**
 * Scenario Playback Engine for Real-time Dashboard Updates
 *
 * Drives dashboard visualization with frame-by-frame camera tracking,
 * smooth PTZ animations, and event triggering during scenario playback.
 * Integrates with DashboardServer for live updates.
 */

/**
 * Camera frame with position, zoom, focus
 * @typedef {Object} CameraFrame
 * @property {number} timestamp - Frame time in ms
 * @property {string} cameraId - Camera identifier
 * @property {number} pan - Pan value (0-359 degrees)
 * @property {number} tilt - Tilt value (0-180 degrees)
 * @property {number} zoom - Zoom multiplier (1.0 = wide, 10.0 = telephoto)
 * @property {number} focus - Focus distance in mm (0 = auto)
 */

/**
 * Scenario event
 * @typedef {Object} ScenarioEvent
 * @property {number} at - Time in ms from scenario start
 * @property {string} type - Event type (camera_move, audio_switch, transition, etc)
 * @property {Object} data - Event-specific data
 */

/**
 * Animation frame interpolation result
 * @typedef {Object} AnimationFrame
 * @property {string} cameraId - Camera being animated
 * @property {number} pan - Interpolated pan
 * @property {number} tilt - Interpolated tilt
 * @property {number} zoom - Interpolated zoom
 * @property {number} focus - Interpolated focus
 * @property {number} progress - Animation progress (0-1)
 * @property {boolean} complete - Animation finished
 */

/**
 * Scenario Playback Engine
 *
 * Manages frame-by-frame playback of scenarios with smooth camera animations,
 * event triggering, and real-time dashboard integration.
 */
export class ScenarioPlaybackEngine {
  constructor(dashboardServer) {
    this.dashboardServer = dashboardServer;
    this.isPlaying = false;
    this.currentTime = 0; // ms from scenario start
    this.scenarioDuration = 0;
    this.events = [];
    this.cameras = {}; // { cameraId: { frames: [], current: 0 } }
    this.animations = new Map(); // { cameraId: { from, to, duration, startTime } }
    this.eventQueue = [];
    this.frameRate = 30; // 30fps for smooth playback
    this.lastUpdateTime = 0;
    this.playbackStartTime = 0;
  }

  /**
   * Load a scenario from JSONL format
   * @param {string} scenarioPath - Path to scenario file
   * @returns {Promise<void>}
   */
  async loadScenario(scenarioPath) {
    const fs = await import('node:fs').then((m) => m.default || m);
    const { createReadStream } = fs;

    const lines = [];
    return new Promise((resolve, reject) => {
      const stream = createReadStream(scenarioPath, { encoding: 'utf-8' });
      stream.on('data', (chunk) => {
        const recordLines = chunk.toString().split('\n').filter((l) => l.trim() && !l.startsWith('#'));
        recordLines.forEach((line) => {
          try {
            const record = JSON.parse(line);
            lines.push(record);
          } catch (e) {
            // Skip invalid JSON
          }
        });
      });
      stream.on('end', () => {
        this.parseScenarioRecords(lines);
        resolve();
      });
      stream.on('error', reject);
    });
  }

  /**
   * Parse scenario records (from JSONL or object array)
   * @param {Object[]} records - Array of scenario records
   */
  parseScenarioRecords(records) {
    this.events = [];
    this.cameras = {};
    let maxTime = 0;

    for (const record of records) {
      if (record.at === undefined || record.at === null) continue;
      maxTime = Math.max(maxTime, record.at);

      // Extract camera movements
      if (record.type === 'camera_move' && record.data?.cameraId) {
        this.addCameraFrame({
          timestamp: record.at,
          cameraId: record.data.cameraId,
          pan: record.data.pan || 0,
          tilt: record.data.tilt || 0,
          zoom: record.data.zoom || 1,
          focus: record.data.focus || 0,
        });
      }

      // Track all events
      this.events.push({
        at: record.at,
        type: record.type || 'generic',
        label: record.label,
        data: record.data,
      });
    }

    this.scenarioDuration = maxTime;
    this.eventQueue = [...this.events].sort((a, b) => a.at - b.at);
  }

  /**
   * Add a camera frame to the playback timeline
   * @param {CameraFrame} frame - Camera frame data
   */
  addCameraFrame(frame) {
    const { cameraId } = frame;

    if (!this.cameras[cameraId]) {
      this.cameras[cameraId] = { frames: [] };
    }

    this.cameras[cameraId].frames.push(frame);
    this.cameras[cameraId].frames.sort((a, b) => a.timestamp - b.timestamp);
  }

  /**
   * Start scenario playback
   */
  start() {
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.currentTime = 0;
    this.playbackStartTime = Date.now();
    this.lastUpdateTime = this.playbackStartTime;

    // Update dashboard server state
    if (this.dashboardServer) {
      this.dashboardServer.updateState({
        status: 'running',
        progress: 0,
      });
    }

    this.animate();
  }

  /**
   * Pause playback
   */
  pause() {
    this.isPlaying = false;

    if (this.dashboardServer) {
      this.dashboardServer.updateState({ status: 'paused' });
    }
  }

  /**
   * Resume playback
   */
  resume() {
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.playbackStartTime = Date.now() - this.currentTime;

    if (this.dashboardServer) {
      this.dashboardServer.updateState({ status: 'running' });
    }

    this.animate();
  }

  /**
   * Stop playback and reset to beginning
   */
  stop() {
    this.isPlaying = false;
    this.currentTime = 0;
    this.playbackStartTime = 0;
    this.animations.clear();

    if (this.dashboardServer) {
      this.dashboardServer.updateState({
        status: 'idle',
        progress: 0,
      });
    }
  }

  /**
   * Seek to specific time
   * @param {number} timeMs - Time in milliseconds
   */
  seek(timeMs) {
    this.currentTime = Math.max(0, Math.min(timeMs, this.scenarioDuration));
    this.playbackStartTime = Date.now() - this.currentTime;

    if (this.dashboardServer) {
      const progress = Math.round((this.currentTime / this.scenarioDuration) * 100);
      this.dashboardServer.setProgress(progress);
    }

    // Update camera positions for current frame
    this.updateCameraPositions();
  }

  /**
   * Animation loop - called recursively during playback
   * @private
   */
  animate() {
    if (!this.isPlaying) return;

    const now = Date.now();
    this.currentTime = now - this.playbackStartTime;

    // Check if scenario is finished
    if (this.currentTime >= this.scenarioDuration) {
      this.currentTime = this.scenarioDuration;
      this.isPlaying = false;

      if (this.dashboardServer) {
        this.dashboardServer.updateState({
          status: 'idle',
          progress: 100,
        });
      }

      return;
    }

    // Update progress
    const progress = Math.round((this.currentTime / this.scenarioDuration) * 100);
    if (this.dashboardServer) {
      this.dashboardServer.setProgress(progress);
    }

    // Check and trigger queued events
    this.processEvents();

    // Update camera animations
    this.updateCameraPositions();

    // Schedule next frame
    const frameDuration = 1000 / this.frameRate;
    setTimeout(() => this.animate(), frameDuration);
  }

  /**
   * Process events that should trigger at current time
   * @private
   */
  processEvents() {
    // Find events within current time window
    const eventWindow = 50; // ms
    const relevantEvents = this.eventQueue.filter(
      (e) => e.at >= this.currentTime - eventWindow && e.at <= this.currentTime + eventWindow
    );

    for (const event of relevantEvents) {
      if (!event.triggered) {
        event.triggered = true;

        if (this.dashboardServer) {
          this.dashboardServer.addEvent({
            type: event.type,
            label: event.label,
            timestamp: this.currentTime,
            data: event.data,
          });
        }
      }
    }
  }

  /**
   * Update all camera positions based on current playback time
   * @private
   */
  updateCameraPositions() {
    for (const [cameraId, cameraData] of Object.entries(this.cameras)) {
      const frame = this.getCameraFrameAtTime(cameraId, this.currentTime);
      if (frame) {
        const animation = this.animations.get(cameraId);
        if (!animation) {
          this.startAnimation(cameraId, frame);
        }
      }

      // Update animation
      this.updateCameraAnimation(cameraId);
    }
  }

  /**
   * Find the camera frame at or closest to given time
   * @param {string} cameraId - Camera identifier
   * @param {number} timeMs - Time in milliseconds
   * @returns {CameraFrame|null}
   * @private
   */
  getCameraFrameAtTime(cameraId, timeMs) {
    const frames = this.cameras[cameraId]?.frames || [];
    if (!frames.length) return null;

    // Find the most recent frame at or before current time
    for (let i = frames.length - 1; i >= 0; i--) {
      if (frames[i].timestamp <= timeMs) {
        return frames[i];
      }
    }

    return frames[0];
  }

  /**
   * Start a camera animation to target frame
   * @param {string} cameraId - Camera identifier
   * @param {CameraFrame} targetFrame - Target camera frame
   * @private
   */
  startAnimation(cameraId, targetFrame) {
    const frames = this.cameras[cameraId]?.frames || [];
    const frameIndex = frames.indexOf(targetFrame);

    // Calculate animation duration based on distance
    let duration = 1000; // default 1 second

    if (frameIndex > 0) {
      const prevFrame = frames[frameIndex - 1];
      const timeGap = targetFrame.timestamp - prevFrame.timestamp;
      duration = Math.min(timeGap * 0.8, 2000); // 80% of gap, max 2s
    }

    // Find previous position to animate from
    const prevFrame = frameIndex > 0 ? frames[frameIndex - 1] : null;
    const fromFrame = prevFrame || {
      pan: targetFrame.pan,
      tilt: targetFrame.tilt,
      zoom: 1,
      focus: 0,
    };

    this.animations.set(cameraId, {
      from: fromFrame,
      to: targetFrame,
      duration: Math.max(duration, 300), // min 300ms
      startTime: this.currentTime,
    });
  }

  /**
   * Update camera animation for single camera
   * @param {string} cameraId - Camera identifier
   * @private
   */
  updateCameraAnimation(cameraId) {
    const animation = this.animations.get(cameraId);
    if (!animation) return;

    const elapsed = this.currentTime - animation.startTime;
    let progress = Math.min(elapsed / animation.duration, 1);

    // Ease-in-out cubic
    progress = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    // Interpolate values
    const interpolated = {
      pan: this.interpolate(animation.from.pan, animation.to.pan, progress),
      tilt: this.interpolate(animation.from.tilt, animation.to.tilt, progress),
      zoom: this.interpolate(animation.from.zoom, animation.to.zoom, progress),
      focus: this.interpolate(animation.from.focus, animation.to.focus, progress),
    };

    // Notify dashboard of update
    if (this.dashboardServer && progress >= 1) {
      // Animation complete, remove it
      this.animations.delete(cameraId);
    }
  }

  /**
   * Linear interpolation between two values
   * @param {number} from - Start value
   * @param {number} to - End value
   * @param {number} progress - Progress 0-1
   * @returns {number}
   * @private
   */
  interpolate(from, to, progress) {
    return from + (to - from) * progress;
  }

  /**
   * Get current state for JSON serialization
   * @returns {Object}
   */
  getState() {
    return {
      isPlaying: this.isPlaying,
      currentTime: Math.round(this.currentTime),
      scenarioDuration: this.scenarioDuration,
      progress: Math.round((this.currentTime / this.scenarioDuration) * 100),
      cameraCount: Object.keys(this.cameras).length,
      eventCount: this.events.length,
      activeAnimations: this.animations.size,
    };
  }

  /**
   * Reset engine to initial state
   */
  reset() {
    this.stop();
    this.events = [];
    this.cameras = {};
    this.animations.clear();
    this.eventQueue = [];
    this.scenarioDuration = 0;
    this.currentTime = 0;
  }
}

/**
 * Scenario Playback Controller
 *
 * High-level interface for scenario playback with dashboard integration.
 * Manages loading, playback, and state synchronization.
 */
export class PlaybackController {
  constructor(dashboardServer) {
    this.dashboardServer = dashboardServer;
    this.engine = new ScenarioPlaybackEngine(dashboardServer);
    this.scenarioPath = null;
  }

  /**
   * Load scenario from file
   * @param {string} path - Path to scenario JSONL file
   * @returns {Promise<void>}
   */
  async loadScenario(path) {
    this.scenarioPath = path;
    await this.engine.loadScenario(path);

    if (this.dashboardServer) {
      this.dashboardServer.updateState({
        currentScenario: path.split('/').pop(),
        events: [],
      });
    }
  }

  /**
   * Parse and load scenario from records
   * @param {Object[]} records - Scenario records
   */
  loadScenarioData(records) {
    this.engine.parseScenarioRecords(records);

    if (this.dashboardServer) {
      this.dashboardServer.updateState({
        currentScenario: 'loaded',
        events: [],
      });
    }
  }

  /**
   * Play loaded scenario
   */
  play() {
    this.engine.start();
  }

  /**
   * Pause playback
   */
  pause() {
    this.engine.pause();
  }

  /**
   * Resume from pause
   */
  resume() {
    this.engine.resume();
  }

  /**
   * Stop playback and reset
   */
  stop() {
    this.engine.stop();
  }

  /**
   * Seek to time
   * @param {number} timeMs - Time in milliseconds
   */
  seek(timeMs) {
    this.engine.seek(timeMs);
  }

  /**
   * Get playback state
   * @returns {Object}
   */
  getState() {
    return this.engine.getState();
  }

  /**
   * Get current engine for advanced control
   * @returns {ScenarioPlaybackEngine}
   */
  getEngine() {
    return this.engine;
  }
}
