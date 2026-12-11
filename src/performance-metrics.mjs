/**
 * Performance Metrics Tracking and Visualization
 *
 * Monitors simulation performance metrics including throughput,
 * latency, resource usage, and event processing rates.
 */

/**
 * Performance sample record
 * @typedef {Object} PerformanceSample
 * @property {number} timestamp - Sample time
 * @property {number} cpuUsage - CPU percentage (0-100)
 * @property {number} memoryUsage - Memory in MB
 * @property {number} eventRate - Events per second
 * @property {number} averageLatency - Average event latency (ms)
 * @property {number} p95Latency - 95th percentile latency (ms)
 * @property {number} p99Latency - 99th percentile latency (ms)
 * @property {number} queueDepth - Pending events in queue
 */

/**
 * Performance Metrics Tracker
 *
 * Collects and aggregates performance metrics for visualization
 * and performance analysis.
 */
export class PerformanceMetrics {
  constructor(config = {}) {
    this.maxSamples = config.maxSamples || 300; // 5 minutes at 1Hz
    this.sampleInterval = config.sampleInterval || 1000; // 1 second
    this.samples = [];
    this.eventLatencies = []; // For calculating percentiles
    this.maxLatencies = config.maxLatencies || 10000;
    this.startTime = Date.now();

    this.eventCounter = 0;
    this.eventProcessingTime = 0;
    this.sampleTime = Date.now();
  }

  /**
   * Record event processing
   * @param {number} processingTime - Time taken to process (ms)
   */
  recordEventProcessing(processingTime) {
    this.eventCounter++;
    this.eventProcessingTime += processingTime;

    this.eventLatencies.push(processingTime);
    if (this.eventLatencies.length > this.maxLatencies) {
      this.eventLatencies.shift();
    }
  }

  /**
   * Calculate percentile from sorted array
   * @param {number[]} values - Sorted values
   * @param {number} percentile - Percentile (0-100)
   * @returns {number}
   * @private
   */
  calculatePercentile(values, percentile) {
    if (!values.length) return 0;
    const index = Math.ceil((percentile / 100) * values.length) - 1;
    return values[Math.max(0, index)];
  }

  /**
   * Collect performance sample
   * @param {Object} state - Current state
   * @returns {PerformanceSample}
   */
  collectSample(state = {}) {
    const now = Date.now();
    const timeDelta = (now - this.sampleTime) / 1000; // seconds

    // Calculate event rate
    const eventRate = timeDelta > 0 ? this.eventCounter / timeDelta : 0;

    // Calculate latencies
    const sortedLatencies = [...this.eventLatencies].sort((a, b) => a - b);
    const averageLatency = this.eventCounter > 0 ? this.eventProcessingTime / this.eventCounter : 0;
    const p95Latency = this.calculatePercentile(sortedLatencies, 95);
    const p99Latency = this.calculatePercentile(sortedLatencies, 99);

    // Get CPU and memory usage
    const { cpuUsage, memoryUsage } = this.getResourceUsage();

    const sample = {
      timestamp: now,
      cpuUsage,
      memoryUsage,
      eventRate: Math.round(eventRate * 100) / 100,
      averageLatency: Math.round(averageLatency * 100) / 100,
      p95Latency: Math.round(p95Latency * 100) / 100,
      p99Latency: Math.round(p99Latency * 100) / 100,
      queueDepth: state.queueDepth || 0,
      totalEvents: this.eventCounter,
    };

    this.samples.push(sample);

    // Keep samples bounded
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    // Reset counters for next sample
    this.eventCounter = 0;
    this.eventProcessingTime = 0;
    this.sampleTime = now;

    return sample;
  }

  /**
   * Get current resource usage
   * @returns {Object}
   * @private
   */
  getResourceUsage() {
    // In Node.js, we can get memory usage from process
    let memoryUsage = 0;
    let cpuUsage = 0;

    try {
      if (typeof process !== 'undefined' && process.memoryUsage) {
        const mem = process.memoryUsage();
        // Convert bytes to MB
        memoryUsage = Math.round(mem.heapUsed / 1024 / 1024 * 100) / 100;
      }

      if (typeof process !== 'undefined' && process.cpuUsage) {
        const cpu = process.cpuUsage();
        // cpuUsage returns user and system in microseconds
        // Estimate based on delta from last call
        cpuUsage = Math.min(100, Math.round((cpu.user + cpu.system) / 10000));
      }
    } catch (e) {
      // Fallback if not in Node.js environment
    }

    return { cpuUsage, memoryUsage };
  }

