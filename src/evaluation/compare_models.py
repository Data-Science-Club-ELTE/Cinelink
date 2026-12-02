
"""Compare popularity and Neo4j collaborative filtering on held-out data."""

import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean

from .metrics import precision_at_k, recall_at_k, ndcg_at_k
from ..recommenders.popularity import (
    load_ratings,
    fit_popularity,
    recommend_popular,
    write_recommendations,
)

THRESHOLD = 4.0
KS = (5, 10)


def load_mapping(path):
    """Load validated one-to-one MovieLens/TMDB mappings."""
    mapping = {}
    tmdb_ids = set()

    with open(path, newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)

        if not {"movieId", "tmdbId"} <= set(reader.fieldnames or []):
            raise ValueError("Invalid mapping CSV header.")

        for row in reader:
            movie_id = int(row["movieId"])
            tmdb_id = int(row["tmdbId"])

            if movie_id <= 0 or tmdb_id <= 0:
                raise ValueError("Mapping IDs must be positive.")

            if movie_id in mapping or tmdb_id in tmdb_ids:
                raise ValueError("Duplicate movie mapping.")

            mapping[movie_id] = tmdb_id
            tmdb_ids.add(tmdb_id)

    if not mapping:
        raise ValueError("Mapping is empty.")

    return mapping


def validate_split(train, test):
    """Reject invalid or overlapping rating interactions."""
    if not train or not test:
        raise ValueError("Training and test data must not be empty.")

    for name, ratings in (("train", train), ("test", test)):
        pairs = set()

        for rating in ratings:
            pair = (rating.user_id, rating.movie_id)

            if rating.user_id <= 0 or rating.movie_id <= 0:
                raise ValueError(f"Invalid IDs in {name}.")

            if rating.rating not in (
                0.5, 1.0, 1.5, 2.0, 2.5,
                3.0, 3.5, 4.0, 4.5, 5.0
            ):
                raise ValueError(f"Invalid rating in {name}.")

            if pair in pairs:
                raise ValueError(f"Duplicate interaction in {name}.")

            pairs.add(pair)

    train_pairs = {(r.user_id, r.movie_id) for r in train}
    test_pairs = {(r.user_id, r.movie_id) for r in test}

    if train_pairs & test_pairs:
        raise ValueError("Data leakage: overlapping interactions.")


def load_graph_recommendations(path, users, train, mapping, k=10):
    """Load and strictly validate graph recommendation output."""
    seen = defaultdict(set)
    liked_movies = set()

    for rating in train:
        seen[rating.user_id].add(rating.movie_id)

        if rating.rating >= THRESHOLD:
            liked_movies.add(rating.movie_id)

    grouped = defaultdict(list)

    with open(path, newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)

        if reader.fieldnames != [
            "userId", "rank", "movieId", "score"
        ]:
            raise ValueError("Invalid graph recommendation header.")

        for row in reader:
            user = int(row["userId"])
            rank = int(row["rank"])
            movie = int(row["movieId"])
            score = int(row["score"])

            if user not in users:
                raise ValueError(f"Unknown user: {user}")

            if movie not in mapping:
                raise ValueError(f"Unmapped movie: {movie}")

            if movie not in liked_movies:
                raise ValueError(f"No positive training feedback: {movie}")

            if movie in seen[user]:
                raise ValueError(
                    f"Previously rated movie: user {user}, movie {movie}"
                )

            if not 1 <= rank <= k or score <= 0:
                raise ValueError("Invalid recommendation rank or score.")

            grouped[user].append((rank, movie, score))

    recommendations = {}

    for user in sorted(users):
        rows = sorted(grouped[user])

        ranks = [rank for rank, _, _ in rows]
        movies = [movie for _, movie, _ in rows]
        scores = [score for _, _, score in rows]

        if ranks != list(range(1, len(rows) + 1)):
            raise ValueError(f"Invalid ranks for user {user}.")

        if len(movies) != len(set(movies)):
            raise ValueError(f"Duplicate movies for user {user}.")

        if scores != sorted(scores, reverse=True):
            raise ValueError(f"Invalid score order for user {user}.")

        recommendations[user] = [
            (movie, score) for _, movie, score in rows
        ]

    return recommendations


