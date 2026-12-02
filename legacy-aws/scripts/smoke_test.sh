#!/usr/bin/env bash
# End-to-end smoke test against the DEPLOYED dev stack.
#
# Creates two temporary Cognito users (A and B), exercises every API route,
# checks security behaviour, decodes the stored QR image, then deletes the users.
#
# Usage:  scripts/smoke_test.sh [stack-name]        (default: qrcloud-dev)
# Env:    AWS_PROFILE (default qrcloud), AWS_REGION (default: profile's region)
# Needs:  aws CLI v2, curl, jq. Optional: the project .venv (for QR decoding).
set -euo pipefail

STACK="${1:-qrcloud-dev}"
export AWS_PROFILE="${AWS_PROFILE:-qrcloud}"
REGION="${AWS_REGION:-$(aws configure get region || true)}"
REGION="${REGION:-ap-south-1}"
export AWS_REGION="$REGION"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
PASS=0
FAIL=0

for cmd in aws curl jq; do
  command -v "$cmd" >/dev/null || { echo "Missing required tool: $cmd" >&2; exit 2; }
done

output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

echo "Stack: $STACK   Region: $REGION   Profile: $AWS_PROFILE"
API="$(output ApiUrl)"
POOL="$(output UserPoolId)"
CLIENT="$(output UserPoolClientId)"
BUCKET="$(output QrBucketName)"
echo "API:   $API"
echo

# ------------------------------------------------------------------ test users
STAMP="$(date +%s)"
USER_A="smoke-a-$STAMP@example.com"
USER_B="smoke-b-$STAMP@example.com"
PASSWORD="Smoke-$(openssl rand -hex 8)Aa1"

cleanup() {
  for u in "$USER_A" "$USER_B"; do
    aws cognito-idp admin-delete-user --user-pool-id "$POOL" --username "$u" 2>/dev/null || true
  done
  rm -rf "$TMP"
}
trap cleanup EXIT

make_user() {
  aws cognito-idp admin-create-user --user-pool-id "$POOL" --username "$1" \
    --user-attributes Name=email,Value="$1" Name=email_verified,Value=true \
    --message-action SUPPRESS >/dev/null
  aws cognito-idp admin-set-user-password --user-pool-id "$POOL" --username "$1" \
    --password "$PASSWORD" --permanent
  aws cognito-idp initiate-auth --client-id "$CLIENT" --auth-flow USER_PASSWORD_AUTH \
    --auth-parameters USERNAME="$1",PASSWORD="$PASSWORD" \
    --query 'AuthenticationResult.IdToken' --output text
}

echo "Creating temporary test users..."
TOKEN_A="$(make_user "$USER_A")"
TOKEN_B="$(make_user "$USER_B")"

# ------------------------------------------------------------------ helpers
# call METHOD PATH [JSON_BODY] [TOKEN|-]   ("-" = send no token)
call() {
  local method="$1" path="$2" body="${3:-}" token="${4:-$TOKEN_A}"
  local args=(-s -o "$TMP/body" -w '%{http_code}' -X "$method" "$API$path")
  [[ "$token" != "-" ]] && args+=(-H "Authorization: Bearer $token")
  [[ -n "$body" ]] && args+=(-H "Content-Type: application/json" --data "$body")
  STATUS="$(curl "${args[@]}")"
  BODY="$(cat "$TMP/body")"
}

check() {  # check LABEL EXPECTED_STATUS
  if [[ "$STATUS" == "$2" ]]; then
    PASS=$((PASS + 1)); printf '  PASS  %-48s %s\n' "$1" "$STATUS"
  else
    FAIL=$((FAIL + 1)); printf '  FAIL  %-48s got %s, expected %s\n' "$1" "$STATUS" "$2"
    printf '        %s\n' "$BODY"
  fi
}

assert() {  # assert LABEL COMMAND...   e.g. assert "is two" [ "$n" = 2 ]
  local label="$1"; shift
  if "$@"; then PASS=$((PASS + 1)); printf '  PASS  %s\n' "$label"
  else FAIL=$((FAIL + 1)); printf '  FAIL  %s\n' "$label"; fi
}

http_status() { curl -s -o /dev/null -w '%{http_code}' "$1"; }

