# Constraint-Based Production Scheduler

## Running the UI Interface

Install dependencies:

```sh
npm install
```

Start the development server:

```sh
npm run dev
```

Open the UI:

```text
http://localhost:6767
```

The UI loads `examples/client-a-sample.json`, submits it to `POST /schedule`, and displays KPIs plus a simple resource timeline.

## Submitting via API

```sh
curl -s \
  -H "Content-Type: application/json" \
  -d @examples/client-a-sample.json \
  http://localhost:6767/schedule
```

Successful responses include:

- `assignments`: one scheduled row per product route step
- `kpis.tardiness_minutes`
- `kpis.changeover_count`
- `kpis.changeover_minutes`
- `kpis.makespan_minutes`
- `kpis.utilization_pct`

Infeasible or invalid requests return a non-2xx response with:

```json
{
  "error": "infeasible",
  "why": ["Concrete reason"]
}
```

## Running Tests

```sh
npm run test
```

## Solving Approach

- The method of solving this scheduling problem is via constraint programming.
- A WASM build of Google's OR-Tools CP-SAT solver is used.

## Assumptions/Trade-offs

- Assuming One objective (minimize total tardiness) and a single client schema. However, these are easily extensible without major refactoring.
- This scheduler assumes that each resource only has one capability.
- Changeover matrix is not validated for symmetry or completeness. Missing entries are treated as zero changeover time, which may lead to suboptimal schedules but keeps the model simpler and faster to solve.
  
## Design Notes

### Request Flow

1. The UI or API client submits a scheduling request to `POST /schedule`.
2. The request is validated against the `ClientASchema`.
3. The validated request is transformed into a CP-SAT model.
4. The model is solved using the CP-SAT solver.
5. The solution is transformed back into the API response format, including KPIs.

### Canonical Internal Model

- The internal model uses a canonical representation of the scheduling problem, which is decoupled from the API schema. This allows for flexibility in handling different client schemas in the future without major changes to the core solving logic.

### Adding New Input Formats

- To support new client schemas, create a new schema definition and a corresponding transformation function that maps the new schema to the canonical internal model. The core solving logic can remain unchanged, as it operates on the canonical model.

1. Create a new schema definition for the new client format such as `RawClientBInput` in `src/clients/scheduleTypes.ts`.
2. Implement a transformation function that converts the new schema to the canonical internal model (`NormalizedScheduleInput`)
3. Update the API endpoint to detect the input format and apply the appropriate transformation before passing it to the solver.

### Adding New Objectives

- To add new objectives, implement a new objective builder function that constructs the appropriate CP-SAT model components for the new objective. Then, add the new objective mode to the `ObjectiveMode` enum and update the `objectiveBuilders` mapping in `src/solvers/cpSatObjectives.ts` to include the new objective builder.

### Adding New Constraints

- To add new constraints, implement a new constraint builder function that constructs the appropriate CP-SAT model components for the new constraint. Then, add the new constraint mode to the `ConstraintMode` enum and update the `constraintBuilders` mapping in `src/solvers/cpSatConstraints.ts` to include the new constraint builder.
