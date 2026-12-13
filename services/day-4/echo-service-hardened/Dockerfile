FROM node:26-alpine

WORKDIR /app

# Install deps first for better caching
COPY package*.json ./
RUN npm ci --omit=dev

# Copy sources
COPY server.js ./

ENV PORT=8080
# These services are ES modules: without this loader hook, OpenTelemetry cannot patch
# Express and we lose the route and middleware spans (HTTP and fetch spans still work).
ENV NODE_OPTIONS="--experimental-loader=@opentelemetry/instrumentation/hook.mjs"
EXPOSE 8080

USER node

CMD ["node", "--import", "@opentelemetry/auto-instrumentations-node/register", "server.js"]
