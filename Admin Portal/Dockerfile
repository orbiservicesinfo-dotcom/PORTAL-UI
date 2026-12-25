FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:bff

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=build /app/build/portal-bff.cjs ./build/portal-bff.cjs
USER node
EXPOSE 3001
CMD ["node", "build/portal-bff.cjs"]
