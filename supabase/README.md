# Supabase

Database schema for NIVARA lives here as **migrations**, not as manual clicks in
the Supabase dashboard. That keeps the schema reviewable, repeatable and safe to
rebuild on a fresh project.

```
supabase/
└── migrations/        # timestamped .sql files, applied in order
```

## Planned tables (Step 3)

| Table                | Purpose                                                    |
| -------------------- | ---------------------------------------------------------- |
| `profiles`           | User record + role (citizen / authority)                   |
| `reports`            | One citizen submission: photo, location, description        |
| `ai_observations`    | Structured vision-model output for a report                 |
| `incidents`          | The de-duplicated unit of work an authority acts on         |
| `incident_reports`   | Join table — which reports were merged into which incident  |
| `risk_score_factors` | Every factor and weight behind a stored score               |
| `area_context`       | Ward / zone context used by the risk engine                 |
| `audit_log`          | Who changed what, when                                      |

Row Level Security is enabled on every table. Citizens can read and write only
their own reports; authority users read operational data for their area.

## Safety

Never run `supabase db reset` to work around a migration error. Diagnose the
failing migration first — a reset destroys data.
