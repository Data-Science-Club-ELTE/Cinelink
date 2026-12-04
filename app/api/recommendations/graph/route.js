
import neo4j from "neo4j-driver"
import { getDriver, isNeo4jConfigured } from "@/lib/neo4j"
import { getCurrentUser } from "@/lib/auth-utils"
import graphRecommender from "@/scripts/recommend-graph.cjs"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const { recommendGraph } = graphRecommender

const MODEL = "neo4j_graph_cf"
const THRESHOLD = 4.0

export async function GET(request) {
  let session

  try {
    const user = process.env.DEMO_MODE === "true" ? null : await getCurrentUser()

    if (!user && process.env.DEMO_MODE !== "true") {
      return Response.json(
        { error: "Please sign in first." },
        { status: 401 }
      )
    }

    if (!isNeo4jConfigured()) {
      return Response.json(
        { error: "Neo4j is not configured." },
        { status: 503 }
      )
    }

    const { searchParams } = new URL(request.url)

    const rawUserId = searchParams.get("userId") || "1"
    const rawK = searchParams.get("k") || "10"

    const userId = Number(rawUserId)
    const k = Number(rawK)

    if (
      !/^\d+$/.test(rawUserId) ||
      !Number.isSafeInteger(userId) ||
      userId < 1 ||
      userId > 610
    ) {
      return Response.json(
        { error: "MovieLens user ID must be between 1 and 610." },
        { status: 400 }
      )
    }

    if (
      !/^\d+$/.test(rawK) ||
      !Number.isSafeInteger(k) ||
      k < 1 ||
      k > 10
    ) {
      return Response.json(
        { error: "K must be between 1 and 10." },
        { status: 400 }
      )
    }

    session = getDriver().session({
      defaultAccessMode: neo4j.session.READ
    })

    const profileResult = await session.executeRead(tx =>
      tx.run(
        `
        MATCH (u:MovieLensUser {userId: $userId})
        OPTIONAL MATCH (u)-[r:RATED]->(:Movie)
        RETURN u.userId AS userId,
               count(r) AS trainingRatings,
               count(
                 CASE WHEN r.rating >= $threshold
                 THEN 1 END
               ) AS likedMovies
        `,
        {
          userId: neo4j.int(userId),
          threshold: THRESHOLD
        }
      )
    )

    if (profileResult.records.length === 0) {
      return Response.json(
        { error: "MovieLens user not found." },
        { status: 404 }
      )
    }

    const profile = profileResult.records[0]

    // Invoke the same algorithm used in offline evaluation.
    const rows = await recommendGraph(
      session,
      userId,
      k,
      THRESHOLD
    )

    const metadata = new Map()

    if (rows.length > 0) {
      const result = await session.executeRead(tx =>
        tx.run(
          `
          MATCH (m:Movie)
          WHERE m.movielensId IN $movieIds
          OPTIONAL MATCH (m)-[:IN_GENRE]->(g:Genre)
          RETURN m.movielensId AS movieId,
                 m.imageUrl AS imageUrl,
                 m.synopsis AS synopsis,
                 m.releaseYear AS releaseYear,
                 collect(DISTINCT g.name) AS genres
          `,
          {
            movieIds: rows.map(row =>
              neo4j.int(row.movieId)
            )
          }
        )
      )

      for (const record of result.records) {
        metadata.set(
          Number(record.get("movieId")),
          {
            imageUrl:
              record.get("imageUrl") || "/placeholder.svg",
            synopsis:
              record.get("synopsis") || "No synopsis available.",
            releaseYear:
              record.get("releaseYear") ?? null,
            genres: record.get("genres") || []
          }
        )
      }
    }

    const recommendations = rows.map(row => ({
      ...row,
      ...metadata.get(row.movieId)
    }))

    return Response.json(
      {
        model: MODEL,
        dataSource: "MovieLens training graph",
        userId,
        k,
        threshold: THRESHOLD,
        trainingRatings: Number(
          profile.get("trainingRatings")
        ),
        likedMovies: Number(
          profile.get("likedMovies")
        ),
        count: recommendations.length,
        recommendations
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    )
  } catch (error) {
    console.error(
      "Graph recommendation API failed:",
      error.code || error.name
    )

    return Response.json(
      { error: "Unable to generate graph recommendations." },
      { status: 500 }
    )
  } finally {
    if (session) {
      await session.close()
    }
  }
}

