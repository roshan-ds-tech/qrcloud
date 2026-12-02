"""Fixtures that run the real Lambda handlers against moto's in-memory S3 and DynamoDB."""

import base64
import importlib.util
import json
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

from common import aws

FUNCTIONS_DIR = Path(__file__).resolve().parents[2] / "functions"
REGION = "ap-south-1"
BUCKET = "qrcloud-test-qr"
TABLE = "qrcloud-test-table"
USER_A = "11111111-aaaa-4aaa-8aaa-111111111111"
USER_B = "22222222-bbbb-4bbb-8bbb-222222222222"


def load_handler(name: str):
    """Import functions/<name>/app.py. Every function file is called app.py, so each
    one gets a unique module name to avoid clashes."""
    spec = importlib.util.spec_from_file_location(f"fn_{name}", FUNCTIONS_DIR / name / "app.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.handler


def make_event(
    method="GET",
    path="/qr",
    user=USER_A,
    body=None,
    path_params=None,
    query=None,
    raw_body=None,
    base64_body=False,
):
    route_path = path
    if path_params and "qrId" in path_params:
        route_path = path.replace(path_params["qrId"], "{qrId}")
    event = {
        "version": "2.0",
        "routeKey": f"{method} {route_path}",
        "rawPath": path,
        "requestContext": {"requestId": "req-test", "http": {"method": method, "path": path}},
        "pathParameters": path_params,
        "queryStringParameters": query,
        "isBase64Encoded": False,
    }
    if user is not None:
        event["requestContext"]["authorizer"] = {"jwt": {"claims": {"sub": user}, "scopes": None}}
    if raw_body is not None:
        event["body"] = raw_body
    elif body is not None:
        event["body"] = json.dumps(body)
    if base64_body and event.get("body") is not None:
        event["body"] = base64.b64encode(event["body"].encode()).decode()
        event["isBase64Encoded"] = True
    return event


def body_of(response):
    return json.loads(response["body"]) if response["body"] else None


@pytest.fixture
def cloud(monkeypatch):
    """Fake AWS account with the QR bucket and table created like template.yaml does."""
    for name, value in {
        "AWS_ACCESS_KEY_ID": "testing",
        "AWS_SECRET_ACCESS_KEY": "testing",  # noqa: S105 - fake credentials for moto
        "AWS_SESSION_TOKEN": "testing",
        "AWS_DEFAULT_REGION": REGION,
        "AWS_REGION": REGION,
        "QR_BUCKET": BUCKET,
        "TABLE_NAME": TABLE,
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    monkeypatch.delenv("MAX_ITEMS_PER_USER", raising=False)

    with mock_aws():
        aws.reset_clients()
        boto3.client("s3").create_bucket(
            Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION}
        )
        boto3.client("dynamodb").create_table(
            TableName=TABLE,
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[
                {"AttributeName": "userId", "AttributeType": "S"},
                {"AttributeName": "qrId", "AttributeType": "S"},
            ],
            KeySchema=[
                {"AttributeName": "userId", "KeyType": "HASH"},
                {"AttributeName": "qrId", "KeyType": "RANGE"},
            ],
        )
        yield
        aws.reset_clients()


@pytest.fixture
def handlers():
    names = [p.name for p in FUNCTIONS_DIR.iterdir() if (p / "app.py").exists()]
    return {name: load_handler(name) for name in names}


@pytest.fixture
def create_qr(cloud, handlers):
    """Create a QR code through the real generate handler and return its JSON body."""

    def _create(user=USER_A, **overrides):
        body = {"type": "text", "data": {"text": "hello"}, **overrides}
        response = handlers["generate_qr"](make_event("POST", "/qr", user=user, body=body), None)
        assert response["statusCode"] == 201, response["body"]
        return body_of(response)

    return _create


def s3_keys():
    listing = aws.s3_client().list_objects_v2(Bucket=BUCKET)
    return sorted(obj["Key"] for obj in listing.get("Contents", []))


def table_items():
    return aws.table().scan()["Items"]
