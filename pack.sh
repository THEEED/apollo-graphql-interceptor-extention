#!/bin/bash
# Pack extension for Chrome Web Store submission

VERSION=$(grep '"version"' manifest.json | sed 's/.*: "\(.*\)".*/\1/')
FILENAME="apollo-graphql-interceptor-v${VERSION}.zip"

echo "📦 Packing Apollo GraphQL Interceptor v${VERSION}..."

# Remove old zip if exists
rm -f "$FILENAME"

# Create zip excluding unnecessary files
zip -r "$FILENAME" \
    manifest.json \
    background.js \
    content.js \
    inject.js \
    popup/ \
    icons/*.png \
    -x "*.DS_Store" \
    -x "__MACOSX/*" \
    -x "*.pyc"

echo "✅ Created: $FILENAME"
echo ""
echo "Next steps:"
echo "1. Go to https://chrome.google.com/webstore/devconsole"
echo "2. Click 'New Item' or update existing"
echo "3. Upload $FILENAME"
echo "4. Fill in store listing from STORE_LISTING.md"
echo "5. Add screenshots"
echo "6. Set Privacy Policy URL"
echo "7. Submit for review"

