# Single image: builds the web app and serves it together with the scanning API.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY package*.json ./
RUN npm ci --omit=dev && npm install --no-save tsx@4
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/shared ./src/shared
COPY src/data ./src/data
COPY src/api/marketplace.ts ./src/api/marketplace.ts
EXPOSE 8787
CMD ["npx", "tsx", "server/index.ts"]
