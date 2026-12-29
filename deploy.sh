set -euo pipefail
: "${CLOUDFLARE_ACCOUNT_ID:?missing account id}" "${CLOUDFLARE_API_TOKEN:?missing API token}" "${TRAIL_LOG_ADMIN_TOKEN:?missing admin secret}"
cf() {
  curl -fsS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/$1" "${@:2}"
}
id=$(cf 'd1/database?name=trail-log' | jq -r '.result[] | select(.name=="trail-log") | .uuid')
if [[ -z "$id" ]]; then
  id=$(cf d1/database -d '{"name":"trail-log"}' | jq -er .result.uuid)
fi
jq --arg id "$id" '.d1_databases[0].database_id=$id' wrangler.json > wrangler.prod.json
npx wrangler d1 execute trail-log --remote -c wrangler.prod.json --file schema.sql
npx wrangler d1 migrations apply trail-log --remote -c wrangler.prod.json
umask 077
secret=$(mktemp --suffix=.json)
trap 'rm -f "$secret"' EXIT
node -e 'console.log(JSON.stringify({TRAIL_LOG_ADMIN_TOKEN:process.env.TRAIL_LOG_ADMIN_TOKEN}))' > "$secret"
npx wrangler deploy -c wrangler.prod.json --secrets-file "$secret"
domain=$(cf workers/subdomain | jq -er .result.subdomain)
echo "VITE_API=https://trail-log.$domain.workers.dev" >> "$GITHUB_ENV"
curl -fsS --retry 5 --retry-all-errors "https://trail-log.$domain.workers.dev/posts" | jq -e '.posts | type=="array"' >/dev/null
