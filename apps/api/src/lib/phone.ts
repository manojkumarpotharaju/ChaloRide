import { normalizeIndianPhone } from '@chaloride/core';
import { SYNTHETIC_PHONE_ID, SYNTHETIC_PHONE_INPUT } from '@chaloride/shared';
import { env } from '../env';

export function normalizePhoneForMode(input: string): string | null {
  if (!env().SYNTHETIC_DATA_ONLY) return normalizeIndianPhone(input);
  return input.trim() === SYNTHETIC_PHONE_INPUT || input.trim() === SYNTHETIC_PHONE_ID
    ? SYNTHETIC_PHONE_ID
    : null;
}
