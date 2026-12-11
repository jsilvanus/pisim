/**
 * Scenario Editor - Modify and optimize existing scenarios
 *
 * Edit scenario events, adjust timing, merge events, and
 * validate scenarios for correctness.
 */

/**
 * Scenario Editor
 *
 * Edit scenario events with validation and consistency checking.
 */
export class ScenarioEditor {
  constructor(events = []) {
    this.events = [...events];
    this.history = []; // Undo history
    this.maxHistory = 50;
  }

  /**
   * Add event to scenario
   * @param {Object} event - Event to add
   * @param {number} index - Insert position (optional)
   */
  addEvent(event, index = null) {
    this.saveToHistory();

    if (index !== null) {
      this.events.splice(index, 0, event);
    } else {
      this.events.push(event);
    }

    this.sortByTime();
  }

  /**
   * Remove event at index
   * @param {number} index - Event index
   */
  removeEvent(index) {
    if (index < 0 || index >= this.events.length) {
      throw new Error('Invalid event index');
    }

    this.saveToHistory();
    this.events.splice(index, 1);
  }

  /**
   * Update event at index
   * @param {number} index - Event index
   * @param {Object} updates - Fields to update
   */
  updateEvent(index, updates) {
    if (index < 0 || index >= this.events.length) {
      throw new Error('Invalid event index');
    }

    this.saveToHistory();
    this.events[index] = { ...this.events[index], ...updates };
  }

  /**
   * Shift all events after index by time delta
   * @param {number} startIndex - Start index
   * @param {number} timeDelta - Time delta in ms
   */
  shiftTiming(startIndex, timeDelta) {
    this.saveToHistory();

    for (let i = startIndex; i < this.events.length; i++) {
      this.events[i].at = Math.max(0, this.events[i].at + timeDelta);
    }

    this.sortByTime();
  }

  /**
   * Scale timing (speed up/slow down)
   * @param {number} factor - Scale factor (1.0 = no change, 2.0 = 2x speed)
   * @param {number} startIndex - Start index (optional)
   */
  scaleTiming(factor, startIndex = 0) {
    this.saveToHistory();

    for (let i = startIndex; i < this.events.length; i++) {
      this.events[i].at = Math.round(this.events[i].at * factor);
    }

    this.sortByTime();
  }

  /**
   * Duplicate event
   * @param {number} index - Event index
   * @param {number} count - Number of duplicates
   * @param {number} timeDelta - Time between duplicates
   */
  duplicateEvent(index, count = 1, timeDelta = 1000) {
    if (index < 0 || index >= this.events.length) {
      throw new Error('Invalid event index');
    }

    this.saveToHistory();

    const event = this.events[index];
    let currentTime = event.at + timeDelta;

    for (let i = 0; i < count; i++) {
      this.events.push({
        ...event,
        at: currentTime,
      });
      currentTime += timeDelta;
    }

    this.sortByTime();
  }

  /**
   * Merge similar events
   * @param {number} timeWindow - Merge events within this time window (ms)
   * @returns {number} - Number of events merged
   */
  mergeNearbyEvents(timeWindow = 100) {
    this.saveToHistory();

    let merged = 0;
    let i = 0;

    while (i < this.events.length - 1) {
      const current = this.events[i];
      const next = this.events[i + 1];

      if (
        next.at - current.at <= timeWindow &&
        current.type === next.type &&
        JSON.stringify(current.data) === JSON.stringify(next.data)
      ) {
        // Keep first, remove second
        this.events.splice(i + 1, 1);
        merged++;
      } else {
        i++;
      }
    }

    return merged;
  }

  /**
   * Remove events by type
   * @param {string} type - Event type
   * @returns {number} - Number of events removed
   */
  removeEventsByType(type) {
    this.saveToHistory();

    const before = this.events.length;
    this.events = this.events.filter((e) => e.type !== type);

    return before - this.events.length;
  }

  /**
   * Keep only specific event types
   * @param {string[]} types - Event types to keep
   * @returns {number} - Number of events removed
   */
  keepOnlyEventTypes(types) {
    this.saveToHistory();

    const before = this.events.length;
    this.events = this.events.filter((e) => types.includes(e.type));

    return before - this.events.length;
  }

