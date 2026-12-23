import { randomInt } from "node:crypto";

/** Look-alike characters (0/O/o, 1/l/I) are left out so the emailed password is easy to type. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
const DIGITS = "23456789";
const ALL = LETTERS + DIGITS;

export const TEMPORARY_PASSWORD_LENGTH = 6;

/** 6 alphanumeric characters with at least one letter and one digit. */
export function generateTemporaryPassword(random: (max: number) => number = randomInt): string {
  const chars = [LETTERS[random(LETTERS.length)], DIGITS[random(DIGITS.length)]];
  while (chars.length < TEMPORARY_PASSWORD_LENGTH) chars.push(ALL[random(ALL.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = random(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
