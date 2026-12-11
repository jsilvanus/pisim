/**
 * Multi-Venue Monitoring System
 *
 * Tracks and aggregates simulation state across multiple venues,
 * enabling real-time monitoring of parallel venue operations.
 */

/**
 * Venue monitoring record
 * @typedef {Object} VenueMonitor
 * @property {string} venueId - Unique venue identifier
 * @property {string} name - Venue display name
 * @property {string} status - Current status (idle, ready, running, paused, complete)
 * @property {string} currentScenario - Active scenario name
 * @property {number} progress - Playback progress (0-100)
 * @property {number} uptime - Time venue has been active (ms)
 * @property {number} eventCount - Total events processed
 * @property {number} cameraCount - Number of cameras in venue
 * @property {number} microphoneCount - Number of microphones
 * @property {number} lastUpdate - Timestamp of last state change
 * @property {Object[]} recentEvents - Last N events
 */

/**
 * Multi-Venue Monitor
 *
 * Aggregates simulation data from multiple venues and provides
 * unified monitoring interface for broadcast operations.
 */
export class MultiVenueMonitor {
  constructor(config = {}) {
    this.maxEventHistory = config.maxEventHistory || 100;
    this.venues = new Map(); // { venueId: VenueMonitor }
    this.startTime = Date.now();
    this.eventLog = []; // Global event log across all venues
    this.aggregateStats = {
      totalVenues: 0,
      activeVenues: 0,
      totalEvents: 0,
      totalProgress: 0,
    };
  }

  /**
   * Register a venue for monitoring
   * @param {string} venueId - Unique venue identifier
   * @param {Object} config - Venue configuration
   * @returns {VenueMonitor}
   */
  registerVenue(venueId, config = {}) {
    if (this.venues.has(venueId)) {
      return this.venues.get(venueId);
    }

    const venue = {
      venueId,
      name: config.name || venueId,
      status: 'idle',
      currentScenario: null,
      progress: 0,
      uptime: 0,
      eventCount: 0,
      cameraCount: config.cameras?.length || 0,
      microphoneCount: config.microphones?.length || 0,
      lastUpdate: Date.now(),
      recentEvents: [],
      startTime: null,
    };

    this.venues.set(venueId, venue);
    this.aggregateStats.totalVenues = this.venues.size;

    return venue;
  }

  /**
   * Unregister a venue
   * @param {string} venueId - Venue identifier
   */
  unregisterVenue(venueId) {
    this.venues.delete(venueId);
    this.aggregateStats.totalVenues = this.venues.size;
  }

  /**
   * Update venue state
   * @param {string} venueId - Venue identifier
   * @param {Object} update - State update
   */
  updateVenueState(venueId, update) {
    let venue = this.venues.get(venueId);
    if (!venue) {
      venue = this.registerVenue(venueId);
    }

    // Track uptime
    if (update.status === 'running' && venue.status !== 'running') {
      venue.startTime = Date.now();
    }
    if (update.status !== 'running' && venue.startTime) {
      venue.uptime += Date.now() - venue.startTime;
      venue.startTime = null;
    }

    // Update venue fields
    Object.assign(venue, update);
    venue.lastUpdate = Date.now();

    // Update active count
    this.updateActiveVenueCount();
  }

  /**
   * Add event to venue event log
   * @param {string} venueId - Venue identifier
   * @param {Object} event - Event data
   */
  addVenueEvent(venueId, event) {
    let venue = this.venues.get(venueId);
    if (!venue) {
      venue = this.registerVenue(venueId);
    }

    // Add to venue recent events (keep last N)
    venue.recentEvents.push({
      timestamp: Date.now(),
      ...event,
    });

    if (venue.recentEvents.length > this.maxEventHistory) {
      venue.recentEvents.shift();
    }

    venue.eventCount++;
    this.aggregateStats.totalEvents++;

    // Add to global event log
    this.eventLog.push({
      venueId,
      timestamp: Date.now(),
      ...event,
    });

    // Keep global log bounded
    if (this.eventLog.length > this.maxEventHistory * this.venues.size) {
      this.eventLog = this.eventLog.slice(-this.maxEventHistory * this.venues.size);
    }
  }

