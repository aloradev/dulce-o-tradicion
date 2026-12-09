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
test "$(status "$base/api/suppliers")" = 401
test "$(status "$base/api/staff")" = 401
test "$(status --json "$payload" "$base/api/auth/login")" = 400
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json '{"userName":"ci-admin","password":"incorrect"}' "$base/api/auth/login")" = 401
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payload" "$base/api/auth/login")" = 204
"${http[@]}" --fail "$base/api/auth/me" | jq -e '.name == "ci-admin" and .roles == ["Admin"]'
token=$(csrf)
customer='{"legalName":"Hotel de prueba","tradeName":"Hotel Costero","taxId":"XAXX010101000","active":true,"creditDays":30}'
test "$(status --json "$customer" "$base/api/customers")" = 400
saved=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" --json "$customer" "$base/api/customers")
customer_id=$(jq -er .id <<< "$saved")
"${http[@]}" --fail "$base/api/customers?search=costero" | jq -e '.items | any(.tradeName == "Hotel Costero")'
details=$("${http[@]}" --fail "$base/api/customers/$customer_id")
updated=$(jq -c '.creditDays = 45' <<< "$details")
"${http[@]}" --fail -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/customers/$customer_id" | jq -e '.creditDays == 45'
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/customers/$customer_id")" = 409
assistant_payload=$(jq -c '.userName = "ci-assistant"' <<< "$payload")
staff_payload=$(jq -c '.role = "Assistant"' <<< "$assistant_payload")
test "$(status --json "$staff_payload" "$base/api/staff")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$staff_payload" "$base/api/staff")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$staff_payload" "$base/api/staff")" = 409
purchasing_login=$(jq -c '.userName = "ci-purchasing"' <<< "$payload")
purchasing_staff=$(jq -c '.role = "Purchasing"' <<< "$purchasing_login")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$purchasing_staff" "$base/api/staff")" = 201
"${http[@]}" --fail "$base/api/staff" | jq -e 'any(.userName == "ci-assistant" and .role == "Assistant" and (keys | sort) == ["id","role","userName"])'
test "$(status -X POST "$base/api/auth/logout")" = 400
token=$(csrf)
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
test "$(status "$base/api/auth/me")" = 401
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$assistant_payload" "$base/api/auth/login")" = 204
test "$(status "$base/api/customers")" = 403
test "$(status "$base/api/suppliers")" = 403
test "$(status "$base/api/catalog/products")" = 403
test "$(status "$base/api/orders")" = 403
test "$(status "$base/api/inventory")" = 403
test "$(status "$base/api/staff")" = 403
test "$(status "$base/api/dashboard")" = 403
test "$(status "$base/api/receivables")" = 403
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$staff_payload" "$base/api/staff")" = 403
new_password="Bb2!$(openssl rand -hex 24)"
password_change=$(jq -nc --arg new "$new_password" '{currentPassword:env.DevAdmin__Password,newPassword:$new}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$password_change" "$base/api/auth/password")" = 204
test "$(status "$base/api/auth/me")" = 200
token=$(csrf)
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$assistant_payload" "$base/api/auth/login")" = 401
assistant_payload=$(jq -c --arg new "$new_password" '.password = $new' <<< "$assistant_payload")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$assistant_payload" "$base/api/auth/login")" = 204
token=$(csrf)
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$purchasing_login" "$base/api/auth/login")" = 204
test "$(status "$base/api/customers")" = 403
test "$(status "$base/api/dashboard")" = 403
test "$(status "$base/api/receivables")" = 403
token=$(csrf)
supplier='{"legalName":"Proveedor de prueba","tradeName":"Suministros Costa","active":true}'
test "$(status --json "$supplier" "$base/api/suppliers")" = 400
saved=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" --json "$supplier" "$base/api/suppliers")
supplier_id=$(jq -er .id <<< "$saved")
"${http[@]}" --fail "$base/api/suppliers?search=costa" | jq -e '.items | any(.tradeName == "Suministros Costa")'
updated=$(jq -c '.active = false' <<< "$saved")
"${http[@]}" --fail -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/suppliers/$supplier_id" | jq -e '.active == false'
category='{"name":"Empaques de prueba"}'
test "$(status --json "$category" "$base/api/catalog/categories")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$category" "$base/api/catalog/categories")" = 204
test "$(status -H "X-CSRF-TOKEN: $token" --json "$category" "$base/api/catalog/categories")" = 409
category_id=$("${http[@]}" --fail "$base/api/catalog/categories" | jq -er '.[] | select(.name == "Empaques de prueba").id')
product=$(jq -nc --arg id "$category_id" '{sku:"EM-01",name:"Bolsa de prueba",categoryId:$id,active:true}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$product" "$base/api/catalog/products")" = 204
test "$(status -H "X-CSRF-TOKEN: $token" --json "$product" "$base/api/catalog/products")" = 409
saved=$("${http[@]}" --fail "$base/api/catalog/products?categoryId=$category_id&search=em-01" | jq -ec '.items[0] | select(.sku == "EM-01" and .categoryName == "Empaques de prueba")')
product_id=$(jq -er .id <<< "$saved")
updated=$(jq -c '.active = false' <<< "$saved")
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/catalog/products/$product_id")" = 204
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$updated" "$base/api/catalog/products/$product_id")" = 409
test "$(status "$base/api/client-prices?customerId=$customer_id")" = 403
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payload" "$base/api/auth/login")" = 204
token=$(csrf)
current=$("${http[@]}" --fail "$base/api/catalog/products?search=em-01" | jq -ec '.items[0]')
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$(jq -c '.active = true' <<< "$current")" "$base/api/catalog/products/$product_id")" = 204
price=$(jq -nc --arg customer "$customer_id" --arg product "$product_id" '{customerId:$customer,productId:$product,unitPrice:125.50}')
test "$(status --json "$price" "$base/api/client-prices")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$price" "$base/api/client-prices")" = 204
test "$(status -H "X-CSRF-TOKEN: $token" --json "$price" "$base/api/client-prices")" = 409
version=$("${http[@]}" --fail "$base/api/client-prices?customerId=$customer_id" | jq -er '.items[0] | select(.unitPrice == 125.5).version')
updated_price=$(jq -c --arg version "$version" '.version = $version | .unitPrice = 130' <<< "$price")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$updated_price" "$base/api/client-prices")" = 204
test "$(status -H "X-CSRF-TOKEN: $token" --json "$updated_price" "$base/api/client-prices")" = 409
quote=$(jq -nc --arg customer "$customer_id" --arg product "$product_id" '{customerId:$customer,lines:[{productId:$product,quantity:2}]}')
test "$(status --json "$quote" "$base/api/quotes")" = 400
draft=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" --json "$quote" "$base/api/quotes" | jq -ec 'select(.subtotal == 260 and .confirmedAt == null)')
quote_id=$(jq -er .id <<< "$draft")
current_version=$("${http[@]}" --fail "$base/api/client-prices?customerId=$customer_id" | jq -er '.items[0].version')
new_price=$(jq -c --arg version "$current_version" '.version = $version | .unitPrice = 150' <<< "$price")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$new_price" "$base/api/client-prices")" = 204
edited=$(jq -c --arg version "$(jq -er .version <<< "$draft")" '.version = $version | .lines[0].quantity = 3' <<< "$quote")
draft=$("${http[@]}" --fail -X PUT -H "X-CSRF-TOKEN: $token" --json "$edited" "$base/api/quotes/$quote_id" | jq -ec 'select(.subtotal == 390 and .lines[0].unitPrice == 130)')
confirmation=$(jq -c '{version}' <<< "$draft")
test "$(status -H "X-CSRF-TOKEN: $token" --json '{}' "$base/api/orders/from-quote/$quote_id")" = 409
test "$(status -H "X-CSRF-TOKEN: $token" --json "$confirmation" "$base/api/quotes/$quote_id/confirm")" = 200
test "$(status -H "X-CSRF-TOKEN: $token" --json "$confirmation" "$base/api/quotes/$quote_id/confirm")" = 200
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$edited" "$base/api/quotes/$quote_id")" = 409
"${http[@]}" --fail "$base/api/quotes/$quote_id" | jq -e '.confirmedAt != null and .subtotal == 390'
order_input='{"customerReference":"OC-PRUEBA-01"}'
test "$(status --json "$order_input" "$base/api/orders/from-quote/$quote_id")" = 400
order=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" --json "$order_input" "$base/api/orders/from-quote/$quote_id")
order_id=$(jq -er .id <<< "$order")
repeated=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" --json "$order_input" "$base/api/orders/from-quote/$quote_id")
test "$(jq -er .id <<< "$repeated")" = "$order_id"
"${http[@]}" --fail "$base/api/orders/$order_id" | jq -e '.subtotal == 390 and .lines[0].unitPrice == 130 and .customerReference == "OC-PRUEBA-01"'
"${http[@]}" --fail "$base/api/orders?search=oc-prueba" | jq -e --arg id "$order_id" '.items | length == 1 and .[0].id == $id'
"${http[@]}" --fail "$base/api/quotes/$quote_id" | jq -e --arg id "$order_id" '.orderId == $id'

