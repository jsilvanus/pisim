/**
 * Scenario Optimization - Analyze and improve scenarios
 *
 * Optimize scenarios for performance, reduce redundancy,
 * analyze patterns, and suggest improvements.
 */

/**
 * Scenario Optimizer
 *
 * Analyzes and optimizes scenarios for efficiency and performance.
 */
export class ScenarioOptimizer {
  constructor(events = []) {
    this.events = events;
  }

  /**
   * Analyze scenario performance characteristics
   * @returns {Object}
   */
  analyzePerformance() {
    if (this.events.length === 0) {
      return {
        totalEvents: 0,
        duration: 0,
        eventDensity: 0,
        averageInterval: 0,
        bottlenecks: [],
      };
    }

    // Calculate metrics
    const duration = this.events[this.events.length - 1].at;
    const eventDensity = (this.events.length / (duration + 1)) * 1000; // events per second
    const intervals = [];

    for (let i = 1; i < this.events.length; i++) {
      intervals.push(this.events[i].at - this.events[i - 1].at);
    }

    const avgInterval = intervals.length > 0 ? intervals.reduce((a, b) => a + b, 0) / intervals.length : 0;

    // Find bottlenecks (many events in short time)
    const bottlenecks = [];
    for (let i = 0; i < this.events.length - 1; i++) {
      const timeGap = this.events[i + 1].at - this.events[i].at;
      if (timeGap < 50) {
        // Events closer than 50ms
        bottlenecks.push({
          startTime: this.events[i].at,
          eventCount: 2,
          timeGap,
        });
      }
    }

    return {
      totalEvents: this.events.length,
      duration,
      eventDensity: Math.round(eventDensity * 100) / 100,
      averageInterval: Math.round(avgInterval * 100) / 100,
      minInterval: Math.min(...intervals),
      maxInterval: Math.max(...intervals),
      bottlenecks,
    };
  }

  /**
   * Detect and remove redundant events
   * @returns {Object}
   */
  removeRedundancy() {
    const removed = [];
    let filtered = [...this.events];

    // Remove consecutive camera moves with same target
    for (let i = filtered.length - 1; i > 0; i--) {
      const current = filtered[i];
      const prev = filtered[i - 1];

      if (
        current.type === 'camera_move' &&
        prev.type === 'camera_move' &&
        current.data.cameraId === prev.data.cameraId
      ) {
        // Keep only the last one
        const timeGap = current.at - prev.at;
        if (timeGap < 1000) {
          // Within 1 second
          removed.push({
            index: i - 1,
            reason: 'Redundant camera move',
            event: prev,
          });
          filtered.splice(i - 1, 1);
        }
      }
    }

    return {
      originalCount: this.events.length,
      optimizedCount: filtered.length,
      removed,
      events: filtered,
    };
  }

  /**
   * Merge nearby events of same type
   * @param {number} timeWindow - Time window in ms
   * @returns {Object}
   */
  mergeSimilarEvents(timeWindow = 500) {
    const merged = [];
    let merged_count = 0;
    let i = 0;

    while (i < this.events.length) {
      const current = this.events[i];
      let j = i + 1;

      // Find all events within timeWindow of same type
      while (j < this.events.length && this.events[j].at - current.at <= timeWindow &&
             this.events[j].type === current.type) {
        j++;
      }

      if (j > i + 1) {
        // Multiple events found, merge them
        const events_to_merge = this.events.slice(i, j);
        const merged_event = this.mergeEventGroup(events_to_merge);
        merged.push(merged_event);
        merged_count += j - i - 1;
      } else {
        merged.push(current);
      }

      i = j;
    }

    return {
      originalCount: this.events.length,
      optimizedCount: merged.length,
      merged_count,
      events: merged,
    };
  }

  /**
   * Merge a group of events into single event
   * @private
   */
  mergeEventGroup(events) {
    if (events.length === 0) return null;

    const first = events[0];
    const last = events[events.length - 1];

    // For camera moves, use final position
    if (first.type === 'camera_move') {
      return {
        at: first.at,
        type: first.type,
        label: `Merged ${events.length} camera moves`,
        data: {
          ...last.data,
        },
      };
    }

    // For other types, return first
    return first;
  }

  /**
   * Normalize timing to fixed intervals
   * @param {number} interval - Target interval in ms
   * @returns {Object}
   */
  normalizeToInterval(interval = 1000) {
    const normalized = this.events.map((event, index) => ({
      ...event,
      at: index * interval,
    }));

    return {
      originalCount: this.events.length,
      optimizedCount: normalized.length,
      interval,
      events: normalized,
    };
  }

