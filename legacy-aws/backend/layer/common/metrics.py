"""Custom CloudWatch metrics via the Embedded Metric Format (EMF).

Printing one specially shaped JSON line to stdout is enough: CloudWatch Logs
extracts it into a real metric asynchronously. No PutMetricData API call, so it
adds no latency and needs no extra IAM permission.
"""

import json
import sys
import time

NAMESPACE = "QRCloud"


def emit(name: str, value: float = 1, unit: str = "Count", **dimensions: str) -> None:
    record = {
        "_aws": {
            "Timestamp": int(time.time() * 1000),
            "CloudWatchMetrics": [
                {
                    "Namespace": NAMESPACE,
                    "Dimensions": [sorted(dimensions)],
                    "Metrics": [{"Name": name, "Unit": unit}],
                }
            ],
        },
        name: value,
        **dimensions,
    }
    sys.stdout.write(json.dumps(record) + "\n")