direct_id=$(cat /proc/sys/kernel/random/uuid)
direct=$(jq -nc --arg id "$direct_id" --arg customer "$customer_id" --arg product "$product_id" \
  '{id:$id,customerId:$customer,lines:[{productId:$product,quantity:3,unitPrice:150}]}')
test "$(status --json "$direct" "$base/api/orders")" = 400
old_price=$(jq -c '.lines[0].unitPrice = 130' <<< "$direct")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$old_price" "$base/api/orders")" = 409
test "$(status -H "X-CSRF-TOKEN: $token" --json "$direct" "$base/api/orders")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$direct" "$base/api/orders")" = 200
changed_order=$(jq -c '.lines[0].quantity = 4' <<< "$direct")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$changed_order" "$base/api/orders")" = 409
"${http[@]}" --fail "$base/api/orders/$direct_id" |
  jq -e '.quoteNumber == null and .customerReference == null and .subtotal == 450 and .lines[0].quantity == 3'

supplier_for_purchase=$("${http[@]}" --fail -H "X-CSRF-TOKEN: $token" \
  --json '{"legalName":"Proveedor de compras","active":true}' "$base/api/suppliers" | jq -er .id)
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$purchasing_login" "$base/api/auth/login")" = 204
test "$(status "$base/api/orders/$direct_id/financial-summary")" = 403
token=$(csrf)
line_id=$("${http[@]}" --fail "$base/api/purchases/orders/$direct_id" |
  jq -er '.[0] | select(.pending == 3 and (has("unitPrice") | not)).id')
