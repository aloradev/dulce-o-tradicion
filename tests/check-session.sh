#!/usr/bin/env bash
# Run only against the disposable CI database after migrations.
set -euo pipefail
umask 077
work=$(mktemp -d)
api_pid=
cleanup() {
  if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; fi
  rm -f "$work"/{cookies,cert.pem,key.pem}
  rmdir "$work"
}
trap cleanup EXIT
export ASPNETCORE_ENVIRONMENT=Development
export DevAdmin__UserName=ci-admin
export DevAdmin__Password="Aa1!$(openssl rand -hex 24)"
dotnet run --project apps/api --no-build --no-launch-profile -- --create-dev-admin
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost' -keyout "$work/key.pem" -out "$work/cert.pem" 2>/dev/null
base=https://localhost:51873
ASPNETCORE_Kestrel__Certificates__Default__Path="$work/cert.pem" \
ASPNETCORE_Kestrel__Certificates__Default__KeyPath="$work/key.pem" \
dotnet run --project apps/api --no-build --no-launch-profile --urls "$base" &
api_pid=$!
http=(curl -sS --cacert "$work/cert.pem" -b "$work/cookies" -c "$work/cookies")
touch "$work/cookies"
"${http[@]}" --fail --retry 15 --retry-all-errors --retry-delay 1 "$base/health/ready"
status() { "${http[@]}" -o /dev/null -w '%{http_code}' "$@"; }
csrf() { "${http[@]}" --fail "$base/api/auth/csrf" | jq -er .token; }
payload=$(jq -nc '{userName:env.DevAdmin__UserName,password:env.DevAdmin__Password}')
test "$(status "$base/api/auth/me")" = 401
test "$(status "$base/api/customers")" = 401
test "$(status --json "$payload" "$base/api/auth/login")" = 400
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json '{"userName":"ci-admin","password":"incorrect"}' "$base/api/auth/login")" = 401
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payload" "$base/api/auth/login")" = 204
"${http[@]}" --fail "$base/api/auth/me" | jq -e '.name == "ci-admin" and .roles == ["Admin"]'
token=$(csrf)
customer='{"legalName":"Hotel de prueba","tradeName":"Hotel Costero","active":true,"creditDays":30}'
test "$(status --json "$customer" "$base/api/customers")" = 400
saved=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" --json "$customer" "$base/api/customers")
customer_id=$(jq -er .id <<< "$saved")
"${http[@]}" --fail "$base/api/customers?search=costero" | jq -e '.items | any(.tradeName == "Hotel Costero")'
details=$("${http[@]}" --fail "$base/api/customers/$customer_id")
updated=$(jq -c '.creditDays = 45' <<< "$details")
"${http[@]}" --fail -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/customers/$customer_id" | jq -e '.creditDays == 45'
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/customers/$customer_id")" = 409
test "$(status -X POST "$base/api/auth/logout")" = 400
token=$(csrf)
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
test "$(status "$base/api/auth/me")" = 401
psql -h 127.0.0.1 -U postgres -d dulce_ci -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO dulce.staff_accounts ("Id", "UserName", "NormalizedUserName", "PasswordHash", "SecurityStamp", "Version", "Role")
SELECT gen_random_uuid(), 'ci-assistant', 'CI-ASSISTANT', "PasswordHash", gen_random_uuid()::text, gen_random_uuid(), 'Assistant'
FROM dulce.staff_accounts WHERE "NormalizedUserName" = 'CI-ADMIN';
SQL
token=$(csrf)
assistant_payload=$(jq -c '.userName = "ci-assistant"' <<< "$payload")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$assistant_payload" "$base/api/auth/login")" = 204
test "$(status "$base/api/customers")" = 403
