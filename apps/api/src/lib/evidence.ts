import { timingSafeEqual } from 'crypto';
import { haversineKm, rules } from './hazards';

export type EvidenceFlag = 'CODE_MISMATCH' | 'GPS_MISSING' | 'GPS_MANUAL' | 'GPS_TOO_FAR' | 'NOTES_TOO_SHORT';

export const FLAG_LABELS: Record<EvidenceFlag, string> = {
  CODE_MISMATCH: 'Check-in code did not match',
  GPS_MISSING: 'No location provided',
  GPS_MANUAL: 'Location typed in by hand',
  GPS_TOO_FAR: 'Location too far from site',
  NOTES_TOO_SHORT: 'Field notes too short',
};

const normalise = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');

function sameCode(expected: string | null, submitted: string): boolean {
  if (!expected) return false;
  const a = Buffer.from(normalise(expected));
  const b = Buffer.from(normalise(submitted));
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface EvidenceInput {
  expectedCode: string | null;
  submittedCode: string;
  actionType: 'activate' | 'dispatch';
  targetLat: number | null;
  targetLon: number | null;
  gpsLat: number | null;
  gpsLon: number | null;
  gpsSource: 'device' | 'manual';
  notes: string;
}

/**
 * Field Verification rules. A mission is completed only when every check passes;
 * anything else is flagged for a coordinator to review.
 */
export function verifyEvidence(input: EvidenceInput) {
  const flags: EvidenceFlag[] = [];
  const codeOk = sameCode(input.expectedCode, input.submittedCode);
  if (!codeOk) flags.push('CODE_MISMATCH');

  let distanceKm: number | null = null;
  if (input.gpsLat == null || input.gpsLon == null) {
    flags.push('GPS_MISSING');
  } else {
    if (input.gpsSource === 'manual') flags.push('GPS_MANUAL');
    if (input.targetLat != null && input.targetLon != null) {
      distanceKm = Math.round(haversineKm(input.targetLat, input.targetLon, input.gpsLat, input.gpsLon) * 100) / 100;
      if (distanceKm > rules.evidence.max_gps_offset_km[input.actionType]) flags.push('GPS_TOO_FAR');
    }
  }
  if (input.notes.trim().length < rules.evidence.min_notes_chars) flags.push('NOTES_TOO_SHORT');

  return {
    code_ok: codeOk,
    distance_km: distanceKm,
    flags,
    flag_labels: flags.map((f) => FLAG_LABELS[f]),
    next_status: (flags.length === 0 ? 'completed' : 'flagged') as 'completed' | 'flagged',
  };
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

export function newCheckInCode(random: (n: number) => Buffer): string {
  const bytes = random(6);
  let code = 'CG-';
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
  return code;
}
