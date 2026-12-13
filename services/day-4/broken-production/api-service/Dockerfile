FROM node:26-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --omit=dev

# Copy application code
COPY server.js ./

EXPOSE 3000

USER node

CMD ["node", "server.js"]
