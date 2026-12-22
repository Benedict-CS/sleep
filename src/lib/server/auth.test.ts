import assert from "node:assert/strict";

process.env.SLEEP_ACCOUNTS_JSON = JSON.stringify({
  Benedict: "private-test-password",
  Amigo: "separate-test-password",
});
process.env.AUTH_SESSION_SECRET = "test-session-signing-secret";

async function run() {
  const { shouldRenewSession, signSessionToken, verifyCredentials, verifySessionToken } =
    await import("./auth");

  assert.deepEqual(await verifyCredentials("Amigo", "separate-test-password"), {
    valid: true,
    user: "Amigo",
  });
  assert.deepEqual(await verifyCredentials("amigo", "wrong-password"), {
    valid: false,
    error: "帳號或密碼錯誤",
  });
  assert.deepEqual(await verifyCredentials("Unknown", "separate-test-password"), {
    valid: false,
    error: "帳號或密碼錯誤",
  });

  const token = signSessionToken("Amigo");
  assert.equal(verifySessionToken(token), "Amigo");
  // 剛簽發的不續期，超過一天才續期
  assert.equal(shouldRenewSession(token), false);
  assert.equal(shouldRenewSession(token, Date.now() + 25 * 3600 * 1000), true);
  assert.equal(shouldRenewSession("garbage"), false);
  assert.equal(verifySessionToken(`${token}x`), null);
  assert.equal(verifySessionToken("a.b"), null);
  const [payload] = token.split(".");
  const expiration = JSON.parse(
    Buffer.from(payload, "base64url").toString("utf8")
  ).exp as number;
  assert.ok(expiration - Date.now() > 399 * 24 * 60 * 60 * 1000);
  process.env.SLEEP_ACCOUNTS_JSON = JSON.stringify({
    Benedict: "private-test-password",
  });
  assert.equal(verifySessionToken(token), null);

  console.log("auth.test.ts: ALL PASSED");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
