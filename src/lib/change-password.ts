export type ChangePasswordField = "currentPassword" | "newPassword" | "confirmPassword";

export type ParsedChangePassword =
  | { ok: true; value: { currentPassword: string; newPassword: string } }
  | { ok: false; error: string; fields: Partial<Record<ChangePasswordField, string>> };

export function parseChangePassword(input: {
  currentPassword?: unknown;
  newPassword?: unknown;
  confirmPassword?: unknown;
}): ParsedChangePassword {
  const read = (value: unknown) => (typeof value === "string" ? value : "");
  const currentPassword = read(input.currentPassword);
  const newPassword = read(input.newPassword);
  const confirmPassword = read(input.confirmPassword);
  const fields: Partial<Record<ChangePasswordField, string>> = {};

  if (!currentPassword) fields.currentPassword = "請輸入目前密碼";
  if (!newPassword) fields.newPassword = "請輸入新密碼";
  else if (newPassword.length < 6) fields.newPassword = "新密碼至少需要 6 個字元";
  else if (newPassword === currentPassword) fields.newPassword = "新密碼不可與目前密碼相同";
  if (!confirmPassword) fields.confirmPassword = "請再次輸入新密碼";
  else if (newPassword && confirmPassword !== newPassword) {
    fields.confirmPassword = "兩次輸入的新密碼不一致";
  }

  const messages = Object.values(fields);
  if (messages.length > 0) return { ok: false, error: messages.join("；"), fields };
  return { ok: true, value: { currentPassword, newPassword } };
}
