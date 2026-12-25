import type { PrivacyProfile } from '../shared/types.ts';
import { DEFAULT_PROFILES, validateProfileImport } from '../shared/privacy.ts';

const PROFILES_KEY = 'ghostsurf.profiles.v1';
const ACTIVE_PROFILE_KEY = 'ghostsurf.activeProfileId.v1';

export function loadStoredProfiles(): PrivacyProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    if (!raw) return DEFAULT_PROFILES;
    const parsed = JSON.parse(raw);
    const validated = validateProfileImport(parsed);
    if (validated.ok && validated.profiles.length > 0) {
      return validated.profiles;
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_PROFILES;
}

export function saveStoredProfiles(profiles: PrivacyProfile[]): void {
  try {
    window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // ignore quota errors
  }
}

export function loadActiveProfileId(profiles: PrivacyProfile[]): string {
  try {
    const stored = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (stored && profiles.some((p) => p.id === stored)) {
      return stored;
    }
  } catch {
    // ignore
  }
  return profiles[0]?.id || DEFAULT_PROFILES[0].id;
}

export function saveActiveProfileId(profileId: string): void {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
  } catch {
    // ignore
  }
}