def reference_graph_recommendations(train, users, k=10):
    """Independently reproduce graph scoring using Python sets.

    Uses mapped training interactions only.
    No Neo4j connection or test ratings are required.
    """
    seen = defaultdict(set)
    likes = defaultdict(set)
    likers = defaultdict(set)

    for rating in train:
        user = rating.user_id
        movie = rating.movie_id

        seen[user].add(movie)

        if rating.rating >= THRESHOLD:
            likes[user].add(movie)
            likers[movie].add(user)

    recommendations = {}

    for user in sorted(users):
        similarity = Counter()

        for movie in likes[user]:
            for neighbor in likers[movie]:
                if neighbor != user:
                    similarity[neighbor] += 1

        scores = Counter()
        supporting_users = Counter()

        for neighbor, weight in similarity.items():
            for movie in likes[neighbor] - seen[user]:
                scores[movie] += weight
                supporting_users[movie] += 1

        ranked = sorted(
            scores,
            key=lambda movie: (
                -scores[movie],
                -supporting_users[movie],
                movie,
            ),
        )

        recommendations[user] = [
            (movie, scores[movie]) for movie in ranked[:k]
        ]

    return recommendations


def verify_graph_scores(graph, reference):
    """Require exact agreement with independent Python scoring."""
    if set(graph) != set(reference):
        raise ValueError("Graph and reference user sets differ.")

    mismatches = [
        user for user in sorted(reference)
        if graph[user] != reference[user]
    ]

    if mismatches:
        raise ValueError(
            f"Graph scoring mismatch for {len(mismatches)} users. "
            f"First mismatches: {mismatches[:10]}"
        )

    return len(reference)


def evaluate_rankings(recommendations, relevant, users, ks=KS):
    """Macro-average metrics over the same eligible users."""
    eligible = sorted(
        user for user in relevant if relevant[user]
    )

    if not eligible:
        raise ValueError("No eligible evaluation users.")

    metrics = {}

    for k in ks:
        precision = []
        recall = []
        ndcg = []

        for user in eligible:
            ranked = [
                movie
                for movie, _ in recommendations.get(user, [])
            ]

            precision.append(
                precision_at_k(ranked, relevant[user], k)
            )
            recall.append(
                recall_at_k(ranked, relevant[user], k)
            )
            ndcg.append(
                ndcg_at_k(ranked, relevant[user], k)
            )

        metrics[f"@{k}"] = {
            "precision": mean(precision),
            "recall": mean(recall),
            "ndcg": mean(ndcg),
        }

    covered = sum(
        bool(recommendations.get(user)) for user in users
    )

    eligible_covered = sum(
        bool(recommendations.get(user)) for user in eligible
    )

    return {
        "metrics": metrics,
        "recommendation_rows": sum(
            len(recommendations.get(user, []))
            for user in users
        ),
        "users_with_recommendations": covered,
        "users_without_recommendations": len(users) - covered,
        "user_coverage": covered / len(users),
        "eligible_user_coverage": (
            eligible_covered / len(eligible)
        ),
        "users_with_full_top10": sum(
            len(recommendations.get(user, [])) >= max(ks)
            for user in users
        ),
    }