  /**
   * Get all samples
   * @returns {PerformanceSample[]}
   */
  getSamples() {
    return [...this.samples];
  }

  /**
   * Get latest sample
   * @returns {PerformanceSample|null}
   */
  getLatestSample() {
    return this.samples.length > 0 ? this.samples[this.samples.length - 1] : null;
  }

  /**
   * Get samples within time range
   * @param {number} startTime - Start timestamp
   * @param {number} endTime - End timestamp
   * @returns {PerformanceSample[]}
   */
  getSamplesInRange(startTime, endTime) {
    return this.samples.filter((s) => s.timestamp >= startTime && s.timestamp <= endTime);
  }

  /**
   * Get performance summary statistics
   * @returns {Object}
   */
  getSummary() {
    if (this.samples.length === 0) {
      return {
        averageCpuUsage: 0,
        averageMemoryUsage: 0,
        averageEventRate: 0,
        averageLatency: 0,
        p95Latency: 0,
        p99Latency: 0,
        maxQueueDepth: 0,
      };
    }

    const avgCpu = this.samples.reduce((sum, s) => sum + s.cpuUsage, 0) / this.samples.length;
    const avgMem = this.samples.reduce((sum, s) => sum + s.memoryUsage, 0) / this.samples.length;
    const avgRate = this.samples.reduce((sum, s) => sum + s.eventRate, 0) / this.samples.length;
    const avgLat = this.samples.reduce((sum, s) => sum + s.averageLatency, 0) / this.samples.length;
    const p95Lat = this.samples.reduce((max, s) => Math.max(max, s.p95Latency), 0);
    const p99Lat = this.samples.reduce((max, s) => Math.max(max, s.p99Latency), 0);
    const maxQueue = this.samples.reduce((max, s) => Math.max(max, s.queueDepth), 0);
    const peakCpu = this.samples.reduce((max, s) => Math.max(max, s.cpuUsage), 0);
    const peakMem = this.samples.reduce((max, s) => Math.max(max, s.memoryUsage), 0);

    return {
      sampleCount: this.samples.length,
      averageCpuUsage: Math.round(avgCpu * 100) / 100,
      peakCpuUsage: Math.round(peakCpu * 100) / 100,
      averageMemoryUsage: Math.round(avgMem * 100) / 100,
      peakMemoryUsage: Math.round(peakMem * 100) / 100,
      averageEventRate: Math.round(avgRate * 100) / 100,
      averageLatency: Math.round(avgLat * 100) / 100,
      p95Latency: Math.round(p95Lat * 100) / 100,
      p99Latency: Math.round(p99Lat * 100) / 100,
      maxQueueDepth: maxQueue,
      systemUptime: Date.now() - this.startTime,
    };
  }

  /**
   * Get performance trends
   * @param {number} windowSize - Number of samples to analyze
   * @returns {Object}
   */
  getTrends(windowSize = 10) {
    const recentSamples = this.samples.slice(-windowSize);

    if (recentSamples.length < 2) {
      return {
        cpuTrend: 'stable',
        memoryTrend: 'stable',
        latencyTrend: 'stable',
        eventRateTrend: 'stable',
      };
    }

    const firstSample = recentSamples[0];
    const lastSample = recentSamples[recentSamples.length - 1];

    const cpuDelta = lastSample.cpuUsage - firstSample.cpuUsage;
    const memDelta = lastSample.memoryUsage - firstSample.memoryUsage;
    const latDelta = lastSample.averageLatency - firstSample.averageLatency;
    const rateDelta = lastSample.eventRate - firstSample.eventRate;

    return {
      cpuTrend: cpuDelta > 2 ? 'increasing' : cpuDelta < -2 ? 'decreasing' : 'stable',
      memoryTrend: memDelta > 10 ? 'increasing' : memDelta < -10 ? 'decreasing' : 'stable',
      latencyTrend: latDelta > 1 ? 'increasing' : latDelta < -1 ? 'decreasing' : 'stable',
      eventRateTrend:
        rateDelta > 1 ? 'increasing' : rateDelta < -1 ? 'decreasing' : 'stable',
    };
  }

