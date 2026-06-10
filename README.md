# Constraint-Based Production Scheduler

Small TypeScript/Express service for Client A scheduling.

## Run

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

## API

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

## Build

```sh
npm run build
```

Run the compiled service:

```sh
npm start
```

Run tests:

```sh
npm test
```

## Design Notes

The implementation is intentionally split into input normalization, CP-SAT model construction, KPI calculation, and HTTP response shaping. That keeps likely follow-up changes localized:

- A second client schema can be handled by adding another normalizer before the shared scheduling model.
- A new objective can be added in the objective builder without changing parsing or response formatting.
- Calendar-like constraints, such as a maintenance window or frozen zone, fit into placement generation.

Project structure:

- `src/app.ts`: Express app factory, middleware, static assets, health route, route mounting
- `src/server.ts`: port binding only
- `src/routes/`: HTTP route registration
- `src/controllers/`: request/response adapters
- `src/services/`: application orchestration
- `src/clients/`: external client schema parsing and normalization
- `src/domain/`: shared types, KPI logic, time formatting, changeovers, infeasibility explanations
- `src/solvers/`: OR-Tools CP-SAT model construction and solving

The scheduler uses `or-tools-wasm` CP-SAT. Each operation gets optional interval placements for eligible resource/window combinations. The model enforces exactly one placement per operation, resource no-overlap, route precedence, single-window calendars, horizon bounds, non-preemption, and sequence-dependent changeover gaps. The primary objective is total tardiness; a weighted secondary completion-time tie-break keeps equally tardy schedules compact without overriding `min_tardiness`.
