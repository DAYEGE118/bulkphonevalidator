FROM node:22-alpine

LABEL org.opencontainers.image.title="BulkPhoneValidator CLI" \
      org.opencontainers.image.description="Zero-dependency CLI for live NPAC LRN carrier lookup, cell vs. landline checks, 0-100 VoIP/TextNow burner risk scoring, and 1-line CSV phone list scrubbing." \
      org.opencontainers.image.url="https://bulkphonevalidator.com" \
      org.opencontainers.image.documentation="https://bulkphonevalidator.com/api-docs" \
      org.opencontainers.image.source="https://github.com/DAYEGE118/bulkphonevalidator" \
      org.opencontainers.image.licenses="MIT"

WORKDIR /app
COPY packages/node-sdk/package.json packages/node-sdk/index.js packages/node-sdk/cli.js ./

RUN chmod +x /app/cli.js \
 && mkdir -p /work /home/node/.bulkphonevalidator \
 && chown -R node:node /app /work /home/node/.bulkphonevalidator

USER node
WORKDIR /work

ENTRYPOINT ["node", "/app/cli.js"]
CMD ["--help"]