  /**
   * Get alerts for performance issues
   * @returns {Object[]}
   */
  getAlerts() {
    const alerts = [];
    const latest = this.getLatestSample();

    if (!latest) return alerts;

    if (latest.cpuUsage > 80) {
      alerts.push({
        type: 'high_cpu',
        severity: 'warning',
        value: latest.cpuUsage,
        threshold: 80,
        message: `CPU usage high: ${latest.cpuUsage}%`,
      });
    }

    if (latest.memoryUsage > 500) {
      alerts.push({
        type: 'high_memory',
        severity: 'warning',
        value: latest.memoryUsage,
        threshold: 500,
        message: `Memory usage high: ${latest.memoryUsage}MB`,
      });
    }

    if (latest.p99Latency > 100) {
      alerts.push({
        type: 'high_latency',
        severity: 'info',
        value: latest.p99Latency,
        threshold: 100,
        message: `P99 latency elevated: ${latest.p99Latency}ms`,
      });
    }

    if (latest.queueDepth > 100) {
      alerts.push({
        type: 'high_queue',
        severity: 'warning',
        value: latest.queueDepth,
        threshold: 100,
        message: `Event queue depth high: ${latest.queueDepth}`,
      });
    }

    return alerts;
  }

  /**
   * Reset metrics
   */
  reset() {
    this.samples = [];
    this.eventLatencies = [];
    this.eventCounter = 0;
    this.eventProcessingTime = 0;
    this.startTime = Date.now();
    this.sampleTime = Date.now();
  }
}

/**
 * Metrics Aggregator
 *
 * Aggregates metrics from multiple sources (venues, controllers)
 * for system-wide performance visibility.
 */
export class MetricsAggregator {
  constructor() {
    this.venuMetrics = new Map(); // { venueId: PerformanceMetrics }
    this.systemMetrics = new PerformanceMetrics();
  }

  /**
   * Register venue metrics
   * @param {string} venueId - Venue identifier
   * @returns {PerformanceMetrics}
   */
  registerVenue(venueId) {
    if (!this.venuMetrics.has(venueId)) {
      this.venuMetrics.set(venueId, new PerformanceMetrics());
    }
    return this.venuMetrics.get(venueId);
  }

  /**
   * Record event in venue
   * @param {string} venueId - Venue identifier
   * @param {number} processingTime - Processing time (ms)
   */
  recordVenueEvent(venueId, processingTime) {
    const metrics = this.registerVenue(venueId);
    metrics.recordEventProcessing(processingTime);
    this.systemMetrics.recordEventProcessing(processingTime);
  }

  /**
   * Collect system-wide sample
   * @param {Object} state - Current state
   */
  collectSystemSample(state) {
    this.systemMetrics.collectSample(state);

    // Also collect from each venue
    for (const [venueId, metrics] of this.venuMetrics) {
      metrics.collectSample();
    }
  }

  /**
   * Get system metrics
   * @returns {Object}
   */
  getSystemMetrics() {
    return {
      latest: this.systemMetrics.getLatestSample(),
      summary: this.systemMetrics.getSummary(),
      trends: this.systemMetrics.getTrends(),
      alerts: this.systemMetrics.getAlerts(),
    };
  }

  /**
   * Get venue-specific metrics
   * @param {string} venueId - Venue identifier
   * @returns {Object}
   */
  getVenueMetrics(venueId) {
    const metrics = this.venuMetrics.get(venueId);
    if (!metrics) return null;

    return {
      latest: metrics.getLatestSample(),
      summary: metrics.getSummary(),
      trends: metrics.getTrends(),
      samples: metrics.getSamples(),
    };
  }

  /**
   * Get all venue metrics
   * @returns {Object}
   */
  getAllVenueMetrics() {
    const result = {};
    for (const [venueId, metrics] of this.venuMetrics) {
      result[venueId] = {
        latest: metrics.getLatestSample(),
        summary: metrics.getSummary(),
      };
    }
    return result;
  }

  /**
   * Get comparative metrics across venues
   * @returns {Object}
   */
  getComparativeMetrics() {
    const venueList = Array.from(this.venuMetrics.entries()).map(([venueId, metrics]) => ({
      venueId,
      latest: metrics.getLatestSample(),
      summary: metrics.getSummary(),
    }));

    if (venueList.length === 0) return null;

    // Calculate aggregates
    const avgCpu =
      venueList.reduce((sum, v) => sum + (v.summary?.averageCpuUsage || 0), 0) / venueList.length;
    const avgMem =
      venueList.reduce((sum, v) => sum + (v.summary?.averageMemoryUsage || 0), 0) /
      venueList.length;
    const avgLatency =
      venueList.reduce((sum, v) => sum + (v.summary?.averageLatency || 0), 0) / venueList.length;

    return {
      venueCount: venueList.length,
      venues: venueList,
      aggregates: {
        averageCpuUsage: Math.round(avgCpu * 100) / 100,
        averageMemoryUsage: Math.round(avgMem * 100) / 100,
        averageLatency: Math.round(avgLatency * 100) / 100,
      },
    };
  }
}
