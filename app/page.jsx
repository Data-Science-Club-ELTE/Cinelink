
"use client"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import { MovieGrid } from "@/components/movie-grid"
import { SearchBar } from "@/components/search"
import { useToast } from "@/components/ui/use-toast"
import { Button } from "@/components/ui/button"
import {
  Network,
  TrendingUp,
  RefreshCw,
  AlertCircle
} from "lucide-react"

const FETCH_TIMEOUT_MS = 30000

async function fetchWithTimeout(
  url,
  options = {}
) {
  const controller = new AbortController()

  const timer = setTimeout(
    () => controller.abort(),
    FETCH_TIMEOUT_MS
  )

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
}

export default function Home() {
  const [recommendations, setRecommendations] =
    useState([])

  const [recommendationInfo, setRecommendationInfo] =
    useState(null)

  const [userRatings, setUserRatings] = useState([])
  const [bookmarkedIds, setBookmarkedIds] = useState([])
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const searchVersion = useRef(0)

  const { toast } = useToast()

  async function loadRatings() {
    const response = await fetchWithTimeout(
      "/api/ratings",
      { cache: "no-store" }
    )

    if (response.status === 401) {
      setUserRatings([])
      return
    }

    if (!response.ok) {
      throw new Error("Unable to load ratings.")
    }

    const data = await response.json()

    setUserRatings(data.ratings || [])
  }

  async function loadBookmarks() {
    const response = await fetchWithTimeout(
      "/api/bookmarks",
      { cache: "no-store" }
    )

    if (response.status === 401) {
      setBookmarkedIds([])
      return
    }

    if (!response.ok) {
      throw new Error("Unable to load bookmarks.")
    }

    const data = await response.json()

    setBookmarkedIds(data.bookmarkedIds || [])
  }

  async function fetchRecommendations() {
    setLoading(true)
    setError("")

    try {
      const response = await fetchWithTimeout(
        "/api/recommendations",
        { cache: "no-store" }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.error || "Recommendation request failed."
        )
      }

      setRecommendations(data.recommendations || [])
      setRecommendationInfo(data)
    } catch (err) {
      setRecommendations([])
      setRecommendationInfo(null)
      setError(
        err.name === "AbortError"
          ? "Recommendation request timed out. Please try again."
          : err.message
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRatings().catch(() => {})
    loadBookmarks().catch(() => {})
    fetchRecommendations()
  }, [])

  async function handleRatingChange(movieId, rating) {
    try {
      const response = await fetch("/api/ratings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ movieId, rating })
      })

      if (response.status === 401) {
        toast({
          title: "Login required",
          description: "Please sign in to rate movies.",
          variant: "destructive"
        })

        return
      }

      if (!response.ok) {
        throw new Error("Failed to save rating")
      }

      setUserRatings(previous => {
        const remaining = previous.filter(
          entry => entry.movieId !== movieId
        )

        return rating === 0
          ? remaining
          : [...remaining, { movieId, rating }]
      })

      toast({
        title: "Rating saved",
        description:
          "Refresh recommendations to update your graph-based picks."
      })
    } catch {
      toast({
        title: "Error",
        description: "Failed to save rating.",
        variant: "destructive"
      })
    }
  }

  async function handleBookmarkToggle(movieId) {
    try {
      const isBookmarked = bookmarkedIds.includes(
        movieId
      )

      const response = await fetch("/api/bookmarks", {
        method: isBookmarked ? "DELETE" : "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ movieId })
      })

      if (response.status === 401) {
        toast({
          title: "Sign in to bookmark",
          description:
            "Please sign in to save movies.",
          variant: "destructive"
        })

        return
      }

      if (!response.ok) {
        throw new Error("Failed to update bookmark")
      }

      setBookmarkedIds(previous =>
        isBookmarked
          ? previous.filter(id => id !== movieId)
          : [...previous, movieId]
      )

      toast({
        title: isBookmarked
          ? "Bookmark removed"
          : "Movie bookmarked",
        description:
          "Refresh recommendations to update your list."
      })
    } catch {
      toast({
        title: "Error",
        description: "Failed to update bookmark.",
        variant: "destructive"
      })
    }
  }

  async function handleSearch(query) {
    const version = ++searchVersion.current

    if (!query.trim()) {
      setIsSearching(false)
      setSearchResults([])
      return
    }

    setIsSearching(true)

    try {
      const response = await fetchWithTimeout(
        `/api/movies?search=${encodeURIComponent(query)}`
      )

      if (!response.ok) {
        throw new Error("Search failed")
      }

      const data = await response.json()

      if (version === searchVersion.current) {
        setSearchResults(data.movies || [])
      }
    } catch {
      if (version === searchVersion.current) {
        setSearchResults([])

        toast({
          title: "Search error",
          description: "Unable to search movies.",
          variant: "destructive"
        })
      }
    }
  }

  async function handleRefreshRecommendations() {
    setIsSearching(false)
    setSearchResults([])
    searchVersion.current++

    await Promise.allSettled([
      loadRatings(),
      loadBookmarks()
    ])

    await fetchRecommendations()
  }

  const catalogueActive =
    recommendationInfo?.model === "catalogue_fallback"

  const graphActive =
    recommendationInfo?.model === "neo4j_graph_cf"

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">

      <header className="mb-10">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Discover your next favorite
        </h1>

        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
          Rate movies and discover personalized
          recommendations powered by our Neo4j
          movie preference graph.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="max-w-xl flex-1">
            <SearchBar onSearch={handleSearch} />
          </div>

          <Button asChild variant="outline">
            <Link href="/recommendations">
              Browse all movies
            </Link>
          </Button>

          <Button asChild variant="outline">
            <Link href="/graph-demo">
              Research demo
            </Link>
          </Button>
        </div>
      </header>

      {isSearching ? (
        <section className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">
              Search results
            </h2>

            <Button
              variant="outline"
              onClick={handleRefreshRecommendations}
            >
              Back to recommendations
            </Button>
          </div>

          {searchResults.length > 0 ? (
            <MovieGrid
              movies={searchResults}
              userRatings={userRatings}
              onRatingChange={handleRatingChange}
              bookmarkedIds={bookmarkedIds}
              onBookmarkToggle={handleBookmarkToggle}
            />
          ) : (
            <p className="py-12 text-center text-muted-foreground">
              No matching movies found.
            </p>
          )}
        </section>
      ) : (
        <section className="space-y-6">

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold">
              {graphActive
                ? "Personalized for you"
                : "Discover movies"}
            </h2>

            <Button
              variant="outline"
              disabled={loading}
              onClick={handleRefreshRecommendations}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${
                  loading ? "animate-spin" : ""
                }`}
              />

              {loading
                ? "Generating..."
                : "Refresh recommendations"}
            </Button>
          </div>

          {recommendationInfo && !loading && (
            <div className="rounded-xl border bg-card p-5">
              <div className="flex items-center gap-2 font-semibold">
                {graphActive ? (
                  <Network className="h-5 w-5 text-primary" />
                ) : (
                  <TrendingUp className="h-5 w-5 text-primary" />
                )}

                {graphActive
                  ? "Graph-based collaborative filtering"
                  : catalogueActive ? "Catalogue-based fallback" : "Training-data popularity baseline"}
              </div>

              <p className="mt-2 text-sm text-muted-foreground">
                {graphActive
                  ? "Recommended using shared movie preferences between you and MovieLens training users."
                  : catalogueActive ? "No eligible training-data recommendations are available. Showing unseen movies from the local catalogue." : "Showing movies liked by MovieLens training users while your personal preference profile is being established."}
              </p>

              <div className="mt-4 flex flex-wrap gap-3 text-sm">
                <span className="rounded-md bg-muted px-3 py-2">
                  Rated movies:{" "}
                  {recommendationInfo.ratedMovies}
                </span>

                <span className="rounded-md bg-muted px-3 py-2">
                  Mapped liked movies:{" "}
                  {recommendationInfo.likedMappedMovies}
                </span>

                <span className="rounded-md bg-muted px-3 py-2">
                  Model: {recommendationInfo.model}
                </span>
              </div>

              {!graphActive && (
                <p className="mt-4 text-sm">
                  {catalogueActive ? "Graph and training-popularity candidates are unavailable." : recommendationInfo.fallbackReason ===
                  "sign_in_required"
                    ? "Sign in and rate movies to receive personalized recommendations."
                    : recommendationInfo.fallbackReason ===
                      "no_graph_candidates"
                    ? "No suitable graph candidates were found. Try rating more movies."
                    : "Rate movies you enjoy with 4 or 5 stars, then refresh your recommendations."}
                </p>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-5"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5" />
                {error}
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex h-72 items-center justify-center">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : recommendations.length > 0 ? (
            <MovieGrid
              movies={recommendations}
              userRatings={userRatings}
              onRatingChange={handleRatingChange}
              bookmarkedIds={bookmarkedIds}
              onBookmarkToggle={handleBookmarkToggle}
            />
          ) : !error ? (
            <div className="rounded-xl border bg-card p-10 text-center">
              <p className="text-muted-foreground">
                No unseen recommendations are currently available.
              </p>

              <Button asChild className="mt-5">
                <Link href="/recommendations">
                  Browse all movies
                </Link>
              </Button>
            </div>
          ) : null}
        </section>
      )}

      <footer className="mt-12 border-t pt-6 text-center text-xs text-muted-foreground">
        CineLink · Data Science Club ELTE

        <p className="mt-2">
          Powered by MovieLens, Neo4j and TMDB.
        </p>

        <p className="mt-2">
          This product uses the TMDB API but is not
          endorsed or certified by TMDB.
        </p>
      </footer>
    </main>
  )
}
