"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiFailure } from "@/lib/api-error";
import { translateApiFailure, type TranslationKey, type TranslationParams } from "@/lib/i18n";
import type { AppLanguage, Profile } from "@/lib/types";
import type { RestaurantRecommendationResponse } from "@/lib/restaurant-types";
import { DEFAULT_COORDINATES, type Coordinates } from "@/components/nearby/restaurant-risk";

interface NearbyRestaurantSearchOptions {
  profile: Profile;
  language: AppLanguage;
  locationSharingAllowed: boolean;
  t(key: TranslationKey, params?: TranslationParams): string;
  onAllowLocationSharing(): void;
  onResultsChanged(revealResults: boolean): void;
}

export function useNearbyRestaurantSearch(options: NearbyRestaurantSearchOptions) {
  const [query, setQuery] = useState("");
  const [coordinates, setCoordinates] = useState<Coordinates>(DEFAULT_COORDINATES);
  const [usingCurrentLocation, setUsingCurrentLocation] = useState(false);
  const [response, setResponse] = useState<RestaurantRecommendationResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(options);
  latest.current = options;

  const search = useCallback(async (searchOptions?: { coordinates?: Coordinates; query?: string; revealResults?: boolean }) => {
    const activeCoordinates = searchOptions?.coordinates ?? coordinates;
    const activeQuery = searchOptions?.query ?? query;
    const active = latest.current;
    setLoading(true);
    setError("");
    try {
      const apiResponse = await fetch("/api/restaurants/recommend", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: activeQuery,
          latitude: activeCoordinates.latitude,
          longitude: activeCoordinates.longitude,
          allergies: active.profile.allergies,
          foodAllergens: active.profile.foodAllergens ?? [],
        }),
      });
      const data = (await apiResponse.json()) as RestaurantRecommendationResponse & { error?: string };
      if (!apiResponse.ok) throw new ApiFailure(data.error);
      setResponse(data);
      setSelectedId(data.recommendations[0]?.place.id ?? null);
    } catch (reason) {
      setResponse(null);
      setSelectedId(null);
      setError(translateApiFailure(active.language, reason, "nearby.fetchFailed"));
    } finally {
      setLoading(false);
      active.onResultsChanged(Boolean(searchOptions?.revealResults));
    }
  }, [coordinates, query]);

  useEffect(() => { void search(); }, []);

  const submit = useCallback((event: FormEvent) => {
    event.preventDefault();
    void search({ revealResults: true });
  }, [search]);

  const useCurrentLocation = useCallback(() => {
    const active = latest.current;
    if (!active.locationSharingAllowed) {
      if (!window.confirm(active.t("nearby.locationConfirm"))) return;
      active.onAllowLocationSharing();
    }
    if (!navigator.geolocation) {
      setError(active.t("nearby.locationUnsupported"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setCoordinates(next);
      setUsingCurrentLocation(true);
      setLocating(false);
      void search({ coordinates: next, revealResults: true });
    }, () => {
      setLocating(false);
      setError(active.t("nearby.locationFailed"));
    }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 });
  }, [search]);

  return {
    query,
    setQuery,
    response,
    selectedId,
    setSelectedId,
    loading,
    locating,
    usingCurrentLocation,
    error,
    submit,
    useCurrentLocation,
  };
}
