import assert from "node:assert/strict";
import test from "node:test";
import {
  EMAIL_NOT_CONFIGURED_ERROR,
  EMAIL_SEND_FAILED_ERROR,
  createResendSender,
  emailConfig,
} from "./email";
import { otpEmail, tournamentWelcomeEmail } from "./email-templates";

test("emailConfig requires both RESEND_API_KEY and EMAIL_FROM", () => {
  assert.equal(emailConfig({}).ok, false);
  assert.equal(emailConfig({ RESEND_API_KEY: "re_test" }).ok, false);
  assert.equal(emailConfig({ EMAIL_FROM: "Shop <noreply@example.com>" }).ok, false);
  const missing = emailConfig({ RESEND_API_KEY: "  ", EMAIL_FROM: "Shop <noreply@example.com>" });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.error, EMAIL_NOT_CONFIGURED_ERROR);

  const ready = emailConfig({
    RESEND_API_KEY: " re_test ",
    EMAIL_FROM: " Shop <noreply@shop.example> ",
  });
  assert.equal(ready.ok, true);
  if (ready.ok) {
    assert.equal(ready.apiKey, "re_test");
    assert.equal(ready.from, "Shop <noreply@shop.example>");
  }
});

test("createResendSender fails cleanly when email is not configured", async () => {
  let called = false;
  const send = createResendSender({}, async () => {
    called = true;
    return new Response("{}", { status: 200 });
  });
  const result = await send({
    to: "player@example.com",
    subject: "test",
    text: "hello",
    html: "<p>hello</p>",
  });
  assert.equal(called, false);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "EMAIL_NOT_CONFIGURED");
    assert.equal(result.status, 503);
    assert.equal(result.error, EMAIL_NOT_CONFIGURED_ERROR);
  }
});

test("createResendSender posts to the Resend REST API with the configured sender", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = createResendSender(
    { RESEND_API_KEY: "re_test", EMAIL_FROM: "Shop <noreply@shop.example>" },
    async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ id: "msg_1" }), { status: 200 });
    },
  );
  const result = await send({
    to: "player@example.com",
    subject: "驗證碼",
    text: "123456",
    html: "<p>123456</p>",
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.id, "msg_1");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, "Bearer re_test");
  const body = JSON.parse(String(calls[0].init.body)) as {
    from: string;
    to: string[];
    subject: string;
  };
  assert.equal(body.from, "Shop <noreply@shop.example>");
  assert.deepEqual(body.to, ["player@example.com"]);
  assert.equal(body.subject, "驗證碼");
});

test("createResendSender reports a Resend rejection without pretending success", async () => {
  const send = createResendSender(
    { RESEND_API_KEY: "re_test", EMAIL_FROM: "Shop <noreply@shop.example>" },
    async () => new Response("nope", { status: 403 }),
  );
  const result = await send({
    to: "player@example.com",
    subject: "test",
    text: "hello",
    html: "<p>hello</p>",
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "EMAIL_SEND_FAILED");
    assert.equal(result.error, EMAIL_SEND_FAILED_ERROR);
  }
});

test("OTP and welcome emails stay in Traditional Chinese and escape HTML", () => {
  const otp = otpEmail({
    to: "player@example.com",
    code: "123456",
    brand: "測試店",
    purposeLabel: "註冊會員",
    ttlMinutes: 10,
  });
  assert.match(otp.subject, /驗證碼/);
  assert.match(otp.text, /123456/);
  assert.match(otp.html, /123456/);

  const welcome = tournamentWelcomeEmail({
    to: "player@example.com",
    brand: "測試店",
    playerName: "<script>x</script>",
    tournamentTitle: "週賽",
    startsAtLabel: "2026年12月27日",
    location: "門市",
    temporaryPassword: "Ab3xY9",
    loginUrl: "https://shop.example/login",
  });
  assert.match(welcome.text, /一次性密碼：Ab3xY9/);
  assert.match(welcome.text, /更改密碼/);
  assert.equal(welcome.html.includes("<script>x</script>"), false);
  assert.match(welcome.html, /&lt;script&gt;x&lt;\/script&gt;/);
});
