# CineLink V2 — Model Comparison Report

## 1. Objective

Evaluate the Neo4j graph-based collaborative filtering recommender against the popularity baseline using a consistent offline evaluation protocol.

The experiment determines whether graph-based user similarity improves movie recommendation quality.

## 2. Models

### Original Popularity Baseline

Ranks movies by the number of distinct training users who rated them at least 4.0.

### Mapped Popularity Baseline

Uses the same popularity algorithm but restricts training interactions to movies with validated MovieLens-to-TMDB mappings.

This provides a controlled comparison with the Neo4j recommender.

### Neo4j Graph-Based Collaborative Filtering

Identifies similar users through shared positively rated movies and recommends unseen movies using weighted neighborhood scores.

Similarity is calculated using the number of shared liked movies.

## 3. Dataset

| Dataset property | Count |
|---|---:|
| Original ratings | 100,836 |
| Training ratings | 80,896 |
| Mapped training ratings | 80,870 |
| Excluded training interactions | 26 |
| Held-out test ratings | 19,940 |
| MovieLens users | 610 |
| Validated movie mappings | 9,732 |
| Eligible evaluation users | 603 |
| Excluded evaluation users | 7 |
| Relevant test interactions | 9,608 |
| Train/test overlapping interactions | 0 |

## 4. Evaluation Methodology

All models were evaluated using:

- The same fixed per-user training/test split.
- A relevance threshold of 4.0.
- Binary relevance.
- Precision@5 and Precision@10.
- Recall@5 and Recall@10.
- NDCG@5 and NDCG@10.
- Macro-averaging across the same 603 eligible users.

Users without relevant test movies were excluded consistently across all models.

Users without recommendations remain eligible when they have relevant test movies.

All previously rated training movies are excluded from recommendations.

The held-out test ratings are used exclusively for evaluation.

## 5. Experimental Results

| Metric | Original popularity | Mapped popularity | Neo4j graph CF | Relative improvement |
|---|---:|---:|---:|---:|
| Precision@5 | 0.146600 | 0.146600 | 0.181758 | 24.0% |
| Recall@5 | 0.060987 | 0.060987 | 0.081006 | 32.8% |
| NDCG@5 | 0.160643 | 0.160643 | 0.206724 | 28.7% |
| Precision@10 | 0.115423 | 0.115423 | 0.149420 | 29.5% |
| Recall@10 | 0.092460 | 0.092460 | 0.130299 | 40.9% |
| NDCG@10 | 0.150322 | 0.150322 | 0.198885 | 32.3% |

Relative improvement is calculated as the difference between graph and baseline performance divided by baseline performance.

The graph-based model outperformed both popularity baselines across all six metrics.

## 6. Recommendation Coverage

| Metric | Original popularity | Mapped popularity | Neo4j graph CF |
|---|---:|---:|---:|
| Users receiving recommendations | 610 | 610 | 609 |
| Total recommendations | 6,100 | 6,100 | 6,090 |
| Overall user coverage | 100% | 100% | 99.84% |
| Eligible evaluation user coverage | 100% | 100% | 100% |

MovieLens user 442 received no graph recommendations because their training history contained no ratings of at least 4.0.

This user was not eligible for the offline evaluation.

No popularity fallback was applied to the graph-based model.

## 7. Independent Graph Scoring Verification

An independent Python reference implementation recalculates:

- Shared liked-movie counts.
- User similarity scores.
- Candidate recommendation scores.
- Supporting-user counts.
- Deterministic ranking and tie-breaking.
- Previously rated movie exclusion.

The Neo4j recommendation output matched the independently calculated top-10 movie IDs, ranking and scores for all 610 training users.

This verifies the graph recommender's scoring and ranking against the actual MovieLens training dataset.

The Python reference implementation is used exclusively for verification and does not replace the Neo4j recommender.

## 8. Matched-Catalog Comparison

The original popularity model contained 5,776 candidate movies.

The mapped popularity model contained 5,770 candidate movies.

Both popularity models produced identical aggregate evaluation metrics.

The graph-based recommender therefore demonstrated improvements even when compared against a baseline trained on the same mapped interactions.

A total of 563 relevant test interactions, approximately 5.86%, were outside the mapped candidate catalog.

These interactions were retained in the evaluation to avoid artificially improving performance by removing unavailable relevant movies.

## 9. Interpretation

The results demonstrate that shared user preferences provide useful recommendation signals beyond global movie popularity on the evaluated MovieLens split.

The largest relative improvement was observed in Recall@10, which increased by approximately 40.9%.

NDCG@10 improved by approximately 32.3%, indicating better placement of relevant movies within recommendation rankings.

The graph-based model achieves these improvements while maintaining 99.84% overall user coverage.

## 10. Validation

The comparison pipeline validates:

- Unique and positive movie mapping identifiers.
- Valid training and test interactions.
- Zero train/test interaction overlap.
- Valid recommendation users and movie IDs.
- Positive recommendation scores.
- Consecutive recommendation ranks.
- No duplicate recommendations.
- No previously rated movies in recommendation lists.
- Exact agreement with independent graph scoring.
- Consistent evaluation user selection.

The original popularity evaluation metrics were reproduced exactly.

All 15 JavaScript unit tests passed.

## 11. Reproduction Instructions

Run the following commands from the repository root after preparing the MovieLens dataset and importing the training graph into Neo4j.

```bash
node scripts/verify-v2.cjs
node scripts/recommend-graph.cjs --all-users --k 10
python -m src.evaluation.compare_models
```

Run the automated tests:

```bash
python -m unittest discover -s tests -p "test_model_comparison.py" -v
python -m unittest discover -s tests -v
pnpm test
```

## 12. Generated Outputs

The comparison pipeline generates:

- `data/processed/model_comparison.json`
- `data/processed/mapped_popularity_top10.csv`

The Neo4j recommender generates:

- `data/processed/graph_top10.csv`

Generated datasets and recommendation outputs are excluded from version control.

## 13. Limitations

- Evaluation uses a single fixed random per-user split rather than a chronological split.
- Results are specific to MovieLens Latest Small and the evaluated experimental configuration.
- Statistical significance and confidence intervals have not been established.
- Raw shared-like similarity may favor popular movies and users with extensive rating histories.
- Users without positive training interactions may receive no graph recommendations.
- Unmapped and training-unseen movies limit candidate availability.
- Graph embeddings and Personalized PageRank are not implemented in this experiment.
- Offline evaluation does not establish real-world user satisfaction.
- Integration of the graph recommender into the existing website remains separate from this experiment.

## 14. Conclusion

CineLink V2 successfully implements and evaluates a Neo4j graph-based collaborative filtering recommendation system.

The graph-based recommender outperformed both popularity baselines across all six evaluation metrics, with relative improvements ranging from approximately 24.0% to 40.9%.

Independent scoring verification confirmed exact agreement for all 610 MovieLens users.

These results provide experimental evidence supporting CineLink's graph-based recommendation approach on the evaluated dataset.