purchase_id=$(cat /proc/sys/kernel/random/uuid)
purchase=$(jq -nc --arg id "$purchase_id" --arg supplier "$supplier_for_purchase" --arg order "$direct_id" --arg line "$line_id" \
  '{id:$id,supplierId:$supplier,salesOrderId:$order,lines:[{salesOrderLineId:$line,quantity:2,unitCost:70.25}]}')
test "$(status --json "$purchase" "$base/api/purchases")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$purchase" "$base/api/purchases")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$purchase" "$base/api/purchases")" = 200
next_id=$(cat /proc/sys/kernel/random/uuid)
excess=$(jq -c --arg id "$next_id" '.id = $id | .lines[0].quantity = 2' <<< "$purchase")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$excess" "$base/api/purchases")" = 409
next_purchase=$(jq -c --arg id "$next_id" '.id = $id | .lines[0].quantity = 1' <<< "$purchase")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$next_purchase" "$base/api/purchases")" = 201
"${http[@]}" --fail "$base/api/purchases/orders/$direct_id" | jq -e 'length == 0'
purchase_line_id=$("${http[@]}" --fail "$base/api/purchases/$purchase_id" |
  jq -er 'select(.subtotal == 140.50) | .lines[0] | select(.quantity == 2 and .received == 0).id')
receipt_id=$(cat /proc/sys/kernel/random/uuid)
receipt=$(jq -nc --arg id "$receipt_id" --arg line "$purchase_line_id" \
  '{id:$id,reference:"REM-01",lines:[{purchaseLineId:$line,quantity:1}]}')
