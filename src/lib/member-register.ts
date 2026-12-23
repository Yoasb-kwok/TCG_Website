import { normalizeEmail, normalizePhone } from "@/lib/registration-input";

/** Same ceiling the account editor already uses for Pokémon ID. */
const MAX_POKEMON_ID_LENGTH = 64;

export type MemberRegistration = {
  email: string;
  password: string;
  /** 6-digit code emailed to `email`. Checked against EmailOtp by the signup route. */
  otp: string;
  name: string | null;
  /** 8-digit Hong Kong number, same shape as tournament signup. */
  phone: string;
  pokemonId: string;
};

export type MemberField = "email" | "password" | "confirmPassword" | "otp" | "phone" | "pokemonId";

export type ParsedMemberRegistration =
  | { ok: true; value: MemberRegistration }
  | {
      ok: false;
      error: string;
      status: 400;
      fields: Partial<Record<MemberField, string>>;
    };

function asString(value: unknown): { ok: true; value: string } | { ok: false } {
  if (value == null) return { ok: true, value: "" };
  if (typeof value !== "string") return { ok: false };
  return { ok: true, value };
}

/**
 * Storefront signup. Email and password keep their existing checks.
 * The password must be typed twice, and the emailed 6-digit code is required.
 * Phone and Pokémon ID are required and stored on the member.
 */
export function parseMemberRegistration(input: {
  email?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
  otp?: unknown;
  name?: unknown;
  phone?: unknown;
  pokemonId?: unknown;
}): ParsedMemberRegistration {
  const emailRaw = asString(input.email);
  const passwordRaw = asString(input.password);
  const confirmRaw = asString(input.confirmPassword);
  const otpRaw = asString(input.otp);
  const nameRaw = asString(input.name);
  const phoneRaw = asString(input.phone);
  const pokemonRaw = asString(input.pokemonId);
  if (
    !emailRaw.ok ||
    !passwordRaw.ok ||
    !confirmRaw.ok ||
    !otpRaw.ok ||
    !nameRaw.ok ||
    !phoneRaw.ok ||
    !pokemonRaw.ok
  ) {
    return { ok: false, error: "資料格式不正確", status: 400, fields: {} };
  }

  const fields: Partial<Record<MemberField, string>> = {};
  const messages: string[] = [];

  const emailInput = emailRaw.value.trim();
  const password = passwordRaw.value;
  let email = "";

  if (!emailInput || !password) {
    const message = "請填寫電郵及密碼";
    if (!emailInput) fields.email = message;
    if (!password) fields.password = message;
    messages.push(message);
  } else {
    const normalized = normalizeEmail(emailInput);
    if (!normalized) {
      fields.email = "電郵格式不正確";
      messages.push(fields.email);
    } else {
      email = normalized;
    }
    if (password.length < 6) {
      fields.password = "密碼至少需要 6 個字元";
      messages.push(fields.password);
    }
  }

  const confirmPassword = confirmRaw.value;
  if (!confirmPassword) {
    fields.confirmPassword = "請再次輸入密碼";
    messages.push(fields.confirmPassword);
  } else if (password && confirmPassword !== password) {
    fields.confirmPassword = "兩次輸入的密碼不一致";
    messages.push(fields.confirmPassword);
  }

  const otp = otpRaw.value.trim();
  if (!otp) {
    fields.otp = "請輸入電郵驗證碼";
    messages.push(fields.otp);
  } else if (!/^\d{6}$/.test(otp)) {
    fields.otp = "驗證碼必須為 6 位數字";
    messages.push(fields.otp);
  }

  const phoneInput = phoneRaw.value.trim();
  let phone = "";
  if (!phoneInput) {
    fields.phone = "請輸入電話號碼";
    messages.push(fields.phone);
  } else {
    const normalized = normalizePhone(phoneInput);
    if (!normalized) {
      fields.phone = "電話號碼必須為 8 位數字";
      messages.push(fields.phone);
    } else {
      phone = normalized;
    }
  }

  const pokemonId = pokemonRaw.value.trim();
  if (!pokemonId) {
    fields.pokemonId = "請輸入 Pokémon ID";
    messages.push(fields.pokemonId);
  } else if (pokemonId.length > MAX_POKEMON_ID_LENGTH) {
    fields.pokemonId = "Pokémon ID 不可超過 64 個字元";
    messages.push(fields.pokemonId);
  } else if (/[\u0000-\u001F]/.test(pokemonId)) {
    fields.pokemonId = "Pokémon ID 格式不正確";
    messages.push(fields.pokemonId);
  }

  if (messages.length > 0) {
    return { ok: false, error: messages.join("；"), status: 400, fields };
  }

  const name = nameRaw.value.trim();
  return {
    ok: true,
    value: {
      email,
      password,
      otp,
      name: name.length > 0 ? name : null,
      phone,
      pokemonId,
    },
  };
}
