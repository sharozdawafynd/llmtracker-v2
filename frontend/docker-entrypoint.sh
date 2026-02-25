#!/bin/sh
set -e

# Inject runtime API_URL into the built HTML
# This allows configuring the backend URL without rebuilding the frontend
if [ -n "$API_URL" ]; then
  echo "Injecting API_URL: $API_URL"
  sed -i "s|window.__API_URL__=\"\"|window.__API_URL__=\"$API_URL\"|g" /app/dist/index.html
fi

# Inject Google Client ID at runtime
if [ -n "$GOOGLE_CLIENT_ID" ]; then
  echo "Injecting GOOGLE_CLIENT_ID"
  sed -i "s|window.__GOOGLE_CLIENT_ID__=\"\"|window.__GOOGLE_CLIENT_ID__=\"$GOOGLE_CLIENT_ID\"|g" /app/dist/index.html
fi

exec serve -s /app/dist -l 3000
