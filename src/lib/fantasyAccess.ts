/**
 * Catalog vs custom episode access (story_episodes).
 * Catalog: WHERE is_custom = FALSE AND published = TRUE
 * Custom nodes: owner_session_id === current session (+ age_verified if regulated).
 */

export type EpisodeAccessRow = {
  id: string;
  is_custom: boolean;
  published: boolean;
  owner_session_id: string | null;
};

export type SessionAccessContext = {
  sessionId: string;
  ageVerified: boolean;
  regulated: boolean;
};

/** SQL fragment for public catalog listings on story_episodes (migrations/004). */
export const CATALOG_EPISODE_WHERE =
  "is_custom = FALSE AND published = TRUE" as const;

/** Fully qualified catalog filter for queries against story_episodes. */
export const CATALOG_STORY_EPISODES_SQL =
  "SELECT * FROM story_episodes WHERE is_custom = FALSE AND published = TRUE" as const;

export function isCatalogEpisode(episode: EpisodeAccessRow): boolean {
  return episode.is_custom === false && episode.published === true;
}

export function filterCatalogEpisodes<T extends EpisodeAccessRow>(
  episodes: T[],
): T[] {
  return episodes.filter(isCatalogEpisode);
}

/**
 * Custom episode node access only if owner_session_id === current session.
 * In regulated jurisdictions, also require age_verified.
 */
export function canAccessEpisodeNodes(
  episode: EpisodeAccessRow,
  session: SessionAccessContext,
): { allowed: boolean; reason: string | null } {
  if (!episode.is_custom) {
    if (!episode.published) {
      return { allowed: false, reason: "unpublished" };
    }
    if (session.regulated && !session.ageVerified) {
      return { allowed: false, reason: "age_verification_required" };
    }
    return { allowed: true, reason: null };
  }

  if (episode.owner_session_id !== session.sessionId) {
    return { allowed: false, reason: "owner_session_mismatch" };
  }

  if (session.regulated && !session.ageVerified) {
    return { allowed: false, reason: "age_verification_required" };
  }

  return { allowed: true, reason: null };
}
