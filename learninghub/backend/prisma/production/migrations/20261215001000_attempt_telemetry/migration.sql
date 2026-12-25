-- Store only the aggregate submitted with the final grade. Older attempts have no telemetry.
ALTER TABLE "test_results" ADD COLUMN "telemetry" JSONB;