  /**
   * Filter events by time range
   * @param {number} startTime - Start time (ms)
   * @param {number} endTime - End time (ms)
   * @returns {Object[]} - Filtered events
   */
  getEventsByTimeRange(startTime, endTime) {
    return this.events.filter((e) => e.at >= startTime && e.at <= endTime);
  }

  /**
   * Extract sub-scenario (time range)
   * @param {number} startTime - Start time (ms)
   * @param {number} endTime - End time (ms)
   * @returns {ScenarioEditor}
   */
  extractSubScenario(startTime, endTime) {
    const subEvents = this.getEventsByTimeRange(startTime, endTime).map((e) => ({
      ...e,
      at: e.at - startTime, // Reset times
    }));

    return new ScenarioEditor(subEvents);
  }

  /**
   * Sort events by time
   * @private
   */
  sortByTime() {
    this.events.sort((a, b) => a.at - b.at);
  }

  /**
   * Validate scenario
   * @returns {Object}
   */
  validate() {
    const errors = [];
    const warnings = [];

    if (this.events.length === 0) {
      warnings.push('Scenario is empty');
    }

    // Check for negative times
    for (let i = 0; i < this.events.length; i++) {
      if (this.events[i].at < 0) {
        errors.push(`Event ${i} has negative time: ${this.events[i].at}`);
      }
    }

    // Check for time ordering
    for (let i = 1; i < this.events.length; i++) {
      if (this.events[i].at < this.events[i - 1].at) {
        errors.push(`Events not properly ordered: ${i - 1} -> ${i}`);
      }
    }

    // Check for duplicate times with incompatible events
    for (let i = 0; i < this.events.length - 1; i++) {
      if (this.events[i].at === this.events[i + 1].at) {
        if (this.events[i].type === this.events[i + 1].type) {
          warnings.push(`Duplicate event type at time ${this.events[i].at}`);
        }
      }
    }

    // Check for missing required fields
    for (let i = 0; i < this.events.length; i++) {
      if (typeof this.events[i].at !== 'number') {
        errors.push(`Event ${i} missing 'at' field`);
      }
      if (!this.events[i].type) {
        errors.push(`Event ${i} missing 'type' field`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Undo last change
   */
  undo() {
    if (this.history.length > 0) {
      this.events = this.history.pop();
    }
  }

  /**
   * Save current state to history
   * @private
   */
  saveToHistory() {
    this.history.push(JSON.parse(JSON.stringify(this.events)));

    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  /**
   * Get scenario statistics
   * @returns {Object}
   */
  getStats() {
    if (this.events.length === 0) {
      return {
        eventCount: 0,
        duration: 0,
        eventTypes: {},
        averageInterval: 0,
      };
    }

    const eventTypes = {};
    let maxTime = 0;

    for (const event of this.events) {
      eventTypes[event.type] = (eventTypes[event.type] || 0) + 1;
      maxTime = Math.max(maxTime, event.at);
    }

    return {
      eventCount: this.events.length,
      duration: maxTime,
      eventTypes,
      averageInterval: this.events.length > 1 ? maxTime / (this.events.length - 1) : 0,
    };
  }

  /**
   * Export events as JSONL
   * @returns {string}
   */
  exportAsJsonL() {
    return this.events.map((e) => JSON.stringify(e)).join('\n');
  }

  /**
   * Clone editor
   * @returns {ScenarioEditor}
   */
  clone() {
    return new ScenarioEditor(JSON.parse(JSON.stringify(this.events)));
  }

  /**
   * Clear all events
   */
  clear() {
    this.saveToHistory();
    this.events = [];
  }

  /**
   * Get all events
   * @returns {Object[]}
   */
  getEvents() {
    return [...this.events];
  }

  /**
   * Get event count
   * @returns {number}
   */
  getEventCount() {
    return this.events.length;
  }

  /**
   * Get scenario duration
   * @returns {number}
   */
  getDuration() {
    return this.events.length > 0 ? this.events[this.events.length - 1].at : 0;
  }
}
