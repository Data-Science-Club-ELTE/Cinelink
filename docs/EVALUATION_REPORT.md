# CineLink — Offline Recommendation Evaluation Report

## 1. Objective

Evaluate the popularity-based recommendation baseline using the official deterministic MovieLens train/test split and establish reproducible performance benchmarks for future recommendation models.

## 2. Dataset

Dataset: MovieLens Latest Small (September 2018).

| Metric | Value |
|---|---:|
| Total ratings | 100,836 |
| Training ratings | 80,896 |
| Testing ratings | 19,940 |
| Training users | 610 |
| Testing users | 610 |
| Random seed | 42 |
| Overlapping interactions | 0 |

## 3. Evaluation Methodology

The popularity baseline ranks movies using the number of distinct training users who rated each movie at least 4.0.

Ranking ties are resolved using the total number of distinct training raters, followed by MovieLens movie ID.

Movies already rated by a user in the training dataset are excluded from that user's recommendations.

A held-out movie is considered relevant when its test rating is at least 4.0.

The evaluation uses binary relevance and macro-averaged Precision@K, Recall@K and NDCG@K at K = 5 and K = 10.

Users without relevant test movies are excluded from metric aggregation.

## 4. Evaluation Coverage

| Metric | Value |
|---|---:|
| Total users | 610 |
| Evaluated users | 603 |
| Excluded users | 7 |
| Evaluation user coverage | 98.85% |
| Ranked movies | 5,776 |
| Recommendations generated | 6,100 |

Ten recommendations were generated per user.

## 5. Evaluation Results

| Metric | K = 5 | K = 10 |
|---|---:|---:|
| Precision | 0.146600 | 0.115423 |
| Recall | 0.060987 | 0.092460 |
| NDCG | 0.160643 | 0.150322 |

## 6. Interpretation

Precision decreases when the recommendation list expands from five to ten movies, while recall increases.

This reflects the trade-off between recommendation relevance and retrieval coverage.

NDCG is higher at K = 5 than at K = 10 for this evaluation.

The results provide a reproducible benchmark for comparing future personalized and graph-based recommendation approaches.

## 7. Data Integrity and Testing

- No overlapping training and testing interactions.
- Model ranking calculated exclusively from training ratings.
- Previously rated training movies excluded from recommendations.
- Test ratings used only to determine evaluation relevance.
- All 61 automated Python tests passed.
- Eight automated tests specifically cover offline evaluation.

## 8. Reproduction

From the repository root, generate the official train/test datasets:

`python scripts/train_test_split.py`

Run the automated tests:

`python -m unittest discover -s tests -p "test_*.py" -v`

Execute the evaluation:

`python -m src.evaluation.evaluate`

Generated output files:

- `data/processed/evaluation_results.json`
- `data/processed/popularity_top10.csv`

## 9. Limitations

- The popularity baseline is not a fully personalized recommendation algorithm.
- Recommendations are influenced by globally popular movies.
- Seven users without relevant test ratings are excluded from metric aggregation.
- The random per-user split does not simulate chronological recommendation scenarios.
- 734 movies appear exclusively in the test dataset and cannot be learned from training interactions.
- The evaluation does not establish the performance of a Neo4j-based recommendation algorithm.

## 10. Conclusion

The popularity-based recommendation baseline has been successfully implemented and evaluated using the official MovieLens train/test split.

The evaluation establishes a reproducible performance benchmark with zero overlapping training and testing interactions.

Future recommendation models can use these results to measure improvements in precision, recall and ranking quality.