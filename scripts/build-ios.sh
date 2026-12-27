#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../iOS"
mkdir -p ../.local
xcodegen generate
if [[ "${1:-}" = device ]]; then
  dest='generic/platform=iOS'
  conf=Release
else
  dest='generic/platform=iOS Simulator'
  conf=Debug
fi
xcodebuild -project SkolaOnTime.xcodeproj -scheme SkolaOnTime -destination "$dest" -configuration "$conf" -derivedDataPath ../.local/build -jobs 4 CODE_SIGNING_ALLOWED=NO build > "../.local/$conf.log" 2>&1 || { grep -E 'error:|warning:|FAILED|SUCCEEDED' "../.local/$conf.log" | tail -65; exit 1; }
grep -E 'warning:|SUCCEEDED' "../.local/$conf.log" | tail -40
