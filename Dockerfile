FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/app.db
EXPOSE 3000
CMD ["node", "server/index.js"]
