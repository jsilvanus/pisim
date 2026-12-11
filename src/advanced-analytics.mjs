/**
 * Batch Scenario Player - Play multiple scenarios sequentially
 *
 * Manages playback of scenario batches with cross-scenario
 * coordination and results aggregation.
 */

/**
 * Batch Scenario Player
 *
 * Plays multiple scenarios in sequence with progress tracking.
 */
export class BatchScenarioPlayer {
  constructor(config = {}) {
    this.scenarios = []; // { name, controller, duration, status }
    this.currentIndex = 0;
    this.isRunning = false;
    this.startTime = 0;
    this.results = [];
    this.onScenarioComplete = config.onScenarioComplete || null;
    this.onBatchComplete = config.onBatchComplete || null;
  }

  /**
   * Add scenario to batch
   * @param {string} name - Scenario name
   * @param {PlaybackController} controller - Controller instance
   */
  addScenario(name, controller) {
    this.scenarios.push({
      name,
      controller,
      duration: controller.getState().scenarioDuration,
      status: 'pending',
      result: null,
    });
  }

  /**
   * Add multiple scenarios
   * @param {Array} scenarioList - Array of {name, controller}
   */
  addScenarios(scenarioList) {
    for (const { name, controller } of scenarioList) {
      this.addScenario(name, controller);
    }
  }

  /**
   * Start batch playback
   */
  async start() {
    if (this.isRunning) return;

    this.isRunning = true;
    this.currentIndex = 0;
    this.startTime = Date.now();
    this.results = [];

    for (let i = 0; i < this.scenarios.length; i++) {
      this.currentIndex = i;
      await this.playScenario(this.scenarios[i]);
    }

    this.isRunning = false;
    if (this.onBatchComplete) {
      this.onBatchComplete(this.getBatchResults());
    }
  }

  /**
   * Play single scenario
   * @private
   */
  async playScenario(scenario) {
    scenario.status = 'running';
    const startTime = Date.now();

    return new Promise((resolve) => {
      scenario.controller.play();

      const checkCompletion = () => {
        const state = scenario.controller.getState();

        if (state.isPlaying === false && state.progress === 100) {
          scenario.status = 'complete';
          scenario.result = {
            name: scenario.name,
            duration: Date.now() - startTime,
            progress: state.progress,
            eventCount: state.eventCount,
          };

          if (this.onScenarioComplete) {
            this.onScenarioComplete(scenario.result);
          }

          resolve();
        } else if (!this.isRunning) {
          scenario.status = 'stopped';
          resolve();
        } else {
          // Check again soon
          setTimeout(checkCompletion, 100);
        }
      };

      checkCompletion();
    });
  }

  /**
   * Stop batch playback
   */
  stop() {
    this.isRunning = false;

    for (const scenario of this.scenarios) {
      if (scenario.status === 'running') {
        scenario.controller.stop();
        scenario.status = 'stopped';
      }
    }
  }

  /**
   * Pause current scenario
   */
  pause() {
    if (this.currentIndex < this.scenarios.length) {
      this.scenarios[this.currentIndex].controller.pause();
    }
  }

  /**
   * Resume current scenario
   */
  resume() {
    if (this.currentIndex < this.scenarios.length) {
      this.scenarios[this.currentIndex].controller.resume();
    }
  }

  /**
   * Get batch status
   * @returns {Object}
   */
  getStatus() {
    const totalDuration = this.scenarios.reduce((sum, s) => sum + s.duration, 0);
    const completedCount = this.scenarios.filter((s) => s.status === 'complete').length;
    const elapsedTime = this.isRunning ? Date.now() - this.startTime : 0;

    return {
      isRunning: this.isRunning,
      scenarioCount: this.scenarios.length,
      currentIndex: this.currentIndex,
      completedCount,
      totalDuration,
      elapsedTime,
      progress: this.scenarios.length > 0 ? Math.round((completedCount / this.scenarios.length) * 100) : 0,
    };
  }

  /**
   * Get batch results
   * @returns {Object}
   */
  getBatchResults() {
    const duration = Date.now() - this.startTime;
    const totalDuration = this.scenarios.reduce((sum, s) => sum + (s.result?.duration || 0), 0);
    const averageDuration = this.scenarios.length > 0 ? totalDuration / this.scenarios.length : 0;

    return {
      totalScenarios: this.scenarios.length,
      completedScenarios: this.scenarios.filter((s) => s.status === 'complete').length,
      batchDuration: duration,
      totalScenarioDuration: totalDuration,
      averageScenarioDuration: Math.round(averageDuration),
      results: this.scenarios.map((s) => s.result),
      success: this.scenarios.every((s) => s.status === 'complete'),
    };
  }
}

/**
 * Advanced Analytics Engine
 *
 * Analyzes scenarios and playback results for insights and patterns.
 */
export class AnalyticsEngine {
  constructor() {
    this.scenarios = new Map(); // { name: analysis }
    this.playbackSessions = []; // History of playback results
  }