  /**
   * Get venue monitoring data
   * @param {string} venueId - Venue identifier
   * @returns {VenueMonitor|null}
   */
  getVenue(venueId) {
    const venue = this.venues.get(venueId);
    if (!venue) return null;

    return {
      ...venue,
      currentUptime: venue.startTime ? Date.now() - venue.startTime + venue.uptime : venue.uptime,
    };
  }

  /**
   * Get all venues
   * @returns {VenueMonitor[]}
   */
  getAllVenues() {
    return Array.from(this.venues.values()).map((venue) => ({
      ...venue,
      currentUptime: venue.startTime ? Date.now() - venue.startTime + venue.uptime : venue.uptime,
    }));
  }

  /**
   * Get venues filtered by status
   * @param {string} status - Status filter
   * @returns {VenueMonitor[]}
   */
  getVenuesByStatus(status) {
    return this.getAllVenues().filter((v) => v.status === status);
  }

  /**
   * Get aggregate statistics
   * @returns {Object}
   */
  getAggregateStats() {
    const venues = this.getAllVenues();
    const totalProgress = venues.reduce((sum, v) => sum + v.progress, 0);

    return {
      totalVenues: venues.length,
      activeVenues: venues.filter((v) => v.status === 'running').length,
      totalEvents: this.aggregateStats.totalEvents,
      averageProgress: venues.length ? Math.round(totalProgress / venues.length) : 0,
      totalUptime: Array.from(this.venues.values()).reduce((sum, v) => {
        return sum + (v.startTime ? Date.now() - v.startTime + v.uptime : v.uptime);
      }, 0),
      venueSummary: venues.map((v) => ({
        venueId: v.venueId,
        name: v.name,
        status: v.status,
        progress: v.progress,
        events: v.eventCount,
      })),
    };
  }

  /**
   * Get venue comparison metrics
   * @returns {Object}
   */
  getVenueComparison() {
    const venues = this.getAllVenues();

    return {
      byStatus: {
        idle: venues.filter((v) => v.status === 'idle').length,
        ready: venues.filter((v) => v.status === 'ready').length,
        running: venues.filter((v) => v.status === 'running').length,
        paused: venues.filter((v) => v.status === 'paused').length,
        complete: venues.filter((v) => v.status === 'complete').length,
      },
      byProgress: {
        notStarted: venues.filter((v) => v.progress === 0).length,
        inProgress: venues.filter((v) => v.progress > 0 && v.progress < 100).length,
        complete: venues.filter((v) => v.progress === 100).length,
      },
      eventStats: {
        total: this.aggregateStats.totalEvents,
        average: this.aggregateStats.totalEvents / venues.length,
        max: Math.max(...venues.map((v) => v.eventCount), 0),
        min: Math.min(...venues.map((v) => v.eventCount), 0),
      },
    };
  }

  /**
   * Get recent cross-venue events
   * @param {number} limit - Maximum events to return
   * @returns {Object[]}
   */
  getRecentEvents(limit = 50) {
    return this.eventLog.slice(-limit).reverse();
  }

  /**
   * Get venue timeline (state changes over time)
   * @param {string} venueId - Venue identifier
   * @returns {Object[]}
   */
  getVenueTimeline(venueId) {
    const venue = this.getVenue(venueId);
    if (!venue) return [];

    return venue.recentEvents;
  }

  /**
   * Check venue health
   * @param {string} venueId - Venue identifier
   * @returns {Object}
   */
  checkVenueHealth(venueId) {
    const venue = this.getVenue(venueId);
    if (!venue) {
      return { healthy: false, reason: 'Venue not found' };
    }

    const timeSinceUpdate = Date.now() - venue.lastUpdate;
    const isStale = timeSinceUpdate > 30000; // 30 second timeout

    return {
      healthy: !isStale && venue.status !== 'error',
      staleness: timeSinceUpdate,
      status: venue.status,
      progress: venue.progress,
      lastUpdate: new Date(venue.lastUpdate).toISOString(),
    };
  }

