
import neo4j from "neo4j-driver"
import { runQuery } from "@/lib/neo4j"

export const GRAPH_MODEL = "neo4j_graph_cf"
export const FALLBACK_MODEL = "training_popularity"
export const THRESHOLD = 4.0

export const PERSONALIZED_QUERY = `
  MATCH (target:User {id: $userId})
        -[a:RATED]->(shared:Movie)
        <-[b:RATED]-(neighbor:MovieLensUser)

  WHERE a.rating >= $threshold
    AND b.rating >= $threshold
    AND shared.movielensId IS NOT NULL

  WITH target, neighbor,
       count(DISTINCT shared) AS similarity

  MATCH (neighbor)-[r:RATED]->(candidate:Movie)

  WHERE r.rating >= $threshold
    AND candidate.movielensId IS NOT NULL
    AND NOT EXISTS {
      MATCH (target)-[:RATED|BOOKMARKED]->(candidate)
    }

  WITH candidate,
       sum(similarity) AS score,
       count(DISTINCT neighbor) AS supportingUsers

  ORDER BY score DESC,
           supportingUsers DESC,
           candidate.movielensId ASC

  LIMIT $limit

  OPTIONAL MATCH (candidate)-[:IN_GENRE]->(g:Genre)

  RETURN candidate.id AS id,
         candidate.movielensId AS movieId,
         candidate.title AS title,
         candidate.releaseYear AS releaseYear,
         candidate.imageUrl AS imageUrl,
         candidate.synopsis AS synopsis,
         candidate.voteAverage AS voteAverage,
         collect(DISTINCT g.name) AS genre,
         score,
         supportingUsers

  ORDER BY score DESC,
           supportingUsers DESC,
           movieId ASC
`

export const POPULARITY_QUERY = `
  MATCH (u:MovieLensUser)-[r:RATED]->(m:Movie)

  WHERE m.movielensId IS NOT NULL
    AND NOT EXISTS {
      MATCH (target:User {id: $userId})
            -[:RATED|BOOKMARKED]->(m)
    }

  WITH m,
       count(DISTINCT u) AS totalRaters,
       count(
         DISTINCT CASE
           WHEN r.rating >= $threshold THEN u
         END
       ) AS score

  WHERE score > 0

  ORDER BY score DESC,
           totalRaters DESC,
           m.movielensId ASC

  LIMIT $limit

  OPTIONAL MATCH (m)-[:IN_GENRE]->(g:Genre)

  RETURN m.id AS id,
         m.movielensId AS movieId,
         m.title AS title,
         m.releaseYear AS releaseYear,
         m.imageUrl AS imageUrl,
         m.synopsis AS synopsis,
         m.voteAverage AS voteAverage,
         collect(DISTINCT g.name) AS genre,
         score,
         totalRaters

  ORDER BY score DESC,
           totalRaters DESC,
           movieId ASC
`

export const CATALOGUE_MODEL = "catalogue_fallback"

export const CATALOGUE_QUERY = `
  MATCH (m:Movie)
  WHERE NOT EXISTS {
    MATCH (target:User {id: $userId})
          -[:RATED|BOOKMARKED]->(m)
  }

  WITH m
  ORDER BY coalesce(m.voteAverage, 0) DESC,
           coalesce(m.voteCount, 0) DESC,
           m.id ASC
  LIMIT $limit

  OPTIONAL MATCH (m)-[:IN_GENRE]->(g:Genre)

  RETURN m.id AS id,
         m.movielensId AS movieId,
         m.title AS title,
         m.releaseYear AS releaseYear,
         m.imageUrl AS imageUrl,
         m.synopsis AS synopsis,
         m.voteAverage AS voteAverage,
         collect(DISTINCT g.name) AS genre,
         coalesce(m.voteAverage, 0) AS score,
         coalesce(m.voteCount, 0) AS voteCount

  ORDER BY score DESC,
           voteCount DESC,
           id ASC
`

const PROFILE_QUERY = `
  MATCH (u:User {id: $userId})
  OPTIONAL MATCH (u)-[r:RATED]->(m:Movie)

  RETURN count(DISTINCT m) AS ratedMovies,
         count(
           DISTINCT CASE
             WHEN r.rating >= $threshold
              AND m.movielensId IS NOT NULL
             THEN m
           END
         ) AS likedMappedMovies
`

function formatRecommendation(movie, index) {
  return {
    ...movie,
    rank: index + 1,
    id: Number(movie.id),
    movieId: movie.movieId == null ? null : Number(movie.movieId),
    score: Number(movie.score),
    imageUrl: movie.imageUrl || "/placeholder.svg",
    synopsis: movie.synopsis || "No synopsis available.",
    genre: movie.genre || []
  }
}

export async function getPersonalizedGraphRecommendations(
  userId,
  limit = 20
) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 40
  ) {
    throw new Error("Invalid recommendation limit")
  }

  const params = {
    userId: userId || null,
    threshold: THRESHOLD,
    limit: neo4j.int(limit)
  }

  let profile = {
    ratedMovies: 0,
    likedMappedMovies: 0
  }

  if (userId) {
    const profiles = await runQuery(
      PROFILE_QUERY,
      params
    )

    profile = {
      ratedMovies: Number(
        profiles[0]?.ratedMovies || 0
      ),
      likedMappedMovies: Number(
        profiles[0]?.likedMappedMovies || 0
      )
    }

    if (profile.likedMappedMovies > 0) {
      const graphRows = await runQuery(
        PERSONALIZED_QUERY,
        params
      )

      if (graphRows.length > 0) {
        return {
          model: GRAPH_MODEL,
          personalized: true,
          fallbackReason: null,
          threshold: THRESHOLD,
          dataSource: "MovieLens training graph",
          ...profile,
          recommendations: graphRows.map(
            formatRecommendation
          )
        }
      }
    }
  }

  const popularRows = await runQuery(
    POPULARITY_QUERY,
    params
  )

  if (popularRows.length === 0) {
    const catalogueRows = await runQuery(
      CATALOGUE_QUERY,
      params
    )

    return {
      model: CATALOGUE_MODEL,
      personalized: false,
      fallbackReason: "no_training_candidates",
      threshold: THRESHOLD,
      dataSource: "Local movie catalogue",
      ...profile,
      recommendations: catalogueRows.map(
        formatRecommendation
      )
    }
  }

  let fallbackReason

  if (!userId) {
    fallbackReason = "sign_in_required"
  } else if (profile.likedMappedMovies === 0) {
    fallbackReason = "insufficient_positive_ratings"
  } else {
    fallbackReason = "no_graph_candidates"
  }

  return {
    model: FALLBACK_MODEL,
    personalized: false,
    fallbackReason,
    threshold: THRESHOLD,
    dataSource: "MovieLens training graph",
    ...profile,
    recommendations: popularRows.map(
      formatRecommendation
    )
  }
}