receipt_url="$base/api/purchases/$purchase_id/receipts"
test "$(status --json "$receipt" "$receipt_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$receipt" "$receipt_url")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$receipt" "$receipt_url")" = 200
"${http[@]}" --fail "$base/api/purchases/$purchase_id" | jq -e '.lines[0].received == 1'
next_receipt_id=$(cat /proc/sys/kernel/random/uuid)
excess_receipt=$(jq -c --arg id "$next_receipt_id" '.id = $id | .lines[0].quantity = 2' <<< "$receipt")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$excess_receipt" "$receipt_url")" = 409
next_receipt=$(jq -c --arg id "$next_receipt_id" '.id = $id | .reference = null' <<< "$receipt")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$next_receipt" "$receipt_url")" = 201
"${http[@]}" --fail "$receipt_url" | jq -e '(.items | length) == 2 and .items[1].reference == "REM-01"'
"${http[@]}" --fail "$base/api/purchases/$purchase_id" | jq -e '.lines[0].received == 2'
"${http[@]}" --fail "$base/api/inventory?search=EM-01" |
  jq -e '(.items | length) == 1 and .items[0].sku == "EM-01" and (.items[0] | .quantity == 2 and .reserved == 2 and .available == 0)'
"${http[@]}" --fail "$base/api/inventory/$product_id/entries" |
  jq -e --arg purchase "$purchase_id" '(.items | length) == 2 and all(.items[]; .purchaseId == $purchase and .quantity == 1)'
zero_stock_product=$(jq -c '.sku = "EM-02" | .name = "Producto sin recepciones"' <<< "$product")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$zero_stock_product" "$base/api/catalog/products")" = 204
"${http[@]}" --fail "$base/api/inventory?search=EM-02" |
  jq -e '(.items | length) == 1 and .items[0].quantity == 0'

count_id=$(cat /proc/sys/kernel/random/uuid)
count=$(jq -nc --arg id "$count_id" '{id:$id,expectedQuantity:2,countedQuantity:5,reason:"Conteo inicial"}')
count_url="$base/api/inventory/$product_id/counts"
test "$(status -H "X-CSRF-TOKEN: $token" --json "$count" "$count_url")" = 403
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payload" "$base/api/auth/login")" = 204
token=$(csrf)
test "$(status --json "$count" "$count_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$count" "$count_url")" = 204
test "$(status -H "X-CSRF-TOKEN: $token" --json "$count" "$count_url")" = 204
next_count_id=$(cat /proc/sys/kernel/random/uuid)
stale=$(jq -c --arg id "$next_count_id" '.id = $id | .countedQuantity = 1' <<< "$count")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$stale" "$count_url")" = 409
adjustment=$(jq -c '.expectedQuantity = 5 | .reason = "Corrección de conteo"' <<< "$stale")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$adjustment" "$count_url")" = 204
"${http[@]}" --fail "$count_url" |
  jq -e '.product.quantity == 1 and (.items | length) == 2 and .items[0].previousQuantity == 5 and .items[0].countedQuantity == 1'
"${http[@]}" --fail "$base/api/inventory?search=EM-01" | jq -e '.items[0].quantity == 1'

reservation_id=$(cat /proc/sys/kernel/random/uuid)
reserve=$(jq -nc --arg id "$reservation_id" '{id:$id,expected:2,quantity:1}')
reserve_url="$base/api/orders/$direct_id/reservations/$line_id"
test "$(status -X PUT --json "$reserve" "$reserve_url")" = 400
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$reserve" "$reserve_url")" = 204
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$reserve" "$reserve_url")" = 204
"${http[@]}" --fail "$base/api/orders/$direct_id/reservations" |
  jq -e '.[0].reserved == 1 and .[0].available == 0'
"${http[@]}" --fail "$base/api/inventory?search=EM-01" |
  jq -e '.items[0] | .quantity == 1 and .reserved == 1 and .available == 0'
second_line=$("${http[@]}" --fail "$base/api/orders/$order_id/reservations" | jq -er '.[0].id')
second_reserve=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id | .expected = 0' <<< "$reserve")
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$second_reserve" "$base/api/orders/$order_id/reservations/$second_line")" = 400
release=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id | .expected = 1 | .quantity = 0' <<< "$reserve")
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$release" "$reserve_url")" = 204
"${http[@]}" --fail "$base/api/inventory?search=EM-01" | jq -e '.items[0].available == 1'
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$second_reserve" "$base/api/orders/$order_id/reservations/$second_line")" = 204
shortfall_count=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" '{id:$id,expectedQuantity:1,countedQuantity:0,reason:"Faltante físico"}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$shortfall_count" "$count_url")" = 204
"${http[@]}" --fail "$base/api/inventory?search=EM-01" |
  jq -e '.items[0] | .quantity == 0 and .reserved == 1 and .available == 0 and .shortfall == 1'

