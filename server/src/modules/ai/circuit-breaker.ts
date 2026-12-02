export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerStats {
  state: CircuitState;
  failureCount: number;
  failureThreshold: number;
  resetTimeoutMs: number;
  stateGeneration: number;
  openedAt: number;
  halfOpenProbeActive: boolean;
}

export class CircuitBreaker {
  private state: CircuitState = "CLOSED";
  private failureCount: number = 0;
  private stateGeneration: number = 0;
  private openedAt: number = 0;
  private halfOpenProbeActive: boolean = false;

  constructor(
    private readonly failureThreshold: number,
    private readonly resetTimeoutMs: number
  ) {
    if (failureThreshold <= 0) {
      throw new Error("failureThreshold must be greater than 0");
    }
    if (resetTimeoutMs <= 0) {
      throw new Error("resetTimeoutMs must be greater than 0");
    }
  }

  /**
   * Evaluates if a new request can proceed.
   * Returns whether execution is allowed and the captured generation ID.
   */
  public canExecute(): { allowed: boolean; generation: number } {
    const now = Date.now();

    if (this.state === "OPEN") {
      if (now - this.openedAt >= this.resetTimeoutMs) {
        // Transition to HALF_OPEN
        this.state = "HALF_OPEN";
        this.stateGeneration++;
        this.halfOpenProbeActive = false;
      } else {
        return { allowed: false, generation: this.stateGeneration };
      }
    }

    if (this.state === "HALF_OPEN") {
      // Single probe mutex: prevents concurrent requests from flooding probe
      if (this.halfOpenProbeActive) {
        return { allowed: false, generation: this.stateGeneration };
      }
      this.halfOpenProbeActive = true;
      return { allowed: true, generation: this.stateGeneration };
    }

    return { allowed: true, generation: this.stateGeneration };
  }

  /**
   * Records a successful execution.
   * Discards stale completions from earlier generation epochs.
   */
  public recordSuccess(callGeneration: number): void {
    if (callGeneration !== this.stateGeneration) {
      return; // Ignore stale success
    }

    if (this.state === "HALF_OPEN") {
      this.state = "CLOSED";
      this.failureCount = 0;
      this.halfOpenProbeActive = false;
      this.stateGeneration++;
    } else if (this.state === "CLOSED") {
      this.failureCount = 0;
    }
  }

  /**
   * Records a failure.
   * Discards stale failures from earlier generation epochs.
   */
  public recordFailure(callGeneration: number): void {
    if (callGeneration !== this.stateGeneration) {
      return; // Ignore stale failure
    }

    this.failureCount++;
    if (this.state === "HALF_OPEN" || this.failureCount >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAt = Date.now();
      this.halfOpenProbeActive = false;
      this.stateGeneration++;
    }
  }

  /**
   * Current circuit state
   */
  public getState(): CircuitState {
    // Automatically reflect HALF_OPEN if resetTimeout has elapsed
    if (this.state === "OPEN" && Date.now() - this.openedAt >= this.resetTimeoutMs) {
      this.state = "HALF_OPEN";
      this.stateGeneration++;
      this.halfOpenProbeActive = false;
    }
    return this.state;
  }

  public getStats(): CircuitBreakerStats {
    return {
      state: this.getState(),
      failureCount: this.failureCount,
      failureThreshold: this.failureThreshold,
      resetTimeoutMs: this.resetTimeoutMs,
      stateGeneration: this.stateGeneration,
      openedAt: this.openedAt,
      halfOpenProbeActive: this.halfOpenProbeActive,
    };
  }

  /**
   * Manually resets circuit breaker to CLOSED (e.g. for testing)
   */
  public reset(): void {
    this.state = "CLOSED";
    this.failureCount = 0;
    this.stateGeneration++;
    this.openedAt = 0;
    this.halfOpenProbeActive = false;
  }
}
