FROM node:26-alpine

WORKDIR /app

# Install deps
COPY package*.json ./
RUN npm ci --omit=dev

# Copy source
COPY server.js ./
COPY instrumentation.js ./

ENV PORT=8080
EXPOSE 8080

USER node

CMD ["node", "--import", "./instrumentation.js", "server.js"]
