
"""Tests for CineLink model comparison and graph score verification."""

import tempfile
import unittest
from pathlib import Path

from src.recommenders.popularity import Rating
from src.evaluation.compare_models import (
    load_mapping,
    validate_split,
    load_graph_recommendations,
    reference_graph_recommendations,
    verify_graph_scores,
    evaluate_rankings,
    compare_models,
)


class TestModelComparison(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)

        self.train = [
            Rating(1, 10, 5.0),
            Rating(1, 20, 4.0),
            Rating(1, 40, 2.0),
            Rating(2, 10, 5.0),
            Rating(2, 20, 5.0),
            Rating(2, 30, 5.0),
            Rating(2, 40, 5.0),
            Rating(3, 10, 4.0),
            Rating(3, 30, 4.0),
            Rating(3, 50, 5.0),
            Rating(4, 10, 1.0),
        ]

        self.users = {1, 2, 3, 4}

        self.mapping = {
            movie: movie + 100
            for movie in (10, 20, 30, 40, 50)
        }

    def write_csv(self, filename, content):
        path = self.directory / filename
        path.write_text(content, encoding="utf-8")
        return path

    def write_graph(self, rows):
        return self.write_csv(
            "graph.csv",
            "userId,rank,movieId,score\n" + rows,
        )

    def test_valid_mapping(self):
        path = self.write_csv(
            "mapping.csv",
            "movieId,tmdbId\n10,110\n20,120\n",
        )

        self.assertEqual(
            load_mapping(path),
            {10: 110, 20: 120},
        )

    def test_duplicate_mapping_rejected(self):
        path = self.write_csv(
            "mapping.csv",
            "movieId,tmdbId\n10,110\n20,110\n",
        )

        with self.assertRaises(ValueError):
            load_mapping(path)

    def test_train_test_overlap_rejected(self):
        with self.assertRaisesRegex(ValueError, "leakage"):
            validate_split(
                self.train,
                [Rating(1, 10, 5.0)],
            )

    def test_duplicate_training_interaction_rejected(self):
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            validate_split(
                self.train + [self.train[0]],
                [Rating(1, 30, 5.0)],
            )

    def test_reference_graph_known_scores(self):
        result = reference_graph_recommendations(
            self.train, self.users
        )

        # User 2 shares two likes with user 1.
        # User 3 shares one like with user 1.
        # Movie 30 receives a combined score of 3.
        # Movie 50 receives a score of 1.
        # Movie 40 must be excluded because user 1 rated it.

        self.assertEqual(
            result[1],
            [(30, 3), (50, 1)],
        )

    def test_user_without_likes(self):
        result = reference_graph_recommendations(
            self.train, self.users
        )

        self.assertEqual(result[4], [])

    def test_graph_tie_breaking(self):
        train = [
            Rating(1, 10, 5.0),
            Rating(1, 20, 5.0),
            Rating(2, 10, 5.0),
            Rating(2, 20, 5.0),
            Rating(2, 30, 5.0),
            Rating(3, 10, 5.0),
            Rating(3, 40, 5.0),
            Rating(3, 50, 5.0),
            Rating(4, 20, 5.0),
            Rating(4, 40, 5.0),
            Rating(4, 50, 5.0),
        ]

        result = reference_graph_recommendations(
            train, {1}
        )

        # All candidates score 2.
        # Movies 40 and 50 have two supporting users.
        # Movie 30 has only one supporting user.
        self.assertEqual(
            result[1],
            [(40, 2), (50, 2), (30, 2)],
        )

    def test_graph_output_loading(self):
        path = self.write_graph(
            "1,1,30,3\n1,2,50,1\n"
        )

        result = load_graph_recommendations(
            path,
            self.users,
            self.train,
            self.mapping,
        )

        self.assertEqual(
            result[1],
            [(30, 3), (50, 1)],
        )

        self.assertEqual(result[4], [])

    def test_seen_movie_rejected(self):
        path = self.write_graph("1,1,40,2\n")

        with self.assertRaisesRegex(
            ValueError, "Previously rated"
        ):
            load_graph_recommendations(
                path,
                self.users,
                self.train,
                self.mapping,
            )

    def test_duplicate_recommendations_rejected(self):
        path = self.write_graph(
            "1,1,30,3\n1,2,30,2\n"
        )

        with self.assertRaisesRegex(
            ValueError, "Duplicate"
        ):
            load_graph_recommendations(
                path,
                self.users,
                self.train,
                self.mapping,
            )

    def test_invalid_ranks_rejected(self):
        path = self.write_graph(
            "1,1,30,3\n1,3,50,1\n"
        )

        with self.assertRaisesRegex(
            ValueError, "Invalid ranks"
        ):
            load_graph_recommendations(
                path,
                self.users,
                self.train,
                self.mapping,
            )

    def test_exact_scoring_verification(self):
        expected = {1: [(30, 3)], 4: []}

        self.assertEqual(
            verify_graph_scores(expected, expected),
            2,
        )

    def test_scoring_mismatch_rejected(self):
        actual = {1: [(30, 2)]}
        expected = {1: [(30, 3)]}

        with self.assertRaisesRegex(
            ValueError, "scoring mismatch"
        ):
            verify_graph_scores(actual, expected)

    def test_empty_recommendations_count_in_metrics(self):
        recommendations = {
            1: [(30, 3)],
            4: [],
        }

        relevant = {
            1: {30},
            4: {50},
        }

        result = evaluate_rankings(
            recommendations,
            relevant,
            {1, 4},
        )

        self.assertAlmostEqual(
            result["metrics"]["@5"]["precision"],
            0.1,
        )

        self.assertAlmostEqual(
            result["metrics"]["@5"]["recall"],
            0.5,
        )

        self.assertAlmostEqual(
            result["metrics"]["@5"]["ndcg"],
            0.5,
        )

        self.assertEqual(
            result["eligible_user_coverage"],
            0.5,
        )

    def test_complete_comparison(self):
        test = [
            Rating(1, 30, 5.0),
            Rating(4, 50, 5.0),
        ]

        reference = reference_graph_recommendations(
            self.train, self.users
        )

        rows = []

        for user, items in reference.items():
            for rank, (movie, score) in enumerate(
                items, start=1
            ):
                rows.append(
                    f"{user},{rank},{movie},{score}\n"
                )

        path = self.write_graph("".join(rows))

        report, mapped = compare_models(
            self.train,
            test,
            self.mapping,
            path,
        )

        self.assertEqual(report["evaluated_users"], 2)

        self.assertEqual(
            report["graph_scoring_verified_users"],
            4,
        )

        self.assertEqual(
            report["overlapping_interactions"],
            0,
        )

        self.assertEqual(
            set(report["models"]),
            {
                "original_popularity",
                "mapped_popularity",
                "neo4j_graph_cf",
            },
        )

        self.assertEqual(
            report["models"]["neo4j_graph_cf"][
                "eligible_user_coverage"
            ],
            0.5,
        )


if __name__ == "__main__":
    unittest.main()