delivery_login=$(jq -c '.userName = "ci-delivery"' <<< "$payload")
delivery_staff=$(jq -c '.role = "Delivery"' <<< "$delivery_login")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$delivery_staff" "$base/api/staff")" = 201
delivery_id=$(cat /proc/sys/kernel/random/uuid)
delivery=$(jq -nc --arg id "$delivery_id" --arg line "$line_id" '{id:$id,recipient:"Recepción del hotel",notes:"Entrega parcial",lines:[{salesOrderLineId:$line,quantity:1}]}')
delivery_url="$base/api/delivery-orders/$direct_id/deliveries"
incident_url="$base/api/delivery-orders/$direct_id/incidents"
incident=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" '{id:$id,reason:"RecipientUnavailable",details:"Recepción cerrada"}')
second_delivery=$(jq -c --arg line "$second_line" '.lines[0].salesOrderLineId = $line' <<< "$delivery")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$second_delivery" "$base/api/delivery-orders/$order_id/deliveries")" = 409
"${http[@]}" --fail "$base/api/delivery-orders/$order_id/deliveries" |
  jq -e '.lines[0] | .reserved == 1 and .deliverable == 0 and .delivered == 0'
test "$(status -H "X-CSRF-TOKEN: $token" --json "$delivery" "$delivery_url")" = 409

recount=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" '{id:$id,expectedQuantity:0,countedQuantity:4,reason:"Reposición"}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$recount" "$count_url")" = 204
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$assistant_payload" "$base/api/auth/login")" = 204
token=$(csrf)
test "$(status "$delivery_url")" = 403
test "$(status -H "X-CSRF-TOKEN: $token" --json "$delivery" "$delivery_url")" = 403
test "$(status "$incident_url")" = 403
test "$(status -H "X-CSRF-TOKEN: $token" --json "$incident" "$incident_url")" = 403
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$delivery_login" "$base/api/auth/login")" = 204
token=$(csrf)
test "$(status "$base/api/orders/$direct_id")" = 403
test "$(status "$base/api/orders/$direct_id/reservations")" = 403
test "$(status "$base/api/orders/$direct_id/invoices")" = 403
test "$(status "$base/api/orders/$direct_id/financial-summary")" = 403
test "$(status "$base/api/receivables")" = 403
test "$(status "$base/api/dashboard")" = 403
"${http[@]}" --fail "$base/api/delivery-orders/$direct_id" |
  jq -e '(keys | sort) == ["createdAt","customerName","customerReference","id","number"]'
"${http[@]}" --fail "$base/api/delivery-orders?status=pending" |
  jq -e --arg id "$direct_id" 'any(.items[]; .id == $id and .pending == 3 and (has("subtotal") | not))'
test "$(status "$base/api/delivery-orders?status=invalid")" = 400
test "$(status --json "$delivery" "$delivery_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$second_delivery" "$delivery_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$delivery" "$delivery_url")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$delivery" "$delivery_url")" = 200
changed_delivery=$(jq -c '.recipient = "Otro destinatario"' <<< "$delivery")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$changed_delivery" "$delivery_url")" = 409
test "$(status --json "$incident" "$incident_url")" = 400
invalid_incident=$(jq -c '.reason = "Unknown"' <<< "$incident")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$invalid_incident" "$incident_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$incident" "$incident_url")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$incident" "$incident_url")" = 200
changed_incident=$(jq -c '.details = "Otro detalle"' <<< "$incident")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$changed_incident" "$incident_url")" = 409
"${http[@]}" --fail "$incident_url" |
  jq -e '(.items | length) == 1 and .items[0].reason == "RecipientUnavailable" and .items[0].details == "Recepción cerrada"'
"${http[@]}" --fail "$delivery_url" |
  jq -e '.lines[0] | .delivered == 1 and .reserved == 0 and .pending == 2 and .deliverable == 2 and (has("unitPrice") | not)'
"${http[@]}" --fail "$base/api/delivery-orders?status=pending" |
  jq -e --arg id "$direct_id" 'any(.items[]; .id == $id and .pending == 2)'

