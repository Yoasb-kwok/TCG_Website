/**
 * Customer-facing forms may only pre-fill a signed-in member's own details.
 * Shop staff/admin accounts browse the storefront to test or to enter walk-in
 * players, so their name and email must never land in a customer form.
 */
export interface PrefillSessionUser {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
}

export interface CustomerPrefill {
  name: string | null;
  email: string | null;
}

const EMPTY_PREFILL: CustomerPrefill = { name: null, email: null };

/** Only the `USER` role is a customer; `ADMIN` and any future staff role are not. */
export function isCustomerAccount(user: PrefillSessionUser | null | undefined): boolean {
  return Boolean(user?.id || user?.email) && user?.role === "USER";
}

export function isStaffAccount(user: PrefillSessionUser | null | undefined): boolean {
  return Boolean(user?.id || user?.email) && user?.role !== "USER";
}

export function customerPrefill(user: PrefillSessionUser | null | undefined): CustomerPrefill {
  if (!isCustomerAccount(user)) return EMPTY_PREFILL;
  return {
    name: user?.name?.trim() || null,
    email: user?.email?.trim() || null,
  };
}
