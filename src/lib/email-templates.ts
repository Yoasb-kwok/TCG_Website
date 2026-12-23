import type { EmailMessage } from "@/lib/email";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(brand: string, body: string): string {
  return `<!doctype html><html lang="zh-Hant"><body style="margin:0;background:#f6f4ef;font-family:-apple-system,'PingFang HK','Noto Sans TC','Microsoft JhengHei',sans-serif;color:#1a1a1a">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<p style="font-size:20px;font-weight:700;margin:0 0 24px">${escapeHtml(brand)}</p>
<div style="background:#fff;border-radius:16px;padding:28px 24px;line-height:1.7;font-size:15px">${body}</div>
<p style="font-size:12px;color:#8a867c;margin-top:20px">此郵件由系統自動發出，請勿直接回覆。</p>
</div></body></html>`;
}

export function otpEmail(input: {
  to: string;
  code: string;
  brand: string;
  purposeLabel: string;
  ttlMinutes: number;
}): EmailMessage {
  const { to, code, brand, purposeLabel, ttlMinutes } = input;
  const subject = `【${brand}】你的電郵驗證碼：${code}`;
  const text = [
    `你好，`,
    ``,
    `你正在${purposeLabel}，電郵驗證碼為：${code}`,
    `驗證碼 ${ttlMinutes} 分鐘內有效，只可使用一次。`,
    ``,
    `如果這不是你本人的操作，請忽略此郵件。`,
    ``,
    brand,
  ].join("\n");
  const html = layout(
    brand,
    `<p>你好，</p>
<p>你正在${escapeHtml(purposeLabel)}，電郵驗證碼為：</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:16px 0">${escapeHtml(code)}</p>
<p>驗證碼 ${ttlMinutes} 分鐘內有效，只可使用一次。</p>
<p style="color:#8a867c">如果這不是你本人的操作，請忽略此郵件。</p>`,
  );
  return { to, subject, text, html };
}

export function tournamentWelcomeEmail(input: {
  to: string;
  brand: string;
  playerName: string;
  tournamentTitle: string;
  startsAtLabel: string;
  location: string;
  temporaryPassword: string;
  loginUrl: string;
}): EmailMessage {
  const { to, brand, playerName, tournamentTitle, startsAtLabel, location, temporaryPassword, loginUrl } =
    input;
  const subject = `【${brand}】報名成功：${tournamentTitle}（已為你建立會員帳戶）`;
  const text = [
    `${playerName} 你好，`,
    ``,
    `你已成功報名「${tournamentTitle}」。`,
    `比賽時間：${startsAtLabel}`,
    `地點：${location}`,
    `請於比賽當日到店，並帶同登記的手機號碼。`,
    ``,
    `我們已用此電郵為你建立會員帳戶：`,
    `登入電郵：${to}`,
    `一次性密碼：${temporaryPassword}`,
    ``,
    `請盡快登入並更改密碼：${loginUrl}`,
    `為保障帳戶安全，請勿將此密碼告訴他人。`,
    ``,
    brand,
  ].join("\n");
  const html = layout(
    brand,
    `<p>${escapeHtml(playerName)} 你好，</p>
<p>你已成功報名「<strong>${escapeHtml(tournamentTitle)}</strong>」。</p>
<p>比賽時間：${escapeHtml(startsAtLabel)}<br>地點：${escapeHtml(location)}</p>
<p>請於比賽當日到店，並帶同登記的手機號碼。</p>
<hr style="border:none;border-top:1px solid #eee;margin:20px 0">
<p>我們已用此電郵為你建立會員帳戶：</p>
<p>登入電郵：${escapeHtml(to)}<br>一次性密碼：<strong style="font-size:20px;letter-spacing:2px">${escapeHtml(temporaryPassword)}</strong></p>
<p><a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#080808;color:#fff;text-decoration:none;border-radius:10px;padding:10px 20px">登入並更改密碼</a></p>
<p style="color:#b42318">請盡快登入並更改密碼。為保障帳戶安全，請勿將此密碼告訴他人。</p>`,
  );
  return { to, subject, text, html };
}
