"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { detectPreferredLanguage } from "@/lib/app-language";
import {
  DEFAULT_TRIP_DAYS,
  LEGACY_PROFILE_STORAGE_KEY,
  PROFILE_SESSION_STORAGE_KEY,
  PROFILE_STORAGE_KEY,
  readStoredProfile,
  serializeStoredProfile,
} from "@/lib/profile-storage";
import type { Profile } from "@/lib/types";

export type ProfileMemoryState = "loading" | "idle" | "restored" | "saved" | "expired" | "cleared" | "unavailable";

export const initialProfile: Profile = {
  language: "ko",
  allergies: [],
  foodAllergens: [],
  diets: [],
  accessibilityMode: false,
  tripDays: DEFAULT_TRIP_DAYS,
};

export interface ProfileMemory {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
  rememberProfile: boolean;
  setRememberProfile: Dispatch<SetStateAction<boolean>>;
  state: ProfileMemoryState;
  expiresAt: number | null;
  /** 저장된 조건이 있어 촬영 직후 바로 판정에 쓸 수 있는 상태인지. */
  ready: boolean;
  /** 기기에 남긴 프로필 기록만 지운다. 저장소를 쓸 수 없으면 false를 돌려준다. */
  forget(): boolean;
}

function browserLanguages(): string[] {
  return navigator.languages?.length ? [...navigator.languages] : [navigator.language];
}

/**
 * 익명 프로필의 기기 보관을 담당한다.
 *
 * 효과 순서가 계약이다. 먼저 브라우저 언어를 감지하고, 저장된 프로필이 있으면
 * 사용자가 직접 고른 언어까지 함께 덮어쓴다. 순서가 뒤집히면 저장해 둔 언어 선택이
 * 매번 브라우저 기본값으로 되돌아간다.
 */
export function useProfileMemory(): ProfileMemory {
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [rememberProfile, setRememberProfile] = useState(false);
  const [state, setState] = useState<ProfileMemoryState>("loading");
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const storageReady = useRef(false);
  const lastStored = useRef(`session:${JSON.stringify(initialProfile)}`);

  useEffect(() => {
    try {
      setProfile((current) => ({ ...current, language: detectPreferredLanguage(browserLanguages()) }));
    } catch {
      // 언어 감지가 막혀도 기본 언어로 계속 사용할 수 있다.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
      const tripStored = readStoredProfile(window.localStorage.getItem(PROFILE_STORAGE_KEY));
      const sessionStored = readStoredProfile(window.sessionStorage.getItem(PROFILE_SESSION_STORAGE_KEY));
      if (tripStored.status === "expired" || tripStored.status === "invalid") window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      if (sessionStored.status === "expired" || sessionStored.status === "invalid") window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
      const stored = tripStored.status === "restored" ? tripStored : sessionStored;
      if (stored.status === "restored") {
        const rememberedForTrip = tripStored.status === "restored";
        if (rememberedForTrip) window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
        setProfile(stored.profile);
        setRememberProfile(rememberedForTrip);
        setExpiresAt(rememberedForTrip ? stored.expiresAt : null);
        setState("restored");
        lastStored.current = `${rememberedForTrip ? "trip" : "session"}:${JSON.stringify(stored.profile)}`;
      } else {
        setState(tripStored.status === "expired" || sessionStored.status === "expired" ? "expired" : "idle");
        lastStored.current = `session:${JSON.stringify(initialProfile)}`;
      }
    } catch {
      setState("unavailable");
    } finally {
      storageReady.current = true;
    }
  }, []);

  useEffect(() => {
    if (!storageReady.current) return;
    const target = rememberProfile ? "trip" : "session";
    const nextProfile = `${target}:${JSON.stringify(profile)}`;
    if (nextProfile === lastStored.current) return;
    try {
      const stored = serializeStoredProfile(profile);
      if (rememberProfile) {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, stored.raw);
        window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(PROFILE_SESSION_STORAGE_KEY, stored.raw);
        window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      }
      lastStored.current = nextProfile;
      setExpiresAt(rememberProfile ? stored.expiresAt : null);
      setState("saved");
    } catch {
      setState("unavailable");
    }
  }, [profile, rememberProfile]);

  const forget = useCallback(() => {
    try {
      window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
      window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
      lastStored.current = `session:${JSON.stringify(initialProfile)}`;
      setProfile({ ...initialProfile, language: detectPreferredLanguage(browserLanguages()) });
      setRememberProfile(false);
      setExpiresAt(null);
      setState("cleared");
      return true;
    } catch {
      setState("unavailable");
      return false;
    }
  }, []);

  return {
    profile,
    setProfile,
    rememberProfile,
    setRememberProfile,
    state,
    expiresAt,
    ready: state === "restored" || state === "saved",
    forget,
  };
}
