import assert from "node:assert/strict";
import {
  clearFailures,
  getThrottleKey,
  getThrottleWaitSeconds,
  recordFailure,
} from "./throttle";

const now = 1_000_000;
for (let i = 0; i < 9; i++) recordFailure("a", now);
assert.equal(getThrottleWaitSeconds("a", now), 0);
recordFailure("a", now);
assert.equal(getThrottleWaitSeconds("a", now), 600);
assert.equal(getThrottleWaitSeconds("b", now), 0);
assert.equal(getThrottleWaitSeconds("a", now + 600_000), 0);

for (let i = 0; i < 10; i++) recordFailure("a", now);
clearFailures("a");
assert.equal(getThrottleWaitSeconds("a", now), 0);

const req = new Request("http://localhost/", {
  headers: { "x-forwarded-for": "10.0.0.1, 10.0.0.2" },
});
assert.equal(getThrottleKey(req, "login"), "login:10.0.0.1");

console.log("throttle.test.ts: ALL PASSED");