  /**
   * Reset all venues
   */
  resetAll() {
    this.venues.clear();
    this.eventLog = [];
    this.aggregateStats = {
      totalVenues: 0,
      activeVenues: 0,
      totalEvents: 0,
      totalProgress: 0,
    };
  }

  /**
   * Reset specific venue
   * @param {string} venueId - Venue identifier
   */
  resetVenue(venueId) {
    const venue = this.venues.get(venueId);
    if (venue) {
      venue.status = 'idle';
      venue.progress = 0;
      venue.currentScenario = null;
      venue.uptime = 0;
      venue.eventCount = 0;
      venue.recentEvents = [];
      venue.lastUpdate = Date.now();
    }
  }

  /**
   * Update active venue count
   * @private
   */
  updateActiveVenueCount() {
    this.aggregateStats.activeVenues = Array.from(this.venues.values()).filter(
      (v) => v.status === 'running'
    ).length;
  }

  /**
   * Get system overview for dashboard
   * @returns {Object}
   */
  getSystemOverview() {
    const stats = this.getAggregateStats();
    const comparison = this.getVenueComparison();
    const uptime = Date.now() - this.startTime;

    return {
      systemUptime: uptime,
      timestamp: Date.now(),
      venues: stats,
      comparison,
      recentEvents: this.getRecentEvents(20),
      health: {
        staleVenues: this.getAllVenues().filter((v) => {
          const timeSinceUpdate = Date.now() - v.lastUpdate;
          return timeSinceUpdate > 30000;
        }).length,
      },
    };
  }
}

/**
 * Venue Coordinator
 *
 * Coordinates playback across multiple venues with
 * synchronization and cross-venue event handling.
 */
export class VenueCoordinator {
  constructor(dashboardServer) {
    this.dashboardServer = dashboardServer;
    this.monitor = new MultiVenueMonitor();
    this.playbackControllers = new Map(); // { venueId: PlaybackController }
    this.syncMode = 'independent'; // independent, synchronized, master-slave
    this.masterVenue = null;
  }

  /**
   * Register venue and playback controller
   * @param {string} venueId - Venue identifier
   * @param {Object} config - Venue config
   * @param {PlaybackController} controller - Playback controller
   */
  registerVenue(venueId, config, controller) {
    this.monitor.registerVenue(venueId, config);
    this.playbackControllers.set(venueId, controller);
  }

  /**
   * Synchronize playback across venues
   * @param {string} operation - 'play', 'pause', 'stop', 'seek'
   * @param {any} param - Operation parameter (time for seek)
   */
  synchronizePlayback(operation, param) {
    for (const [venueId, controller] of this.playbackControllers) {
      switch (operation) {
        case 'play':
          controller.play();
          break;
        case 'pause':
          controller.pause();
          break;
        case 'stop':
          controller.stop();
          break;
        case 'seek':
          controller.seek(param);
          break;
      }
    }

    if (this.dashboardServer) {
      this.dashboardServer.addEvent({
        type: 'coordination',
        operation,
        venues: this.playbackControllers.size,
      });
    }
  }

  /**
   * Get venue monitoring data
   * @returns {Object}
   */
  getMonitoringData() {
    return this.monitor.getSystemOverview();
  }

  /**
   * Update venue state from playback controller
   * @param {string} venueId - Venue identifier
   */
  updateVenueState(venueId) {
    const controller = this.playbackControllers.get(venueId);
    if (!controller) return;

    const state = controller.getState();
    this.monitor.updateVenueState(venueId, {
      status: this.getPlaybackStatus(state),
      progress: state.progress,
      currentScenario: state.currentScenario || 'unknown',
    });
  }

  /**
   * Get playback status from engine state
   * @private
   */
  getPlaybackStatus(state) {
    if (state.isPlaying) return 'running';
    if (state.progress === 100) return 'complete';
    if (state.progress > 0) return 'paused';
    return 'idle';
  }
}
