FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p server/uploads
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "-c", "node server/src/scripts/migrate.js && node server/src/index.js"]
