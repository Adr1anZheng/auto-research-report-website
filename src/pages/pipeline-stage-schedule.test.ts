import { describe, expect, it } from "vitest";
import { buildStageSchedule } from "./pipeline-reordering";

describe("independent forward-pass stage model", () => {
  it.each([
    { durations: [3, 3, 3], batches: 4, total: 18 },
    { durations: [3, 6, 3], batches: 4, total: 30 },
    { durations: [3, 6, 3], batches: 1, total: 12 },
  ])("computes the expected completion time for $durations / $batches", ({ durations, batches, total }) => {
    expect(buildStageSchedule(durations, batches).total).toBe(total);
  });

  it("preserves cross-stage dependency and serial service at every slider setting", () => {
    for (let middle = 1; middle <= 8; middle++) for (let batches = 1; batches <= 8; batches++) {
      const durations = [3, middle, 3];
      const result = buildStageSchedule(durations, batches);
      expect(result.total).toBe(durations.reduce((a, b) => a + b) + (batches - 1) * Math.max(...durations));
      expect(result.total).toBeLessThanOrEqual(result.serialTotal);
      expect(result.idle).toBe(3 * result.total - result.serialTotal);
      expect(result.utilization).toBeGreaterThan(0);
      expect(result.utilization).toBeLessThanOrEqual(1);
      for (const task of result.tasks) {
        expect(task.end - task.start).toBe(durations[task.stage]);
        if (task.stage > 0) {
          const upstream = result.tasks.find(other => other.stage === task.stage - 1 && other.batch === task.batch)!;
          expect(task.start).toBeGreaterThanOrEqual(upstream.end);
        }
        if (task.batch > 0) {
          const prior = result.tasks.find(other => other.stage === task.stage && other.batch === task.batch - 1)!;
          expect(task.start).toBeGreaterThanOrEqual(prior.end);
        }
      }
    }
  });

  it.each([
    { durations: [], batches: 1 }, { durations: [0, 3], batches: 1 },
    { durations: [NaN], batches: 1 }, { durations: [Infinity], batches: 1 },
    { durations: [3], batches: 0 }, { durations: [3], batches: 1.5 },
    { durations: [3], batches: 33 },
  ])("rejects an invalid stage configuration", ({ durations, batches }) => {
    expect(() => buildStageSchedule(durations, batches)).toThrow(RangeError);
  });
});
