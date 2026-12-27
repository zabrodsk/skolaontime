#!/bin/bash
# Render the real views in a test-only Mac Catalyst host. No simulator or student account is used.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/macQA
cp scripts/layouts/{project.yml,LayoutCheck.swift} .local/macQA/
cd .local/macQA
xcodegen generate
xcodebuild -project SkolaOnTime.xcodeproj -scheme SkolaOnTime -destination 'platform=macOS,variant=Mac Catalyst' \
    -configuration Debug -derivedDataPath ../layout -jobs 4 CODE_SIGNING_ALLOWED=NO build > ../mac.log 2>&1 || {
    grep -E 'error:|warning:|FAILED|SUCCEEDED' ../mac.log | tail -28 | cut -c 1-300
    exit 1
}
app="$PWD/../layout/Build/Products/Debug-maccatalyst/SkolaOnTime.app"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
"$app/Contents/MacOS/SkolaOnTime" > ../layout-test.log 2>&1 || { tail -12 ../layout-test.log; exit 1; }
grep -F 'Layouts checked:' ../layout-test.log