final_delivery=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id | .lines[0].quantity = 2' <<< "$delivery")
over_delivery=$(jq -c '.lines[0].quantity = 3' <<< "$final_delivery")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$over_delivery" "$delivery_url")" = 409
competing_delivery=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id' <<< "$final_delivery")
delivery_status() {
  curl -sS --cacert "$work/cert.pem" -b "$work/cookies" -o /dev/null -w '%{http_code}\n' \
    -H "X-CSRF-TOKEN: $token" --json "$1" "$delivery_url"
}
competing_statuses=$(delivery_status "$final_delivery" & delivery_status "$competing_delivery" & wait)
test "$(sort <<< "$competing_statuses")" = $'201\n409'
"${http[@]}" --fail "$delivery_url" |
  jq -e '(.items | length) == 2 and .items[1].recipient == "Recepción del hotel" and
    (.lines[0] | .delivered == 3 and .reserved == 0 and .pending == 0)'
"${http[@]}" --fail "$base/api/delivery-orders?status=complete" |
  jq -e --arg id "$direct_id" 'any(.items[]; .id == $id and .pending == 0)'
"${http[@]}" --fail "$base/api/delivery-orders?status=pending" |
  jq -e --arg id "$direct_id" 'all(.items[]; .id != $id)'
test "$(status -X POST -H "X-CSRF-TOKEN: $token" "$base/api/auth/logout")" = 204
token=$(csrf)
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payload" "$base/api/auth/login")" = 204
token=$(csrf)
"${http[@]}" --fail "$base/api/inventory?search=EM-01" |
  jq -e '.items[0] | .quantity == 1 and .reserved == 1 and .available == 0 and .shortfall == 0'
"${http[@]}" --fail "$base/api/inventory/$product_id/exits" |
  jq -e '(.items | length) == 2 and ([.items[].quantity] | add) == 3'
reopen_reservation=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id | .expected = 0' <<< "$reserve")
test "$(status -X PUT -H "X-CSRF-TOKEN: $token" --json "$reopen_reservation" "$reserve_url")" = 400

invoice_url="$base/api/orders/$direct_id/invoices"
invoice_id=$(cat /proc/sys/kernel/random/uuid)
invoice_xml=$(cat <<XML
<c:Comprobante xmlns:c="http://www.sat.gob.mx/cfd/4" xmlns:t="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" TipoDeComprobante="I" Moneda="MXN" Fecha="2026-12-08T12:00:00" Folio="100" Sello="AAAA" SubTotal="450.00" Total="522.00">
  <c:Emisor Rfc="AAA010101AAA"/>
  <c:Receptor Rfc="XAXX010101000"/>
  <c:Complemento><t:TimbreFiscalDigital Version="1.1" UUID="$invoice_id" FechaTimbrado="2026-12-08T11:00:01" SelloCFD="AAAA" SelloSAT="BBBB"/></c:Complemento>
</c:Comprobante>
XML
)
test "$(status -H 'Content-Type: application/xml' --data-binary "$invoice_xml" "$invoice_url")" = 400
invoice_status() {
  status -H "X-CSRF-TOKEN: $token" -H 'Content-Type: application/xml' --data-binary "$1" "$2"
}
test "$(invoice_status "${invoice_xml/XAXX010101000/XEXX010101000}" "$invoice_url")" = 400
test "$(invoice_status "$invoice_xml" "$invoice_url")" = 201
test "$(invoice_status "$invoice_xml" "$invoice_url")" = 200
test "$(invoice_status "${invoice_xml/522.00/523.00}" "$invoice_url")" = 409
test "$(invoice_status "$invoice_xml" "$base/api/orders/$order_id/invoices")" = 409
test "$(status "$base/api/orders/$order_id/invoices/$invoice_id/xml")" = 404
"${http[@]}" --fail "$invoice_url" |
  jq -e --arg id "$invoice_id" '(.items | length) == 1 and .items[0].fiscalId == $id and .items[0].total == "522.00"'
test "$("${http[@]}" --fail "$invoice_url/$invoice_id/xml")" = "$invoice_xml"

