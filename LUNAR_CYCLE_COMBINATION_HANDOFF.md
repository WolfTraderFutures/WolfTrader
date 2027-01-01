# Lunar Cycle Combination Matrix — V1.6 Handoff

## Objective
Rank populated, comparable configurations built from Zodiac, True Lunar Phase, and Lunar Adjusted Phase. Every row must identify its exact components, weighting, overlap rule, parameters, and validation period.

## Required model families
- Zodiac
- True Lunar Phase
- Lunar Adjusted Phase
- Zodiac + True Lunar Phase
- Zodiac + Lunar Adjusted Phase
- True Lunar Phase + Lunar Adjusted Phase
- Zodiac + True Lunar Phase + Lunar Adjusted Phase

## Required calculation types
- Standalone
- Equal-weight 50/50 pair composites
- Equal-weight 1/3 three-model composite
- Complete overlap/agreement-only
- Partial overlap/any-two-agree
- All supported period, phase-shift, zodiac-resolution, and selection-criterion permutations

Composite and overlap are separate methods. A composite combines normalized model profiles. An overlap trades only when the required directional signals agree.

## Ranking fields
Rank, configuration ID, components, method, weights, overlap rule, period, phase shift, resolution, return, win rate, trade count, maximum drawdown, profit factor when available, training result, holdout result, and sample count.

Rows cannot be blank or placeholders. If a metric cannot be calculated for a configuration, that configuration must be excluded from ranking and the reason must be shown.

## Interaction
The grid must support sorting by ranking criterion and clicking a row. The selected row opens the exact configuration, charts, trade windows, equity curve, parameters, and validation results. The selected row remains highlighted.

## Validation
Compare all configurations on identical dates, prices, costs/conventions, and holdout periods. Preserve True Lunar Phase as the astronomical baseline. Lunar Adjusted Phase must freeze its period/phase selection on training data before holdout evaluation.

## Acceptance test
The user can open the grid, see populated standalone/pairwise/three-way/overlap/composite rows, sort them, click any valid row, and inspect the exact configuration without leaving the module.