def compare_models(train, test, mapping, graph_path):
    """Evaluate all three models under a common protocol."""
    validate_split(train, test)

    users = {r.user_id for r in test}
    training_users = {r.user_id for r in train}

    if not users <= training_users:
        raise ValueError("Test users missing from training data.")

    mapped_train = [
        rating for rating in train
        if rating.movie_id in mapping
    ]

    if not mapped_train:
        raise ValueError("No mapped training interactions.")

    relevant = defaultdict(set)

    for rating in test:
        if rating.rating >= THRESHOLD:
            relevant[rating.user_id].add(rating.movie_id)

    # Fit both popularity models using training data only.
    original_model = fit_popularity(train, THRESHOLD)
    mapped_model = fit_popularity(mapped_train, THRESHOLD)

    original = recommend_popular(
        original_model, users, max(KS)
    )

    mapped = recommend_popular(
        mapped_model, users, max(KS)
    )

    # Validate Neo4j output before computing evaluation metrics.
    graph = load_graph_recommendations(
        graph_path, training_users, train, mapping, max(KS)
    )

    # Independently verify exact scores and ranking.
    reference = reference_graph_recommendations(
        mapped_train, training_users, max(KS)
    )

    verified_users = verify_graph_scores(graph, reference)

    models = {
        "original_popularity": evaluate_rankings(
            original, relevant, users
        ),
        "mapped_popularity": evaluate_rankings(
            mapped, relevant, users
        ),
        "neo4j_graph_cf": evaluate_rankings(
            graph, relevant, users
        ),
    }

    original_catalog = {
        movie for movie, _ in original_model.ranking
    }

    mapped_catalog = {
        movie for movie, _ in mapped_model.ranking
    }

    report = {
        "relevance_threshold": THRESHOLD,
        "training_ratings": len(train),
        "mapped_training_ratings": len(mapped_train),
        "excluded_training_ratings": (
            len(train) - len(mapped_train)
        ),
        "test_ratings": len(test),
        "training_users": len(training_users),
        "test_users": len(users),
        "evaluated_users": len(relevant),
        "excluded_users": len(users) - len(relevant),
        "overlapping_interactions": 0,
        "graph_scoring_verified_users": verified_users,
        "original_candidate_movies": len(original_catalog),
        "mapped_candidate_movies": len(mapped_catalog),
        "relevant_test_interactions": sum(
            len(movies) for movies in relevant.values()
        ),
        "relevant_test_interactions_outside_mapped_catalog": sum(
            len(movies - mapped_catalog)
            for movies in relevant.values()
        ),
        "graph_users_without_recommendations": sorted(
            user for user in users if not graph[user]
        ),
        "models": models,
        "graph_minus_baselines": {},
    }

    for baseline in (
        "original_popularity", "mapped_popularity"
    ):
        report["graph_minus_baselines"][baseline] = {
            f"@{k}": {
                metric: (
                    models["neo4j_graph_cf"]["metrics"][f"@{k}"][metric]
                    - models[baseline]["metrics"][f"@{k}"][metric]
                )
                for metric in ("precision", "recall", "ndcg")
            }
            for k in KS
        }

    return report, mapped


def main():
    parser = argparse.ArgumentParser(
        description="Compare CineLink recommendation models."
    )

    parser.add_argument(
        "--train", default="data/processed/train.csv"
    )
    parser.add_argument(
        "--test", default="data/processed/test.csv"
    )
    parser.add_argument(
        "--mapping",
        default="data/processed/validated_mapping.csv",
    )
    parser.add_argument(
        "--graph", default="data/processed/graph_top10.csv"
    )
    parser.add_argument(
        "--out",
        default="data/processed/model_comparison.json",
    )
    parser.add_argument(
        "--mapped-recommendations",
        default="data/processed/mapped_popularity_top10.csv",
    )

    args = parser.parse_args()

    train = load_ratings(args.train)
    test = load_ratings(args.test)
    mapping = load_mapping(args.mapping)

    report, mapped = compare_models(
        train, test, mapping, args.graph
    )

    output = Path(args.out)
    output.parent.mkdir(parents=True, exist_ok=True)

    output.write_text(
        json.dumps(report, indent=4) + "\n",
        encoding="utf-8",
    )

    mapped_output = Path(args.mapped_recommendations)
    mapped_output.parent.mkdir(parents=True, exist_ok=True)

    write_recommendations(mapped, mapped_output)

    print(json.dumps(report, indent=4))
    print(f"\nComparison saved to: {output}")
    print(f"Mapped baseline saved to: {mapped_output}")


if __name__ == "__main__":
    main()