  /**
   * Analyze scenario structure
   * @param {string} name - Scenario name
   * @param {Object[]} events - Scenario events
   * @returns {Object}
   */
  analyzeScenarioStructure(name, events) {
    if (events.length === 0) {
      return { name, eventCount: 0, structure: {} };
    }

    const structure = {
      eventTypes: {},
      eventTypeSequence: [],
      avgEventInterval: 0,
      longestGap: 0,
      shortestGap: Infinity,
    };

    // Analyze event types
    for (const event of events) {
      structure.eventTypes[event.type] = (structure.eventTypes[event.type] || 0) + 1;
      structure.eventTypeSequence.push(event.type);
    }

    // Calculate gaps
    const gaps = [];
    for (let i = 1; i < events.length; i++) {
      const gap = events[i].at - events[i - 1].at;
      gaps.push(gap);
      structure.longestGap = Math.max(structure.longestGap, gap);
      structure.shortestGap = Math.min(structure.shortestGap, gap);
    }

    structure.avgEventInterval = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;

    this.scenarios.set(name, structure);

    return {
      name,
      eventCount: events.length,
      duration: events.length > 0 ? events[events.length - 1].at : 0,
      structure,
    };
  }

  /**
   * Compare two scenarios
   * @param {string} name1 - First scenario name
   * @param {string} name2 - Second scenario name
   * @returns {Object}
   */
  compareScenarios(name1, name2) {
    const s1 = this.scenarios.get(name1);
    const s2 = this.scenarios.get(name2);

    if (!s1 || !s2) {
      return { error: 'One or both scenarios not found' };
    }

    // Find common event types
    const types1 = new Set(Object.keys(s1.eventTypes));
    const types2 = new Set(Object.keys(s2.eventTypes));
    const commonTypes = new Set([...types1].filter((x) => types2.has(x)));
    const uniqueTo1 = new Set([...types1].filter((x) => !types2.has(x)));
    const uniqueTo2 = new Set([...types2].filter((x) => !types1.has(x)));

    return {
      scenario1: name1,
      scenario2: name2,
      eventTypeSimilarity: commonTypes.size / Math.max(types1.size, types2.size),
      commonEventTypes: Array.from(commonTypes),
      uniqueToFirst: Array.from(uniqueTo1),
      uniqueToSecond: Array.from(uniqueTo2),
    };
  }

  /**
   * Detect patterns in scenario
   * @param {string} name - Scenario name
   * @returns {Object}
   */
  detectPatterns(name) {
    const scenario = this.scenarios.get(name);
    if (!scenario) return null;

    const patterns = {
      repeatingSequences: [],
      commonIntervals: {},
      eventClusters: [],
    };

    // Find repeating sequences in event types
    const seq = scenario.eventTypeSequence;
    for (let len = 2; len <= Math.min(5, seq.length / 2); len++) {
      const counts = {};
      for (let i = 0; i <= seq.length - len; i++) {
        const subseq = seq.slice(i, i + len).join(',');
        counts[subseq] = (counts[subseq] || 0) + 1;
      }

      for (const [subseq, count] of Object.entries(counts)) {
        if (count > 1) {
          patterns.repeatingSequences.push({
            sequence: subseq.split(','),
            occurrences: count,
          });
        }
      }
    }

    return patterns;
  }

  /**
   * Calculate scenario similarity
   * @param {Object[]} events1 - First scenario events
   * @param {Object[]} events2 - Second scenario events
   * @returns {number}
   */
  calculateSimilarity(events1, events2) {
    if (events1.length === 0 || events2.length === 0) return 0;

    const getSignature = (events) => {
      const types = events.map((e) => e.type);
      return types.join(',');
    };

    const sig1 = getSignature(events1);
    const sig2 = getSignature(events2);

    // Simple string similarity using longest common subsequence
    const lcs = this.longestCommonSubsequence(sig1, sig2);
    return (lcs * 2) / (sig1.length + sig2.length);
  }

  /**
   * Calculate longest common subsequence
   * @private
   */
  longestCommonSubsequence(s1, s2) {
    const m = s1.length;
    const n = s2.length;
    const dp = Array(m + 1)
      .fill(0)
      .map(() => Array(n + 1).fill(0));

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (s1[i - 1] === s2[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }

    return dp[m][n];
  }

  /**
   * Record playback session
   * @param {Object} result - Playback result
   */
  recordSession(result) {
    this.playbackSessions.push({
      timestamp: Date.now(),
      ...result,
    });
  }

  /**
   * Get session statistics
   * @returns {Object}
   */
  getSessionStatistics() {
    if (this.playbackSessions.length === 0) {
      return { sessions: 0 };
    }

    const durations = this.playbackSessions.map((s) => s.duration || 0);
    const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length;

    return {
      sessions: this.playbackSessions.length,
      averageDuration: Math.round(avgDuration),
      minDuration: Math.min(...durations),
      maxDuration: Math.max(...durations),
      successRate: (
        (this.playbackSessions.filter((s) => s.success).length / this.playbackSessions.length) *
        100
      ).toFixed(1),
    };
  }

  /**
   * Generate report
   * @returns {Object}
   */
  generateReport() {
    return {
      scenariosAnalyzed: this.scenarios.size,
      playbackSessions: this.playbackSessions.length,
      sessionStats: this.getSessionStatistics(),
      scenarios: Array.from(this.scenarios.entries()).map(([name, structure]) => ({
        name,
        ...structure,
      })),
    };
  }
}