  /**
   * Compress scenario by removing slow periods
   * @param {number} minActivity - Minimum activity level
   * @returns {Object}
   */
  compressIdlePeriods(minActivity = 1000) {
    if (this.events.length < 2) return { events: this.events };

    const compressed = [this.events[0]];
    let lastEventTime = this.events[0].at;

    for (let i = 1; i < this.events.length; i++) {
      const event = this.events[i];
      const timeSinceLastEvent = event.at - lastEventTime;

      if (timeSinceLastEvent > minActivity) {
        // Skip this idle period, compress time
        const prevEvent = compressed[compressed.length - 1];
        event.at = prevEvent.at + minActivity;
      }

      compressed.push(event);
      lastEventTime = event.at;
    }

    return {
      originalDuration: this.events[this.events.length - 1].at,
      compressedDuration: compressed[compressed.length - 1].at,
      savedTime: this.events[this.events.length - 1].at - compressed[compressed.length - 1].at,
      events: compressed,
    };
  }

  /**
   * Get optimization suggestions
   * @returns {string[]}
   */
  getSuggestions() {
    const suggestions = [];
    const perf = this.analyzePerformance();

    if (this.events.length === 0) {
      suggestions.push('Scenario is empty - add events to improve it');
      return suggestions;
    }

    // Check event density
    if (perf.eventDensity > 20) {
      suggestions.push(`High event density (${perf.eventDensity} events/sec) - consider merging nearby events`);
    }

    if (perf.eventDensity < 1) {
      suggestions.push(`Low event density (${perf.eventDensity} events/sec) - scenario may be too sparse`);
    }

    // Check for bottlenecks
    if (perf.bottlenecks.length > 0) {
      suggestions.push(`${perf.bottlenecks.length} bottlenecks detected - events too close together`);
    }

    // Check for redundancy
    const redundancy = this.removeRedundancy();
    if (redundancy.removed.length > 0) {
      suggestions.push(`${redundancy.removed.length} redundant events found - could be optimized`);
    }

    // Check interval consistency
    if (perf.minInterval < 50 && perf.maxInterval > 2000) {
      suggestions.push('Inconsistent event intervals - consider normalizing timing');
    }

    return suggestions;
  }

  /**
   * Recommend optimization strategy
   * @returns {Object}
   */
  recommendOptimizations() {
    const recommendations = [];
    const perf = this.analyzePerformance();

    // High density
    if (perf.eventDensity > 20) {
      recommendations.push({
        optimization: 'mergeSimilarEvents',
        reason: 'High event density',
        estimatedReduction: Math.round(this.events.length * 0.2),
        timeWindow: 500,
      });
    }

    // Idle periods
    if (perf.maxInterval > 5000) {
      recommendations.push({
        optimization: 'compressIdlePeriods',
        reason: 'Large idle periods detected',
        estimatedTimeReduction: perf.maxInterval * 0.5,
        minActivity: 1000,
      });
    }

    // Redundancy
    const redundancy = this.removeRedundancy();
    if (redundancy.removed.length > this.events.length * 0.1) {
      recommendations.push({
        optimization: 'removeRedundancy',
        reason: 'Significant redundancy detected',
        estimatedReduction: redundancy.removed.length,
      });
    }

    return recommendations;
  }

  /**
   * Apply optimization
   * @param {string} optimization - Optimization type
   * @param {Object} params - Parameters
   * @returns {Object}
   */
  applyOptimization(optimization, params = {}) {
    switch (optimization) {
      case 'removeRedundancy':
        return this.removeRedundancy();
      case 'mergeSimilarEvents':
        return this.mergeSimilarEvents(params.timeWindow || 500);
      case 'normalizeToInterval':
        return this.normalizeToInterval(params.interval || 1000);
      case 'compressIdlePeriods':
        return this.compressIdlePeriods(params.minActivity || 1000);
      default:
        throw new Error(`Unknown optimization: ${optimization}`);
    }
  }

  /**
   * Get scenario complexity score
   * @returns {Object}
   */
  getComplexityScore() {
    const perf = this.analyzePerformance();
    const stats = this.analyzePerformance();

    // Calculate complexity factors
    let score = 0;

    // Event count (normalized to 0-30 points)
    score += Math.min((this.events.length / 100) * 30, 30);

    // Event density (normalized to 0-30 points)
    score += Math.min((perf.eventDensity / 10) * 30, 30);

    // Timing complexity (normalized to 0-20 points)
    const intervalVariance = perf.maxInterval - perf.minInterval;
    score += Math.min((intervalVariance / 10000) * 20, 20);

    // Event type diversity (normalized to 0-20 points)
    const eventTypes = new Set(this.events.map((e) => e.type));
    score += Math.min(((eventTypes.size / 10) * 20), 20);

    return {
      score: Math.round(score),
      level: score < 25 ? 'Simple' : score < 50 ? 'Moderate' : score < 75 ? 'Complex' : 'Very Complex',
      breakdown: {
        eventCount: Math.min((this.events.length / 100) * 30, 30),
        eventDensity: Math.min((perf.eventDensity / 10) * 30, 30),
        timingComplexity: Math.min((intervalVariance / 10000) * 20, 20),
        eventDiversity: Math.min(((eventTypes.size / 10) * 20), 20),
      },
    };
  }
}
