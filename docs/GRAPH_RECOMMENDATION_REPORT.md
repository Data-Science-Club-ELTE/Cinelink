# CineLink V2 — Graph-Based Collaborative Filtering

## 1. Objective

Implement a graph-based movie recommendation algorithm using the existing Neo4j V2 graph and MovieLens Latest Small training interactions.

This algorithm extends the popularity baseline and supports the original CineLink graph-based recommendation objectives while preserving existing V1 website functionality.

## 2. Graph Structure

The recommender uses the following Neo4j node types and relationships:

- MovieLensUser
- Movie
- RATED

MovieLens users remain separate from registered CineLink website users.

Movie nodes retain both their TMDB and MovieLens identifiers.

## 3. Recommendation Algorithm

The algorithm implements user-based collaborative filtering through Neo4j graph traversal.

1. Identify movies rated at least 4.0 by the target user.
2. Identify other MovieLens users who also liked these movies.
3. Calculate similarity using the number of shared liked movies.
4. Identify unseen movies liked by similar users.
5. Calculate each candidate's recommendation score by summing the similarity scores of its supporting users.
6. Rank candidate movies by recommendation score.

Ranking ties are resolved by:

- Higher number of supporting users.
- Smaller MovieLens movie ID.

All movies previously rated by the target user in the training dataset are excluded, regardless of rating.

Recommendation scores represent graph-based preference evidence, not predicted star ratings.

## 4. Data Leakage Prevention

The recommender queries the Neo4j training graph using read-only transactions.

Held-out test ratings are not accessed during recommendation generation.

The graph contains 80,870 validated training rating relationships. A total of 26 original training interactions were excluded during graph ingestion because they lacked validated movie mappings.

The V2 integrity verification confirmed zero test-set leakage.

## 5. Recommendation Generation Results

| Metric | Result |
|---|---:|
| MovieLens users | 610 |
| Validated mapped movies | 9,732 |
| Training rating relationships | 80,870 |
| Requested recommendations per user | 10 |
| Users receiving recommendations | 609 |
| Users receiving 10 recommendations | 609 |
| Users without recommendations | 1 |
| Total recommendations | 6,090 |
| User recommendation coverage | 99.84% |
| Duplicate recommendations | 0 |
| Previously rated movies recommended | 0 |

## 6. Example Recommendations

MovieLens user 1 received the following top three recommendations:

| Rank | Movie | Score | Supporting users |
|---|---|---:|---:|
| 1 | Forrest Gump (1994) | 2498 | 201 |
| 2 | The Shawshank Redemption (1994) | 2478 | 222 |
| 3 | Terminator 2: Judgment Day (1991) | 2082 | 126 |

These recommendations were generated directly from the Neo4j training graph.

## 7. User Coverage Limitation

MovieLens user 442 received no recommendations.

Investigation identified:

- Training ratings: 16
- Movies rated at least 4.0: 0
- Mapped liked movies: 0
- Average training rating: 1.281

The algorithm requires positive shared preferences to identify similar users. Therefore, this user cannot receive recommendations through the current approach.

No popularity fallback is applied, allowing the graph-based algorithm to be evaluated independently.

## 8. Validation

The generated recommendation output was checked for:

- Valid MovieLens users.
- Validated movie mappings.
- Positive training feedback for recommended movies.
- Previously rated movie exclusion.
- Duplicate recommendation prevention.
- Valid recommendation ranks.
- Positive recommendation scores.
- Descending score order.

All output validation checks passed.

Repeated execution for MovieLens user 1 produced identical CSV file hashes.

All 61 existing Python unit tests passed.

Neo4j V2 integrity checks and V1 preservation checks also passed after recommendation generation.

## 9. Reproduction Instructions

Run the following commands from the repository root with the configured Neo4j database running and the MovieLens training graph already imported.

### Verify graph integrity

```bash
node scripts/verify-v2.cjs
```

### Generate recommendations for one user

```bash
node scripts/recommend-graph.cjs --user-id 1 --k 10
```

### Generate recommendations for all users

```bash
node scripts/recommend-graph.cjs --all-users --k 10
```

### Run automated tests

```bash
node --test tests/graph-recommendations.test.cjs
pnpm test
python -m unittest discover -s tests -v
```

### Verify V1 preservation

```bash
node scripts/verify-v1-preservation.cjs
```

## 10. Output Format

The all-user recommendation output is saved to:

`data/processed/graph_top10.csv`

CSV columns:

- userId
- rank
- movieId
- score

This format is compatible with the existing Python recommendation evaluation pipeline.

Generated recommendation files are not committed to GitHub.

## 11. Limitations and Future Improvements

- Users without positive training interactions may receive no recommendations.
- Raw shared-like counts may favor users with extensive rating histories and popular movies.
- The algorithm is restricted to movies with validated mappings and suitable training interactions.
- Graph embeddings and Personalized PageRank are not implemented in this experiment.
- Single-user reproducibility has been verified; full-dataset reproducibility has not yet been independently checked.
- Recommendation accuracy and performance relative to the popularity baseline will be measured in T7.2.

## 12. Conclusion

CineLink V2 successfully generates graph-based collaborative filtering recommendations using actual Neo4j relationships.

The algorithm produced 6,090 recommendations across 609 MovieLens users, achieving 99.84% user coverage while excluding previously rated training movies.

The implementation provides a reproducible foundation for comparing graph-based recommendations against the existing popularity baseline.