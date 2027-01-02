"""Regression tests for Wave 24 Conductor RCE/serialization/cache fixes."""

import json
import unittest
from unittest.mock import MagicMock, patch

from apps.ai_engine.advanced_caching import AdvancedCacheManager, CacheConfig
from apps.core import background_tasks


class TestWave24ConductorSecurity(unittest.TestCase):
    def test_deserialize_rejects_non_json_and_handles_ndarray_envelope(self):
        mgr = AdvancedCacheManager()
        # Reject unsafe pickle config by coercing to json
        cfg = CacheConfig(serialization="pickle")
        mgr.configure_cache("emb:", cfg)
        self.assertEqual(mgr.get_config("emb:1").serialization, "json")

        # Safe round-trip for plain JSON
        raw = mgr._serialize_value({"ok": True, "score": 0.9})
        self.assertEqual(mgr._deserialize_value(raw), {"ok": True, "score": 0.9})

        # Invalid/poisoned pickle bytes are rejected safely (never unpickled)
        with self.assertRaises((json.JSONDecodeError, UnicodeDecodeError)):
            mgr._deserialize_value(b"\x80\x04\x95\x00\x00\x00\x00\x00\x00\x00")

        # Envelope round-trip for numpy ndarray (works with or without numpy installed)
        env = json.dumps(
            {
                "__lh_ndarray__": True,
                "dtype": "float32",
                "shape": [2, 2],
                "data": [[1.0, 2.0], [3.0, 4.0]],
            }
        ).encode("utf-8")
        restored = mgr._deserialize_value(env)
        if hasattr(restored, "tolist"):
            self.assertEqual(restored.tolist(), [[1.0, 2.0], [3.0, 4.0]])
            self.assertEqual(list(restored.shape), [2, 2])
        else:
            self.assertEqual(restored, [[1.0, 2.0], [3.0, 4.0]])

        # Disallowed dtype and invalid shape raise ValueError instead of silent coercion
        bad_dtype = json.dumps(
            {"__lh_ndarray__": True, "dtype": "object", "shape": [1], "data": ["x"]}
        ).encode("utf-8")
        with self.assertRaises(ValueError):
            mgr._deserialize_value(bad_dtype)

        bad_shape = json.dumps(
            {"__lh_ndarray__": True, "dtype": "float32", "shape": ["bad"], "data": [1.0]}
        ).encode("utf-8")
        with self.assertRaises(ValueError):
            mgr._deserialize_value(bad_shape)

    def test_dlq_reprocess_uses_json_loads_and_json_dumps(self):
        fake_redis = MagicMock()
        fake_redis.xrange.return_value = [
            (
                "1-0",
                {
                    "payload": json.dumps(
                        {
                            "id": "evt-1",
                            "type": "test_completed",
                            "correlation_id": "corr-1",
                            "timestamp": "2026-12-27T00:00:00Z",
                            "data": {"passed": True, "extra": None},
                            "source": "express",
                            "retry_count": 1,
                        }
                    )
                },
            ),
            ("2-0", {"payload": "__import__('os').system('echo PWNED')"}),
            (
                "3-0",
                {
                    "payload": json.dumps(
                        {
                            "id": "evt-bad-type",
                            "type": "bad:key/inject",
                            "correlation_id": "corr-2",
                            "timestamp": "2026-12-27T00:00:00Z",
                            "data": {},
                            "source": "express",
                        }
                    )
                },
            ),
            (
                "4-0",
                {
                    "payload": json.dumps(
                        {
                            "id": "evt-exhausted",
                            "type": "test_completed",
                            "correlation_id": "corr-3",
                            "timestamp": "2026-12-27T00:00:00Z",
                            "data": {},
                            "source": "express",
                            "retry_count": 3,
                        }
                    )
                },
            ),
        ]

        with (
            patch("redis.from_url", return_value=fake_redis),
            patch.object(background_tasks.settings, "REDIS_URL", "redis://localhost:6379/0"),
        ):
            result = background_tasks.reprocess_dead_letter_queue.run()

        self.assertEqual(result, "Reprocessed 1 messages")
        fake_redis.xadd.assert_called_once()
        stream_name, fields = fake_redis.xadd.call_args.args
        self.assertEqual(stream_name, "events:test_completed")
        self.assertEqual(fields["retry_count"], "2")
        self.assertEqual(json.loads(fields["data"]), {"passed": True, "extra": None})
        fake_redis.xdel.assert_called_once_with("dlq:learninghub", "1-0")
