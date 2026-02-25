#!/bin/bash
# Custom codegen script that preserves our docker-compose configuration
# This script runs envio codegen and then restores our custom docker-compose.yaml

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "🔧 Running envio codegen..."
pnpm envio codegen

echo "📋 Restoring custom docker-compose.yaml..."
if [ -f "$PROJECT_DIR/docker-compose.override.yaml" ]; then
  cp "$PROJECT_DIR/docker-compose.override.yaml" "$PROJECT_DIR/generated/docker-compose.yaml"
  echo "✅ docker-compose.yaml restored with custom configuration"
else
  echo "⚠️  Warning: docker-compose.override.yaml not found, keeping generated version"
fi

echo "🎉 Codegen complete!"
