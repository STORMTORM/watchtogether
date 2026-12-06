import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";
import { generateRandomUsername } from "@/lib/username-generator";
import type { IdentityResult, Profile } from "@/types/profile";

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes
const MAX_USERNAME_ATTEMPTS = 5;

let inFlightInit: Promise<IdentityResult> | null = null;
let lastSeenUpdatedAtMs = 0;
let hasPendingLastSeenRetry = false;

async function ensureProfileForUser(userId: string): Promise<Profile> {
  const client = requireSupabase();

  const { data: existing, error: fetchError } = await client
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (fetchError) {
    throw new Error(fetchError.message);
  }

  if (existing) {
    return existing as Profile;
  }

  for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt++) {
    const candidate = generateRandomUsername();
    const { data: inserted, error: insertError } = await client
      .from("profiles")
      .insert({
        id: userId,
        username: candidate,
      })
      .select("*")
      .single();

    if (!insertError && inserted) {
      return inserted as Profile;
    }

    // 23505 = unique_violation (either username collision or concurrent insert)
    if (insertError?.code === "23505") {
      const { data: raceProfile } = await client
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      if (raceProfile) {
        return raceProfile as Profile;
      }
      continue;
    }

    throw new Error(insertError?.message ?? "Failed to create profile");
  }

  throw new Error("Could not allocate a unique username. Please try again.");
}

async function runInitializeIdentity(): Promise<IdentityResult> {
  const client = requireSupabase();

  const { data: sessionData, error: sessionError } =
    await client.auth.getSession();

  if (sessionError) {
    throw new Error(sessionError.message);
  }

  let user = sessionData.session?.user ?? null;

  if (!user) {
    const { data: anonData, error: anonError } =
      await client.auth.signInAnonymously();

    if (anonError) {
      throw new Error(anonError.message);
    }

    user = anonData.user;
  }

  if (!user) {
    throw new Error("Anonymous authentication did not return a user.");
  }

  const profile = await ensureProfileForUser(user.id);

  return {
    guestId: user.id,
    username: profile.username,
    profile,
  };
}

/**
 * Restores the persisted Supabase anonymous session (or creates one on first
 * launch) and fetches/creates the matching profile row. Safe for concurrent calls.
 */
export async function initializeIdentity(): Promise<IdentityResult> {
  if (inFlightInit) {
    return inFlightInit;
  }

  inFlightInit = runInitializeIdentity().finally(() => {
    inFlightInit = null;
  });

  return inFlightInit;
}

/**
 * Updates the user's custom username while preserving their permanent UUID.
 */
export async function updateProfileUsername(
  guestId: string,
  rawUsername: string
): Promise<Profile> {
  const candidate = rawUsername.trim();
  if (candidate.length < 2) {
    throw new Error("Username must be at least 2 characters.");
  }
  if (candidate.length > 24) {
    throw new Error("Username must be 24 characters or fewer.");
  }

  const client = requireSupabase();
  const { data, error } = await client
    .from("profiles")
    .update({
      username: candidate,
      last_seen_at: new Date().toISOString(),
    })
    .eq("id", guestId)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("That username is already taken. Try another.");
    }
    throw new Error(error.message ?? "Failed to update username");
  }

  if (!data) {
    throw new Error("Failed to update username");
  }

  lastSeenUpdatedAtMs = Date.now();
  hasPendingLastSeenRetry = false;
  return data as Profile;
}

/**
 * Regenerates the user's random username while preserving their permanent UUID.
 */
export async function regenerateProfileUsername(
  guestId: string
): Promise<Profile> {
  const client = requireSupabase();

  for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt++) {
    const candidate = generateRandomUsername();
    const { data, error } = await client
      .from("profiles")
      .update({
        username: candidate,
        last_seen_at: new Date().toISOString(),
      })
      .eq("id", guestId)
      .select("*")
      .single();

    if (!error && data) {
      lastSeenUpdatedAtMs = Date.now();
      hasPendingLastSeenRetry = false;
      return data as Profile;
    }

    if (error?.code === "23505") {
      continue;
    }

    throw new Error(error?.message ?? "Failed to update username");
  }

  throw new Error("Could not allocate a unique username. Please try again.");
}

/**
 * Throttled foreground activity heartbeat. Updates profiles.last_seen_at at most
 * once per 5 minutes (unless retrying a previous network failure).
 */
export async function touchLastSeen(guestId: string): Promise<void> {
  if (!isSupabaseConfigured || !guestId) return;

  const now = Date.now();
  const withinThrottleWindow = now - lastSeenUpdatedAtMs < LAST_SEEN_THROTTLE_MS;
  if (withinThrottleWindow && !hasPendingLastSeenRetry) {
    return;
  }

  try {
    const client = requireSupabase();
    const { error } = await client
      .from("profiles")
      .update({ last_seen_at: new Date(now).toISOString() })
      .eq("id", guestId);

    if (error) {
      hasPendingLastSeenRetry = true;
      return;
    }

    lastSeenUpdatedAtMs = now;
    hasPendingLastSeenRetry = false;
  } catch {
    hasPendingLastSeenRetry = true;
  }
}
