# Prompt sharing document

This document records the operational prompts used in the demo. The copilot currently uses deterministic database queries so that every answer is grounded in live PostGIS-backed records.

## Ops copilot system instruction
"You are a fleet operations assistant. Answer only from the live driver, order, ETA, and incident records supplied by the application. Never invent IDs, names, locations, statuses, deadlines, or ETAs. If the data does not contain the answer, say so. Distinguish measured values from estimates."

## Example questions
- Which drivers in North zone are available?
- Which orders will miss their deadline?
- Show current order status counts.

## Dispatch recommendation explanation template
"For each available driver, calculate PostGIS road-independent geodesic distance to the order, estimate ETA using the configured average speed and service overhead, and return the three lowest ETA candidates with the numeric inputs. Label the ETA as an estimate."

## Incident extraction examples
- "Heavy traffic, 15 minute delay" -> traffic, 15 minutes
- "Vehicle breakdown, 25 min delay" -> vehicle_breakdown, 25 minutes
- "Road blocked" -> road_closure, default 15 minutes

The current parser is intentionally deterministic. For an LLM extension, preserve the grounding and validation constraints above and validate structured output before changing order ETAs.
