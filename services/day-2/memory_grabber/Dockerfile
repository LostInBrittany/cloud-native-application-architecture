FROM node:26-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY ./*.js ./

EXPOSE 8080

USER node

CMD ["node", "--max-old-space-size=2000", "index.js"]
