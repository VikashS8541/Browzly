# Browzly backend. The Playwright image already contains Chromium, Firefox, WebKit and their system libraries.
# Keep the tag in step with the "playwright" version in package.json (1.65.2).
FROM mcr.microsoft.com/playwright:v1.65.2-noble

ENV NODE_ENV=production \
    PORT=4000

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY scripts ./scripts

# Run as the unprivileged user that ships in the Playwright image (the browsers are sandboxed more tightly than as root).
USER pwuser
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