jwt_sub() {  # read the "sub" claim from a JWT (base64url payload, padding restored)
  local payload; payload="$(cut -d. -f2 <<<"$1" | tr '_-' '/+')"
  while (( ${#payload} % 4 )); do payload="$payload="; done
  base64 --decode <<<"$payload" | jq -r .sub
}

# ------------------------------------------------------------------ happy path
echo
echo "Happy path"
WIFI_PAYLOAD='WIFI:T:WPA;S:SmokeLab;P:smoke-pass-123;H:false;;'
call POST /qr '{"type":"wifi","title":"Smoke Wi-Fi","data":{"ssid":"SmokeLab","password":"smoke-pass-123"}}'
check "POST /qr (wifi)" 201
QR_ID="$(jq -r .qrId <<<"$BODY")"
VIEW_URL="$(jq -r .url <<<"$BODY")"

call POST /qr '{"type":"url","data":{"url":"https://aws.amazon.com"},"options":{"format":"svg"}}'
check "POST /qr (url, svg)" 201
call POST /qr '{"type":"text","data":{"text":"Cloud Computing #24"}}'
check "POST /qr (text)" 201
call POST /qr '{"type":"vcard","data":{"first_name":"Smoke","last_name":"Test","email":"s@example.com"}}'
check "POST /qr (vcard)" 201

call GET "/qr?limit=2"
check "GET /qr?limit=2 (page 1)" 200
TOKEN_NEXT="$(jq -r .nextToken <<<"$BODY")"
assert "page 1 has 2 items" [ "$(jq '.items | length' <<<"$BODY")" = 2 ]
assert "page 1 has a nextToken" [ "$TOKEN_NEXT" != null ]
call GET "/qr?limit=2&nextToken=$TOKEN_NEXT"
check "GET /qr (page 2)" 200

call GET "/qr/$QR_ID"
check "GET /qr/{id}" 200
call GET "/qr/$QR_ID?download=1"
check "GET /qr/{id}?download=1" 200
DOWNLOAD_URL="$(jq -r .url <<<"$BODY")"

curl -s -o "$TMP/qr.png" "$DOWNLOAD_URL"
assert "presigned URL downloads a PNG from S3" [ "$(head -c 4 "$TMP/qr.png" | xxd -p)" = 89504e47 ]

if [[ -x "$ROOT/.venv/bin/python" ]]; then
  DECODED="$("$ROOT/.venv/bin/python" - "$TMP/qr.png" <<'PY'
import sys, cv2
img = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)
print(cv2.QRCodeDetector().detectAndDecode(img)[0])
PY
)"
  assert "stored image decodes to the Wi-Fi payload" [ "$DECODED" = "$WIFI_PAYLOAD" ]
fi

call POST "/qr/$QR_ID/share" '{"minutes":10}'
check "POST /qr/{id}/share (10 min)" 200
SHARE_URL="$(jq -r .shareUrl <<<"$BODY")"
assert "share link opens without logging in" [ "$(http_status "$SHARE_URL")" = 200 ]

call GET /stats
check "GET /stats" 200
assert "stats total = 4" [ "$(jq .total <<<"$BODY")" = 4 ]

# ------------------------------------------------------------------ security
echo
echo "Security and validation"
KEY="qr/$(jwt_sub "$TOKEN_A")/$QR_ID.png"
PUBLIC_STATUS="$(http_status "https://$BUCKET.s3.$REGION.amazonaws.com/$KEY")"
assert "unsigned S3 URL to the real object is denied ($PUBLIC_STATUS)" [ "$PUBLIC_STATUS" = 403 ]

call GET /qr "" -
check "no token -> 401" 401
call GET /qr "" "not.a.jwt"
check "garbage token -> 401" 401
call GET "/qr/$QR_ID" "" "$TOKEN_B"
check "user B reads A's QR -> 404" 404
call DELETE "/qr/$QR_ID" "" "$TOKEN_B"
check "user B deletes A's QR -> 404" 404
call POST "/qr/$QR_ID/share" '{}' "$TOKEN_B"
check "user B shares A's QR -> 404" 404
call GET /stats "" "$TOKEN_B"
assert "user B sees 0 QR codes" [ "$(jq .total <<<"$BODY")" = 0 ]
call POST /qr '{"type":"url","data":{"url":"javascript:alert(1)"}}'
check "javascript: URL -> 400" 400
call POST /qr '{not json'
check "invalid JSON -> 400" 400
call GET /qr/not-a-real-id
check "malformed id -> 404" 404

# ------------------------------------------------------------------ delete
echo
echo "Delete"
call DELETE "/qr/$QR_ID"
check "DELETE /qr/{id}" 204
call GET "/qr/$QR_ID"
check "deleted QR -> 404" 404
assert "old view link no longer returns the image" [ "$(http_status "$VIEW_URL")" != 200 ]

# Remove the rest of user A's codes so the smoke test leaves nothing behind.
call GET "/qr?limit=50"
for id in $(jq -r '.items[].qrId' <<<"$BODY"); do call DELETE "/qr/$id"; done

echo
echo "Result: $PASS passed, $FAIL failed"
[[ "$FAIL" == "0" ]]