payment_url="$invoice_url/$invoice_id/payments"
"${http[@]}" --fail "$payment_url" | jq -e '.balance == "522.00" and .items == []'
payment=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" --arg date "$(TZ=America/Cancun date +%F)" '{id:$id,amount:"100.25",receivedOn:$date,reference:"Transferencia 001"}')
test "$(status --json "$payment" "$payment_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payment" "$base/api/orders/$order_id/invoices/$invoice_id/payments")" = 404
future_payment=$(jq -c '.receivedOn = "9999-01-01"' <<< "$payment")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$future_payment" "$payment_url")" = 400
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payment" "$payment_url")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$payment" "$payment_url")" = 200
changed_payment=$(jq -c '.amount = "101.00"' <<< "$payment")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$changed_payment" "$payment_url")" = 409
"${http[@]}" --fail "$invoice_url" | jq -e '.items[0] | .paid == "100.25" and .balance == "421.75"'
financial_url="$base/api/orders/$direct_id/financial-summary"
"${http[@]}" --fail "$financial_url" | jq -e '
  .salesSubtotal == "450.00" and .purchaseSubtotal == "210.75" and .receivedPurchaseSubtotal == "140.50" and
  .pendingPurchaseSubtotal == "70.25" and .invoiced == "522.00" and .collected == "100.25" and .receivable == "421.75"'
"${http[@]}" --fail "$base/api/receivables?search=Hotel%20Costero" |
  jq -e --arg id "$invoice_id" --arg order "$direct_id" '
    .summary == {count:1,total:"522.00",paid:"100.25",balance:"421.75"} and
    (.items[0] | .fiscalId == $id and .salesOrderId == $order and .issuedOn == "2026-12-08" and .balance == "421.75")'
"${http[@]}" --fail "$base/api/receivables?search=$invoice_id" |
  jq -e --arg id "$invoice_id" '(.items | length) == 1 and .items[0].fiscalId == $id'
"${http[@]}" --fail "$base/api/receivables?search=sin-coincidencias" |
  jq -e '.summary.count == 0 and .summary.balance == "0.00" and .items == []'
test "$(status "$base/api/receivables?status=unknown")" = 400
test "$(status "$base/api/dashboard?days=0")" = 400
"${http[@]}" --fail "$base/api/dashboard?days=7" |
  jq -e --arg order "$order_id" '
    .activity.orders == 2 and .activity.deliveries == 2 and .activity.collected == "100.25" and
    .activity.invoiced == (if .from <= "2026-12-08" and .through >= "2026-12-08" then "522.00" else "0.00" end) and
    .current.ordersPending == 1 and .current.receivables == "421.75" and
    (.pendingOrders | length == 1 and .[0].id == $order)'
"${http[@]}" --fail "$payment_url" |
  jq -e '.balance == "421.75" and (.items | length) == 1 and (.items[0] | .amount == "100.25" and .reference == "Transferencia 001")'
overpayment=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id | .amount = "421.76"' <<< "$payment")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$overpayment" "$payment_url")" = 409
last_payment=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id | .amount = "421.75"' <<< "$payment")
racing_payment=$(jq -c --arg id "$(cat /proc/sys/kernel/random/uuid)" '.id = $id' <<< "$last_payment")
payment_status() {
  curl -sS --cacert "$work/cert.pem" -b "$work/cookies" -o /dev/null -w '%{http_code}\n' \
    -H "X-CSRF-TOKEN: $token" --json "$1" "$payment_url"
}
racing_payments=$(payment_status "$last_payment" & payment_status "$racing_payment" & wait)
test "$(sort <<< "$racing_payments")" = $'201\n409'
"${http[@]}" --fail "$invoice_url" | jq -e '.items[0] | .paid == "522.00" and .balance == "0.00"'
"${http[@]}" --fail "$payment_url" | jq -e '.balance == "0.00" and (.items | length) == 2'
"${http[@]}" --fail "$base/api/receivables" |
  jq -e '.summary.count == 0 and .items == []'
"${http[@]}" --fail "$base/api/receivables?status=settled&search=100" |
  jq -e --arg id "$invoice_id" '.summary.count == 1 and .summary.paid == "522.00" and .items[0].fiscalId == $id'
"${http[@]}" --fail "$base/api/dashboard" |
  jq -e --arg order "$order_id" '
    .activity.deliveries == 2 and .activity.collected == "522.00" and
    .current.ordersPending == 1 and .current.receivables == "0.00" and
    (.pendingOrders | length == 1 and .[0].id == $order)'
"${http[@]}" --fail "$base/api/orders/$order_id/financial-summary" | jq -e '
  .purchaseSubtotal == "0.00" and .receivedPurchaseSubtotal == "0.00" and .invoiced == "0.00" and .receivable == "0.00"'
