
import { isNeo4jConfigured } from "@/lib/neo4j"
import { getCurrentUser } from "@/lib/auth-utils"
import {
  getPersonalizedGraphRecommendations
} from "@/lib/personalized-graph"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function generateRecommendations() {
  try {
    if (!isNeo4jConfigured()) {
      return Response.json(
        {
          error: "Recommendation database unavailable.",
          recommendations: []
        },
        { status: 503 }
      )
    }

    const user = await getCurrentUser()

    const result =
      await getPersonalizedGraphRecommendations(
        user?.id || null,
        20
      )

    return Response.json(
      result,
      {
        headers: {
          "Cache-Control": "private, no-store"
        }
      }
    )
  } catch (error) {
    console.error(
      "Personalized recommendation failed:",
      error.code || error.name
    )

    return Response.json(
      {
        error: "Unable to generate recommendations.",
        recommendations: []
      },
      { status: 500 }
    )
  }
}

export async function GET() {
  return generateRecommendations()
}

export async function POST() {
  return generateRecommendations()
}