test "$(status "$base/api/orders/00000000-0000-0000-0000-000000000000/financial-summary")" = 404
second_invoice_id=$(cat /proc/sys/kernel/random/uuid)
second_invoice_xml=${invoice_xml/"$invoice_id"/"$second_invoice_id"}
second_invoice_xml=${second_invoice_xml/522.00/11.50}
second_invoice_xml=${second_invoice_xml/450.00/10.00}
test "$(invoice_status "$second_invoice_xml" "$invoice_url")" = 201
"${http[@]}" --fail "$financial_url" | jq -e '
  .purchaseSubtotal == "210.75" and .invoiced == "533.50" and .collected == "522.00" and .receivable == "11.50"'

bulk_order_id=$(cat /proc/sys/kernel/random/uuid)
bulk_order=$(jq -c --arg id "$bulk_order_id" '.id = $id | .lines[0].quantity = 100' <<< "$direct")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$bulk_order" "$base/api/orders")" = 201
bulk_line=$("${http[@]}" --fail "$base/api/purchases/orders/$bulk_order_id" | jq -er '.[0].id')
bulk_purchase_id=$(cat /proc/sys/kernel/random/uuid)
bulk_purchase=$(jq -c --arg id "$bulk_purchase_id" --arg order "$bulk_order_id" --arg line "$bulk_line" \
  '.id = $id | .salesOrderId = $order | .lines[0] |= (.salesOrderLineId = $line | .quantity = 500 | .allocatedQuantity = 100)' <<< "$purchase")
test "$(status -H "X-CSRF-TOKEN: $token" --json "$bulk_purchase" "$base/api/purchases")" = 201
bulk_purchase_line=$("${http[@]}" --fail "$base/api/purchases/$bulk_purchase_id" |
  jq -er '.lines[0] | select(.quantity == 500 and .allocatedQuantity == 100).id')
bulk_receipt=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" --arg line "$bulk_purchase_line" \
  '{id:$id,lines:[{purchaseLineId:$line,quantity:500}]}')
bulk_receipt_url="$base/api/purchases/$bulk_purchase_id/receipts"
test "$(status -H "X-CSRF-TOKEN: $token" --json "$bulk_receipt" "$bulk_receipt_url")" = 201
test "$(status -H "X-CSRF-TOKEN: $token" --json "$bulk_receipt" "$bulk_receipt_url")" = 200
"${http[@]}" --fail "$base/api/inventory?search=EM-01" | jq -e '.items[0] | .quantity == 501 and .reserved == 101 and .available == 400'
"${http[@]}" --fail "$base/api/orders/$bulk_order_id/financial-summary" |
  jq -e '.purchaseSubtotal == "7025.00" and .receivedPurchaseSubtotal == "7025.00"'
bulk_delivery=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" --arg line "$bulk_line" \
  '{id:$id,recipient:"Recepción",lines:[{salesOrderLineId:$line,quantity:100}]}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$bulk_delivery" "$base/api/delivery-orders/$bulk_order_id/deliveries")" = 201
"${http[@]}" --fail "$base/api/inventory?search=EM-01" | jq -e '.items[0] | .quantity == 401 and .reserved == 1 and .available == 400'

warehouse_purchase_id=$(cat /proc/sys/kernel/random/uuid)
warehouse_purchase=$(jq -nc --arg id "$warehouse_purchase_id" --arg supplier "$supplier_for_purchase" --arg product "$product_id" \
  '{id:$id,supplierId:$supplier,lines:[{productId:$product,quantity:25,unitCost:70.25}]}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$warehouse_purchase" "$base/api/purchases")" = 201
warehouse_line=$("${http[@]}" --fail "$base/api/purchases/$warehouse_purchase_id" |
  jq -er 'select(.orderNumber == null) | .lines[0] | select(.quantity == 25 and .allocatedQuantity == 0).id')
warehouse_receipt=$(jq -nc --arg id "$(cat /proc/sys/kernel/random/uuid)" --arg line "$warehouse_line" \
  '{id:$id,lines:[{purchaseLineId:$line,quantity:25}]}')
test "$(status -H "X-CSRF-TOKEN: $token" --json "$warehouse_receipt" "$base/api/purchases/$warehouse_purchase_id/receipts")" = 201
"${http[@]}" --fail "$base/api/inventory?search=EM-01" | jq -e '.items[0] | .quantity == 426 and .reserved == 1 and .available == 425'
